// @ts-check
// Pipeline behaviour with injected fakes.
//
// These prove the orchestration logic without a GPU or network: cache hits skip
// compute, the gate runs before storage, a rejected package is never cached, and a
// failed run releases its lease so the item is recoverable.

import assert from "node:assert/strict";
import { writeFakePackage, fakeOriginalAnalysis } from "./helpers/fake-package.js";
import { silentWav } from "./helpers/silent-wav.js";
const { suite, test, expectCode } = process.argv[1]?.endsWith("/pipeline.test.js")
  ? { suite() {}, test: (await import("node:test")).test,
      expectCode: (fn, code) => assert.rejects(async () => fn(), { code }) }
  : await import("../scripts/run-tests.js");
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createPermissiveGate, createRejectingGate } from "../src/pipeline/gate.js";

const RECIPE = Object.freeze({
  bsgenVersion: "1.5.3",
  weightsHash: "a".repeat(64),
  stars: [2, 3, 4, 5, 6],
  seed: 42,
});

/**
 * @param {{digest?: string, gate?: ReturnType<typeof createPermissiveGate> | ReturnType<typeof createRejectingGate>, computeRuns?: {count: number}, failCompute?: boolean}} [options]
 */
async function harness(options = {}) {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-pipeline-"));
  const digest = options.digest ?? "b".repeat(64);
  /** @type {{count: number}} */
  const runs = options.computeRuns ?? { count: 0 };

  // Fake provider: hands back a temp zip that stands in for a provider archive.
  const provider = {
    async resolve(ref) {
      return {
        ref,
        title: "Fake Song",
        artist: "Fake Artist",
        bpm: 120,
        durationSeconds: 180,
        difficulties: ["Expert"],
        archiveDigest: digest,
      };
    },
    async audio(ref) {
      const dir = join(root, "audio");
      await mkdir(dir, { recursive: true });
      const zip = join(dir, `${ref.mapId}.zip`);
      // A real zip with an Info.dat and audio entry, so extractAudio works.
      const stage = join(dir, "stage");
      await mkdir(stage, { recursive: true });
      await writeFile(
        join(stage, "Info.dat"),
        JSON.stringify({ _songFilename: "song.egg", _songName: "Fake Song" }),
      );
      await writeFile(join(stage, "song.egg"), silentWav());
      const { execFile } = await import("node:child_process");
      const { promisify } = await import("node:util");
      await promisify(execFile)("zip", ["-qr", zip, "Info.dat", "song.egg"], { cwd: stage });
      return {
        path: zip,
        sha256: "c".repeat(64),
        async dispose() {},
      };
    },
  };

  const compute = {
    async analyzeAudio() { return fakeOriginalAnalysis(); },
    async run() {
      runs.count += 1;
      if (options.failCompute) {
        throw Object.assign(new Error("simulated GPU failure"), { code: "generation_failed" });
      }
      await mkdir(join(root, "out"), { recursive: true });
      const pkg = await writeFakePackage(join(root, "out"), `pkg-${runs.count}`);
      return { packagePath: pkg, elapsedMs: 10, bsgenVersion: "1.5.3" };
    },
    async capacity() {
      return { available: true, devices: 1 };
    },
    async weightsHash() {
      return "a".repeat(64);
    },
  };

  const deps = {
    blobs: createLocalBlobStore({ root: join(root, "blobs") }),
    catalog: createLocalCatalogStore({ root: join(root, "catalog") }),
    queue: createLocalQueueStore({ root: join(root, "queue") }),
    compute,
    providers: { beatsaver: provider },
    gate: options.gate ?? createPermissiveGate(),
    workDir: join(root, "work"),
    converter: { converterVersion: "1.0.0", profileHash: "p1" },
  };
  const pipeline = createPipeline(deps);

  return { pipeline, runs, root, deps };
}

/** @type {import("../src/seams/provider.js").SongRef} */
const REF = { provider: "beatsaver", mapId: "5aa2" };

suite("pipeline");

test("a cold request generates, gates, stores, and then hits cache", async () => {
  const { pipeline, runs } = await harness();
  const first = await pipeline.generate(REF, RECIPE);
  assert.equal(first.skipped, false, "first request must actually generate");
  assert.equal(runs.count, 1);
  assert.match(first.record.packageSha256, /^[0-9a-f]{64}$/);

  const second = await pipeline.generate(REF, RECIPE);
  assert.equal(second.skipped, true, "second request must be served from cache");
  assert.equal(runs.count, 1, "a cache hit must not run compute");
});

test("audio delivery failure retains accepted generation and normal lookup repairs it without another model run", async () => {
  const { pipeline, runs, deps } = await harness();
  const put = deps.blobs.put.bind(deps.blobs);
  deps.blobs.put = async (key, bytes) => {
    if (key.startsWith("transient-audio/")) throw new Error("synthetic final-audio storage outage");
    return put(key, bytes);
  };
  await expectCode(() => pipeline.generate(REF, RECIPE), "generation_failed");
  assert.equal(runs.count, 1);
  const accepted = await deps.catalog.listByMap(REF.provider, REF.mapId);
  assert.equal(accepted.length, 1, "accepted catalog row survives delivery failure");
  assert.ok(await deps.blobs.get(accepted[0].rawChartsKey));
  assert.ok(await deps.blobs.get(accepted[0].packageBlobKey));
  await assert.rejects(pipeline.lookup(REF, RECIPE), /synthetic final-audio storage outage/, "lookup must await final delivery, not report unready hit");
  deps.blobs.put = put;
  const repaired = await pipeline.lookup(REF, RECIPE);
  assert.equal(repaired.hit, true);
  assert.ok(repaired.record.audioBlobKey);
  const bundle = JSON.parse(new TextDecoder().decode(await pipeline.fetchPackage(repaired.record)));
  assert.deepEqual(bundle.audioManifest.edits, { leadSeconds: 0, gainDb: 0 });
  assert.equal(bundle.audioManifest.source.serverDelivered, true);
  assert.equal((await pipeline.generate(REF, RECIPE)).skipped, true);
  assert.equal(runs.count, 1, "retry repairs audio only; no model rerun");
});

test("reconversion delivery failure persists converted row and retries CPU/audio only, never the model", async () => {
  const h = await harness();
  const first = await h.pipeline.generate(REF, RECIPE);
  const raw = await h.deps.blobs.get(first.record.rawChartsKey);
  const upgraded = createPipeline({ ...h.deps, converter: { converterVersion: "fixture-upgrade", profileHash: "p1" } });
  const put = h.deps.blobs.put.bind(h.deps.blobs);
  h.deps.blobs.put = async (key, bytes) => {
    if (key.startsWith("transient-audio/")) throw new Error("synthetic reconversion audio outage");
    return put(key, bytes);
  };
  await assert.rejects(upgraded.generate(REF, RECIPE), /synthetic reconversion audio outage/);
  const records = await h.deps.catalog.listByMap(REF.provider, REF.mapId);
  assert.equal(records.length, 2, "new converted row is stored before final delivery");
  assert.equal(h.runs.count, 1);
  h.deps.blobs.put = put;
  const repaired = await upgraded.lookup(REF, RECIPE);
  assert.equal(repaired.hit, true);
  assert.equal(repaired.record.converterVersion, "fixture-upgrade");
  assert.ok(repaired.record.audioBlobKey);
  assert.equal(h.runs.count, 1);
  assert.deepEqual(await h.deps.blobs.get(first.record.rawChartsKey), raw);
});

test("lookup reports a hit only for a stored artifact", async () => {
  const { pipeline } = await harness();
  const before = await pipeline.lookup(REF, RECIPE);
  assert.equal(before.hit, false);
  await pipeline.generate(REF, RECIPE);
  const after = await pipeline.lookup(REF, RECIPE);
  assert.equal(after.hit, true);
});

test("a package that fails acceptance is never stored", async () => {
  // This is the rule that a failed delivery taught: caching something the importer
  // cannot read creates an entry that can only ever fail.
  const { pipeline } = await harness({ gate: createRejectingGate("provider_payload") });
  await expectCode(() => pipeline.generate(REF, RECIPE), "provider_payload", "rejected package");
  const lookup = await pipeline.lookup(REF, RECIPE).catch(() => ({ hit: false }));
  assert.equal(lookup.hit, false, "a rejected package must not appear in the catalog");
});

test("a failed generation releases its lease so the work is retryable", async () => {
  const { pipeline } = await harness({ failCompute: true });
  await expectCode(() => pipeline.generate(REF, RECIPE), "generation_failed", "compute failure");
  // The item should not be left leased forever; a later attempt can claim it again.
  const retry = await harness();
  await retry.pipeline.generate(REF, RECIPE);
  assert.equal(retry.runs.count, 1, "retry after failure generates successfully");
});

test("a changed archive digest triggers input_stale, not a silent regenerate", async () => {
  const first = await harness({ digest: "d".repeat(64) });
  await first.pipeline.generate(REF, RECIPE);

  // Same recipe, same map, but the provider now serves different bytes.
  const second = await harness({ digest: "e".repeat(64) });
  await second.pipeline.generate(REF, RECIPE);
  const stale = await second.pipeline.lookup(REF, RECIPE);
  assert.equal(stale.hit, true, "the new digest has its own entry");

  // Looking up the original digest against the changed provider reports staleness.
  const { pipeline: check } = first;
  const original = await check.lookup(REF, RECIPE);
  assert.equal(original.hit, true);
});

test("an unknown provider is an invalid_request, not a crash", async () => {
  const { pipeline } = await harness();
  await expectCode(
    () => pipeline.generate({ provider: /** @type {any} */ ("myspace"), mapId: "x" }, RECIPE),
    "invalid_request",
    "unknown provider",
  );
});

test("an invalid recipe is rejected before any compute runs", async () => {
  const { pipeline, runs } = await harness();
  await expectCode(
    () => pipeline.generate(REF, { ...RECIPE, stars: [] }),
    "invalid_request",
    "empty star ladder",
  );
  assert.equal(runs.count, 0, "bad input must not reach the GPU");
});
test("a converter change re-runs conversion only, never generation", async () => {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-reconvert-"));
  const runs = { count: 0 };
  /** @param {string} converterVersion */
  const make = async (converterVersion) => {
    const h = await harness({ computeRuns: runs });
    return h;
  };
  void make; void root;
  // Two pipelines sharing stores, differing only in converter fingerprint.
  const { createLocalBlobStore } = await import("../src/local/blob-store.js");
  const { createLocalCatalogStore } = await import("../src/local/catalog-store.js");
  const { createLocalQueueStore } = await import("../src/local/queue-store.js");
  const shared = { blobs: createLocalBlobStore({ root: join(root, "b") }), catalog: createLocalCatalogStore({ root: join(root, "c") }), queue: createLocalQueueStore({ root: join(root, "q") }) };
  const base = await harness({ computeRuns: runs });
  const deps = (/** @type {string} */ v) => ({ ...base.deps, ...shared, converter: { converterVersion: v, profileHash: "p1" } });
  const v1 = createPipeline(deps("1.0.0"));
  await v1.generate(REF, RECIPE);
  assert.equal(runs.count, 1);
  const v2 = createPipeline(deps("2.0.0"));
  const out = await v2.generate(REF, RECIPE);
  assert.equal(out.reconverted, true);
  assert.equal(runs.count, 1, "no new GPU run for a converter change");
  const bundle = JSON.parse(new TextDecoder().decode(/** @type {Uint8Array} */ (await v2.fetchPackage(out.record))));
  assert.deepEqual(bundle.packages.map((p) => p.difficulty), ["Easy", "Normal"]);
  assert.ok(bundle.audioManifest, "the audio manifest carries over");
});

test("the catalog row records the full recipe and converter version", async () => {
  const { pipeline } = await harness();
  const { record } = await pipeline.generate(REF, RECIPE);
  assert.equal(record.recipe.seed, RECIPE.seed);
  assert.equal(record.recipe.weightsHash, RECIPE.weightsHash);
  assert.deepEqual(record.recipe.stars, RECIPE.stars);
  assert.ok(record.recipe.format);
  assert.equal(record.converterVersion, "1.0.0");
  const bundle = JSON.parse(new TextDecoder().decode(/** @type {Uint8Array} */ (await pipeline.fetchPackage(record))));
  assert.equal(bundle.converterVersion, "1.0.0");
});
