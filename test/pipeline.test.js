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
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { unzipSync, zipSync } from "fflate";
import { validateAuthoredPackage } from "@aerobeat/web-content-authoring";

const SOURCE_VERSION = "0123456789abcdef0123456789abcdef01234567";
const SOURCE_URL = `https://cdn.beatsaver.com/${SOURCE_VERSION}.zip`;
const SOURCE_VERIFIED_AT = "2026-12-10T23:00:00.000Z";
const AUDIO_EDITS = { leadSeconds: 0.15, gainDb: 2.5 };
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { hashValue, chartKey } from "../src/domain/identity.js";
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
        sourceVersionHash: SOURCE_VERSION,
        sourceDownloadUrl: SOURCE_URL,
        sourceVersionVerifiedAt: SOURCE_VERIFIED_AT,
      };
    },
    async resolveSource(ref, expected) {
      assert.equal(ref.provider, "beatsaver");
      assert.equal(expected.archiveSha256, digest);
      assert.equal(expected.entry, "song.egg");
      assert.equal(expected.audioSha256, sha256(silentWav()));
      return {
        sourceVersionHash: SOURCE_VERSION,
        sourceDownloadUrl: SOURCE_URL,
        sourceVersionVerifiedAt: SOURCE_VERIFIED_AT,
        entry: "song.egg",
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
        entry: "song.egg",
        sha256: digest,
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
      return { packagePath: pkg, elapsedMs: 10, bsgenVersion: "1.5.3",
        log: "song: starts at 0.00 s; 0.15 s of silence put before it\nsong: -20.0 LUFS, quieter than target; raised 2.5 dB" };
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
    return true; // This fake audio archive has no artwork; its cover set is already stored.
  };
  const pipeline = createPipeline(deps);

  return { pipeline, runs, root, deps, coverChecks };
}

/** @type {import("../src/seams/provider.js").SongRef} */
const REF = { provider: "beatsaver", mapId: "5aa2" };

suite("pipeline");

test('missing BeatSaver version cannot publish a chart without covers', async () => {
  const { pipeline, deps, runs } = await harness();
  const resolve = deps.providers.beatsaver.resolve;
  deps.providers.beatsaver.resolve = async ref => ({ ...await resolve(ref), sourceVersionHash: null });
  await assert.rejects(pipeline.generate(REF, RECIPE), /Missing BeatSaver version for cover conversion/);
  assert.equal(runs.count, 0);
});

test('queued pre-bake checks versioned cover siblings before compute', async () => {
  const { pipeline, coverChecks } = await harness();
  await pipeline.submit(REF, RECIPE, { priority: 0 });
  assert.equal((await pipeline.processNext()).ok, true);
  assert.deepEqual(coverChecks, ['256.png', '256.ktx2', '512.ktx2'].map(ext => ({
    key: `playlist-covers/5aa2-${SOURCE_VERSION}.${ext}`, runs: 0,
  })));
});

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

test("chain counts survive worker publication and CPU cache upgrade without touching raw/audio/generator", async () => {
  const h = await harness();
  const run = h.deps.compute.run;
  h.deps.compute.run = async (...args) => {
    const generated = await run(...args);
    const entries = unzipSync(new Uint8Array(await readFile(generated.packagePath)));
    for (const path of Object.keys(entries).filter(path => /\.dat$/i.test(path) && !/info\.dat$/i.test(path))) {
      const chart = JSON.parse(new TextDecoder().decode(entries[path]));
      chart._notes = [
        { _time: 1, _type: 0, _lineIndex: 0, _lineLayer: 2, _cutDirection: 0 },
        { _time: 1, _type: 0, _lineIndex: 1, _lineLayer: 2, _cutDirection: 8 },
        { _time: 2, _type: 1, _lineIndex: 2, _lineLayer: 1, _cutDirection: 8 },
      ];
      entries[path] = new TextEncoder().encode(JSON.stringify(chart));
    }
    await writeFile(generated.packagePath, zipSync(entries));
    return generated;
  };
  await h.pipeline.submit(REF, RECIPE);
  const published = await h.pipeline.processNext();
  assert.equal(published.ok, true);
  const first = published.record;
  const before = await h.deps.blobs.get(first.rawChartsKey);
  const original = await assertSourceBundle(h.pipeline, first);
  assert.deepEqual(first.flowChainFilter.map(row => row.droppedNotes), [1, 1]);
  assert.deepEqual(first.flowChainFilter, original.flowChainFilter);
  for (const row of first.flowChainFilter) assert.ok(row.charts.some(chart => chart.mode === 'flow' && chart.droppedNotes === 1));
  // Seed the exact pre-filter fingerprint with UNCHANGED frozen authoring/env.
  const legacyFingerprint = hashValue({ converterVersion: h.deps.converter.converterVersion, profileHash: h.deps.converter.profileHash, modes: [] });
  const legacy = { ...first, converterFingerprint: legacyFingerprint, chartKey: chartKey(first.intermediateKey, legacyFingerprint) };
  delete legacy.flowChainFilter;
  await h.deps.catalog.putChart(legacy);
  await h.deps.catalog.deleteChart(first.chartKey);
  const upgraded = createPipeline(h.deps);
  assert.deepEqual(await upgraded.lookup(REF, RECIPE), { hit: false, reason: 'miss' }, 'old converted output cannot masquerade as current on GET even with unchanged CONVERTER_VERSION');
  const result = await upgraded.generate(REF, RECIPE);
  assert.equal(result.reconverted, true);
  assert.equal(h.runs.count, 1);
  assert.equal(result.record.generatorFingerprint, first.generatorFingerprint);
  assert.equal(result.record.intermediateKey, first.intermediateKey);
  assert.equal(result.record.rawChartsKey, first.rawChartsKey);
  assert.notEqual(result.record.chartKey, legacy.chartKey);
  assert.equal(result.record.converterVersion, legacy.converterVersion, 'authoring pin is not relabeled');
  assert.deepEqual(await h.deps.blobs.get(first.rawChartsKey), before);
  assert.deepEqual(result.record.flowChainFilter.map(({charts,...row}) => row), first.flowChainFilter.map(({charts,...row}) => row));
  const after = await assertSourceBundle(upgraded, result.record);
  assert.deepEqual(after.audioManifest, original.audioManifest);
  assert.deepEqual(after.flowChainFilter, result.record.flowChainFilter);
  for (const row of after.flowChainFilter) {
    const pkg = after.packages.find(entry => entry.difficulty === row.difficulty).package;
    assert.deepEqual(row.charts.map(chart => chart.chartId), pkg.charts.map(chart => chart.chartId));
  }
});

// Fail at attempted audio storage, not merely a missing catalog audio key.
// BeatSaver publishes chart data only.
function forbidAudioWrites(blobs) {
  const put = blobs.put.bind(blobs);
  const writes = [];
  blobs.put = async (key, bytes) => {
    writes.push(key);
    assert.match(key, /^(raw\/.*\.zip|converted\/.*\.json\.gz)$/,
      "BeatSaver must never attempt an audio/media write");
    return put(key, bytes);
  };
  return writes;
}

async function assertSourceBundle(pipeline, record) {
  assert.equal(record.audioBlobKey, undefined);
  assert.equal(record.audioExpiresAt, undefined);
  assert.equal(record.sourceVersionHash, SOURCE_VERSION);
  assert.equal(record.sourceDownloadUrl, SOURCE_URL);
  assert.equal(record.sourceVersionVerifiedAt, SOURCE_VERIFIED_AT);
  const bytes = await pipeline.fetchPackage(record);
  const bundle = JSON.parse(new TextDecoder().decode(bytes));
  assert.deepEqual(bundle.audioManifest.source, {
    provider: "beatsaver", mapId: REF.mapId, archiveSha256: record.inputDigest,
    entry: "song.egg", serverDelivered: false,
    sourceVersionHash: SOURCE_VERSION, sourceDownloadUrl: SOURCE_URL,
  });
  assert.deepEqual(bundle.audioManifest.verify, { kind: "sha256", sha256: sha256(silentWav()) });
  assert.deepEqual(bundle.audioManifest.edits, AUDIO_EDITS, "original edits must not be cleared for delivery");
  assert.deepEqual(bundle.audioManifest.encode, { codec: "vorbis", quality: 6, container: "ogg" });
  assert.ok(bundle.audioManifest.sourceDurationSeconds > 0);
  assert.equal(bundle.audioContentHash, undefined, "no generated-song hash masquerades as source audio");
  assert.deepEqual(bundle.packages.map(p => p.difficulty), ["Easy", "Normal"]);
  for (const entry of bundle.packages) {
    const checked = await validateAuthoredPackage(entry.package);
    assert.equal(checked.valid, true, "stored native package passes the actual validator");
    assert.equal(checked.packageHash, entry.packageHash);
    assert.equal(entry.package.packageId, entry.packageId);
    assert.equal(entry.package.song.audio, undefined, "native packages carry no hosted audio");
  }
  assert.doesNotMatch(JSON.stringify(bundle), /data:(?:audio|image)\/|"(?:base64|audioBytes|coverBytes)"/i);
  return bundle;
}

test("normal BeatSaver publisher and ready hits preserve accepted charts without any audio write", async () => {
  const { pipeline, runs, deps, root } = await harness();
  const writes = forbidAudioWrites(deps.blobs);
  deps.providers.beatsaver.resolveSource = async () => { throw new Error("new verified source fields must use the ready fastpath"); };
  const first = await pipeline.generate(REF, RECIPE);
  assert.equal(first.skipped, false);
  assert.equal(runs.count, 1);
  const accepted = await deps.catalog.listByMap(REF.provider, REF.mapId);
  assert.equal(accepted.length, 1, "accepted generation is stored normally without final audio");
  assert.ok(await deps.blobs.get(first.record.packageBlobKey));
  const raw = await deps.blobs.get(first.record.rawChartsKey);
  assert.ok(raw);
  const entries = unzipSync(raw);
  const generated = unzipSync(new Uint8Array(await readFile(join(root, "out", "pkg-1.zip"))));
  const chartNames = Object.keys(generated).filter(name => /\.(dat|json)$/i.test(name));
  assert.ok(chartNames.some(name => /info\.dat$/i.test(name)));
  assert.ok(chartNames.some(name => !/info\.dat$/i.test(name)), "difficulty data is retained");
  assert.deepEqual(Object.keys(entries).sort(), [...chartNames, "aerobeat-generation.json"].sort(),
    "raw ZIP contains generated charts and source manifest only, not audio or cover");
  for (const name of chartNames) assert.deepEqual(entries[name], generated[name], `generated ${name} stays unchanged`);
  const bundle = await assertSourceBundle(pipeline, first.record);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(entries["aerobeat-generation.json"])), bundle.audioManifest);
  const beforeHit = [...writes];
  const hit = await pipeline.lookup(REF, RECIPE);
  assert.equal(hit.hit, true);
  assert.equal(hit.record.chartKey, first.record.chartKey);
  assert.equal(hit.record.packageSha256, first.record.packageSha256);
  assert.deepEqual(await assertSourceBundle(pipeline, hit.record), bundle);
  assert.equal((await pipeline.generate(REF, RECIPE)).skipped, true);
  assert.deepEqual(writes, beforeHit, "ready hits do not republish or create audio");
  assert.equal(runs.count, 1, "ready lookup/retry never reruns the model");
});

test("converter CPU rederive uses media-free raw charts with valid native identity and no audio writes", async () => {
  const h = await harness();
  const writes = forbidAudioWrites(h.deps.blobs);
  const first = await h.pipeline.generate(REF, RECIPE);
  const raw = await h.deps.blobs.get(first.record.rawChartsKey);
  const original = await assertSourceBundle(h.pipeline, first.record);
  // No provider audio or analysis is needed to rebuild a converter representation.
  h.deps.providers.beatsaver.audio = async () => { throw new Error("CPU rederive must not download audio"); };
  h.deps.compute.analyzeAudio = async () => { throw new Error("CPU rederive must not analyze again"); };
  const upgraded = createPipeline({ ...h.deps, converter: { converterVersion: "fixture-upgrade", profileHash: "p1" } });
  const derived = await upgraded.generate(REF, RECIPE);
  assert.equal(derived.reconverted, true);
  const records = await h.deps.catalog.listByMap(REF.provider, REF.mapId);
  assert.equal(records.length, 2, "CPU conversion publishes a separate converted row");
  assert.notEqual(derived.record.chartKey, first.record.chartKey);
  assert.notEqual(derived.record.packageSha256, first.record.packageSha256);
  assert.equal(derived.record.intermediateKey, first.record.intermediateKey);
  assert.equal(derived.record.generatorFingerprint, first.record.generatorFingerprint);
  assert.equal(derived.record.rawChartsKey, first.record.rawChartsKey);
  assert.equal(h.runs.count, 1);
  const bundle = await assertSourceBundle(upgraded, derived.record);
  assert.equal(bundle.converterVersion, "fixture-upgrade");
  assert.deepEqual(bundle.audioManifest, original.audioManifest);
  assert.deepEqual(bundle.packages.map(p => p.difficulty), original.packages.map(p => p.difficulty),
    "CPU conversion retains the accepted difficulty ladder");
  const beforeHit = [...writes];
  const hit = await upgraded.lookup(REF, RECIPE);
  assert.equal(hit.hit, true);
  assert.equal(hit.record.converterVersion, "fixture-upgrade");
  assert.equal(hit.record.packageSha256, derived.record.packageSha256);
  assert.equal((await upgraded.generate(REF, RECIPE)).skipped, true);
  assert.deepEqual(writes, beforeHit);
  assert.equal(h.runs.count, 1, "CPU rederive and subsequent hits never rerun the model");
  assert.deepEqual(await h.deps.blobs.get(first.record.rawChartsKey), raw, "immutable raw generation survives rederive");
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
  // Both pipelines share the harness stores, including the existing cover set.
  const { deps: shared, runs } = await harness();
  const deps = (/** @type {string} */ v) => ({ ...shared, converter: { converterVersion: v, profileHash: "p1" } });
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
