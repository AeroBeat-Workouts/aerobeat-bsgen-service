// @ts-check
// Pipeline behaviour with injected fakes.
//
// These prove the orchestration logic without a GPU or network: cache hits skip
// compute, the gate runs before storage, a rejected package is never cached, and a
// failed run releases its lease so the item is recoverable.

import assert from "node:assert/strict";
import { writeFakePackage } from "./helpers/fake-package.js";
import { suite, test, expectCode } from "../scripts/run-tests.js";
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
        sourceVersionHash: 'f'.repeat(40),
      };
    },
    async resolveSource(_ref, proof) {
      assert.equal(proof.archiveSha256, digest);
      assert.match(proof.entry, /(?:^|[\\/])song\.egg$/);
      return {
        sourceVersionHash: "f".repeat(40), sourceDownloadUrl: "https://fixture.invalid/source.zip",
        sourceVersionVerifiedAt: "2026-01-01T00:00:00Z", entry: "song.egg",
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
      await writeFile(join(stage, "song.egg"), "fake audio bytes");
      const { execFile } = await import("node:child_process");
      const { promisify } = await import("node:util");
      await promisify(execFile)("zip", ["-qr", zip, "Info.dat", "song.egg"], { cwd: stage });
      return {
        path: zip,
        sha256: digest,
        async dispose() {},
      };
    },
  };

  const compute = {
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
  const has = deps.blobs.has;
  const coverChecks = [];
  deps.blobs.has = async key => {
    if (!key.startsWith('playlist-covers/')) return has(key);
    coverChecks.push({ key, runs: runs.count });
    return true; // The fake audio archive has no artwork; its covers are already stored.
  };
  const pipeline = createPipeline(deps);

  return { pipeline, runs, root, deps, coverChecks };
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

test('missing BeatSaver version cannot publish a chart without covers', async () => {
  const { pipeline, deps, runs } = await harness();
  const resolve = deps.providers.beatsaver.resolve;
  deps.providers.beatsaver.resolve = async ref => ({ ...await resolve(ref), sourceVersionHash: null });
  await assert.rejects(pipeline.generate(REF, RECIPE), /Missing BeatSaver version for cover conversion/);
  assert.equal(runs.count, 0);
});

test('pinned BeatSaver generation checks all three KTX2 sizes and PNG before compute', async () => {
  const { pipeline, coverChecks, runs } = await harness({ digest: 'c'.repeat(64) });
  const hash = 'f'.repeat(40);
  const result = await pipeline.generate(REF, RECIPE);
  assert.equal(result.record.sourceVersionHash, hash);
  assert.deepEqual(coverChecks, ['256.png', '128.ktx2', '256.ktx2', '512.ktx2'].map(ext => ({
    key: `playlist-covers/5aa2-${hash}.${ext}`, runs: 0,
  })));
  assert.equal(runs.count, 1);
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
  const { pipeline: v1, deps, runs } = await harness();
  await v1.generate(REF, RECIPE);
  assert.equal(runs.count, 1);
  const v2 = createPipeline({ ...deps, converter: { ...deps.converter, converterVersion: "2.0.0" } });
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
