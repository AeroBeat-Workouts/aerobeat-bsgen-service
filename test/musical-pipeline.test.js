// @ts-check
// Real service generate/export/converter/store boundary with explicitly injected
// analyzer and model fixtures. This is NOT an installed model-generation claim.
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync, zipSync } from "fflate";
import { createApi } from "../src/api/handler.js";
const { suite, test, expectCode } = process.argv[1]?.endsWith("/musical-pipeline.test.js")
  ? { suite() {}, test: (await import("node:test")).test,
      expectCode: (fn, code) => assert.rejects(async () => fn(), { code }) }
  : await import("../scripts/run-tests.js");
import { writeFakePackage } from "./helpers/fake-package.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { alignMusicalAnalysis } from "../src/pipeline/musical-analysis.js";
import { collectMusicalVariantReservations } from "../src/pipeline/musical-variants.js";
import { bakeMusicalVariantPlan, validateMusicalVariantAnnotations, deriveBeatSaberSpawnTiming, validateAuthoredPackage } from "@aerobeat/web-content-authoring";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createPermissiveGate, createRejectingGate } from "../src/pipeline/gate.js";
import { MANIFEST_ENTRY } from "../src/client/assemble.js";
import { sha256 } from "../src/pipeline/manifest.js";

const SOURCE_VERSION = "0123456789abcdef0123456789abcdef01234567";
const SOURCE_URL = `https://cdn.beatsaver.com/${SOURCE_VERSION}.zip`;
const SOURCE_VERIFIED_AT = "2026-12-10T23:00:00.000Z";
const SOURCE_ENTRY = "source/original.wav";
const GENERATION_LOG = "song: starts at 0.25 s; 1.75 s of silence put before it\nsong: -20 LUFS, quieter than target; raised 3.0 dB";

const point = (s) => ({ sourceSeconds: s, chartSeconds: s, beat: null });
const original = () => ({ schema: "bsgen.musical-analysis", schemaVersion: 1,
  algorithmVersion: "1.0.0", timing: { audioLeadInSeconds: 0, beatCount: 0 },
  sections: [{ start: point(0), end: point(8) }], drops: [{ ...point(4) }],
  energy: { bins: [{ start: point(0), end: point(8), rmsRelative: 0.5 }] } });
const recipe = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [3], musicalAnalysisVersion: "1.0.0" };
const ref = { provider: "beatsaver", mapId: "abc123" };
// Explicit TEST policy only, not product defaults or physical-play acceptance.
const selected = () => ({ version: "1.0.0", variants: ["mixed", "ninety", "full-circle"],
  policy: { cueLeadMs: 500, recoveryMs: 500, maximumShiftMs: 2000, minimumSpacingMs: 8000, beatStep: 0.25 },
  lateJudgementMs: 1000, activityIntervalsMs: [] });
const emptyEvidence = () => ({ ...original(), sections: [], drops: [] });

async function harness(gate = createPermissiveGate()) {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-musical-"));
  const audioPath = join(root, "original.wav");
  // Decodable synthetic source duration: the real chart-sanity check still runs.
  const pcm = Buffer.alloc(44 + 200 * 8000 * 2);
  pcm.write("RIFF"); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write("WAVEfmt ", 8);
  pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(8000, 24); pcm.writeUInt32LE(16000, 28);
  pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write("data", 36);
  pcm.writeUInt32LE(pcm.length - 44, 40);
  await writeFile(audioPath, pcm);
  const events = [];
  const deps = {
    blobs: createLocalBlobStore({ root: join(root, "b") }),
    catalog: createLocalCatalogStore({ root: join(root, "c") }),
    queue: createLocalQueueStore({ root: join(root, "q") }),
    providers: { beatsaver: {
      async resolve(r) { return { ref: r, archiveDigest: "b".repeat(64), title: "Fixture",
        ...(r.provider === "beatsaver" ? { sourceVersionHash: SOURCE_VERSION,
          sourceDownloadUrl: SOURCE_URL, sourceVersionVerifiedAt: SOURCE_VERIFIED_AT } : {}) }; },
      async resolveSource(r, expected) {
        assert.equal(r.provider, "beatsaver");
        assert.equal(expected.archiveSha256, "b".repeat(64));
        assert.equal(expected.entry, SOURCE_ENTRY);
        assert.equal(expected.audioSha256, sha256(pcm));
        return { sourceVersionHash: SOURCE_VERSION, sourceDownloadUrl: SOURCE_URL,
          sourceVersionVerifiedAt: SOURCE_VERIFIED_AT, entry: SOURCE_ENTRY };
      },
      async audio() { return { kind: "audio", path: audioPath, entry: SOURCE_ENTRY, async dispose() {} }; },
    } },
    compute: {
      async analyzeAudio(request) {
        assert.equal(request.audioPath, audioPath);
        events.push("analyze-original"); return original();
      },
      async run(request) {
        assert.equal(request.audioPath, audioPath);
        events.push("generate");
        return { packagePath: await writeFakePackage(request.outDir, "model-fixture"),
          log: GENERATION_LOG,
          elapsedMs: 1, bsgenVersion: "1.5.3" };
      },
    }, gate, workDir: join(root, "w"), converter: { converterVersion: "fixture-v1", profileHash: "p" },
  };
  return { root, deps, events, pipeline: createPipeline(deps) };
}

suite("musical generate/export");
test('guest can poll the base when a requested turn cannot fit the fixture', async () => {
  const h = await harness();
  try {
    const musicalVariants = { profile: 'selected-v1', mode: 'flow', lane: '90', knees: false };
    const job = await h.pipeline.submit(ref, { ...recipe, musicalVariants });
    const result = await h.pipeline.processNext();
    assert.equal(result.ok, true);
    assert.equal((await h.pipeline.jobStatus(job.jobId)).record.chartKey, result.record.chartKey);
    await assert.rejects(h.pipeline.jobStatus(job.jobId, { musicalVariants }), /Lane rulebook cannot fit/);
    assert.equal(await h.deps.queue.claim({ purpose: 'family' }), null);
  } finally { await rm(h.root, { recursive: true, force: true }); }
});

test('guest can poll an ordinary cold request shared with selected work without rewriting pins', async () => {
  const h = await harness();
  try {
    h.pipeline = createPipeline({ ...h.deps, versions: {
      stable: { version: recipe.bsgenVersion, weightsHash: recipe.weightsHash }, preview: null, legacy: null,
    } });
    const api = createApi({ pipeline: h.pipeline, options: { inline: false } });
    const guest = await api.handle({ method: 'POST', path: '/v1/requests', body: ref });
    assert.equal(guest.status, 202, JSON.stringify(guest));
    const selectedJob = await h.pipeline.submit(ref, { musicalVariants: { profile: 'selected-v1', mode: 'flow', lane: 'off', knees: false } });
    assert.equal(selectedJob.jobId, guest.body.jobId);
    const result = await h.pipeline.processNext();
    assert.equal(result.ok, true, JSON.stringify(await h.pipeline.jobStatus(guest.body.jobId)));
    assert.equal(result.record.chartKey, guest.body.chartKey);
    assert.equal(result.record.recipe.musicalAnalysisVersion, '1.0.0');
    assert.equal((await h.pipeline.lookup(ref, {})).record.chartKey, guest.body.chartKey);
    assert.equal((await h.deps.queue.claim({ purpose: 'family' })).payload.pin.chartKey, guest.body.chartKey);
    assert.deepEqual(h.events, ['analyze-original', 'generate']);
    const optOut = { musicalAnalysisVersion: null };
    assert.equal((await h.pipeline.lookup(ref, optOut)).hit, false);
    const uncached = await h.pipeline.submit(ref, optOut);
    assert.equal(uncached.state, 'queued', 'do not reuse analyzed READY or raw charts');
    assert.notEqual(uncached.chartKey, guest.body.chartKey);
    const liveRef = { ...ref, mapId: 'f03' };
    const analyzed = await h.pipeline.submit(liveRef, {});
    const find = h.deps.queue.findByKey;
    let observed = false;
    h.deps.queue.findByKey = async key => {
      if (observed) return null; // The index loses sight of work after the first hit.
      const row = await find.call(h.deps.queue, key);
      observed = Boolean(row);
      return row;
    };
    try {
      assert.equal((await h.pipeline.submit(liveRef, {})).jobId, analyzed.jobId);
      assert.ok(observed);
    } finally { h.deps.queue.findByKey = find; }
    h.deps.queue.findByKey = async () => null;
    try {
      const race = await h.pipeline.submit(liveRef, {});
      assert.equal(race.jobId, analyzed.jobId);
      assert.equal(analyzed.fresh, true);
      assert.equal(race.fresh, false, 'a join inside enqueue must not charge a second player');
    } finally { h.deps.queue.findByKey = find; }
    const separate = await h.pipeline.submit(liveRef, optOut);
    assert.notEqual(separate.jobId, analyzed.jobId, 'explicit null must not join analyzed work');
    assert.equal((await h.deps.queue.get(separate.jobId)).payload.recipe.musicalAnalysisVersion, null);
    for (const [mapId, input] of [['f01', { musicalAnalysisVersion: null }], ['f02', { bsgenVersion: recipe.bsgenVersion }]]) {
      const request = await h.pipeline.submit({ ...ref, mapId }, input);
      assert.equal((await h.deps.queue.get(request.jobId)).payload.recipe.musicalAnalysisVersion, null);
    }
  } finally { await rm(h.root, { recursive: true, force: true }); }
});
test('guest can poll the completed base even if family scheduling fails', async () => {
  const h = await harness();
  try {
    const api = createApi({ pipeline: h.pipeline, options: { inline: false } });
    const guest = await api.handle({ method: 'POST', path: '/v1/requests', body: { ...ref, recipe } });
    assert.equal(guest.status, 202, JSON.stringify(guest));
    const enqueue = h.deps.queue.enqueue;
    let observed;
    h.deps.queue.enqueue = async spec => {
      observed = { spec, status: await api.handle({ method: 'GET', path: `/v1/requests/${guest.body.jobId}` }) };
      throw new Error('family queue unavailable');
    };
    const result = await h.pipeline.processNext();
    assert.equal(result.ok, true, JSON.stringify(result));
    assert.equal(observed?.status.body.state, 'done', JSON.stringify(observed));
    assert.equal(observed.status.body.chartKey, guest.body.chartKey);
    assert.equal(observed.spec.priority, 0);
    assert.equal(observed.spec.payload.pin.sourceVersionHash, SOURCE_VERSION);
    assert.equal(observed.spec.payload.pin.packageSha256, result.record.packageSha256);
    assert.equal((await h.pipeline.jobStatus(guest.body.jobId)).state, 'done');
    h.deps.queue.enqueue = enqueue;
    await h.pipeline.lookup(ref, recipe);
    assert.equal(await h.deps.queue.claim({ purpose: 'family' }), null);
    const cached = await api.handle({ method: 'POST', path: '/v1/requests', body: { ...ref, recipe } });
    assert.equal(cached.status, 200);
    assert.equal(cached.body.chartKey, guest.body.chartKey);
    assert.equal((await h.deps.queue.claim({ purpose: 'family' })).payload.pin.chartKey, guest.body.chartKey);
    assert.deepEqual(h.events, ['analyze-original', 'generate']);
  } finally { await rm(h.root, { recursive: true, force: true }); }
});
test("My Music stays on unchanged source edits and authorized original-audio redirect outside public finalization", async () => {
  const h = await harness();
  try {
    const uploadRef = { provider: "upload", mapId: "a".repeat(64) };
    h.deps.providers.upload = h.deps.providers.beatsaver;
    const pipeline = createPipeline(h.deps);
    const generated = await pipeline.generate(uploadRef, recipe);
    const bundle = JSON.parse(new TextDecoder().decode(await pipeline.fetchPackage(generated.record)));
    assert.deepEqual(bundle.audioManifest.edits, { leadSeconds: 1.75, gainDb: 3 });
    assert.equal(bundle.audioManifest.source.serverDelivered, false);
    const authorized = [];
    const api = createApi({ pipeline, resolveIdentity: async token => token === "owner" ? { subject: "owner", tier: "paid", verified: true } : null,
      music: { async audioUrl(subject) { authorized.push(subject); return "https://original.invalid/source.wav"; } } });
    const query = { bsgenVersion: recipe.bsgenVersion, weightsHash: recipe.weightsHash, stars: "3", musicalAnalysisVersion: "1.0.0" };
    const anonymous = await api.handle({ method: "GET", path: `/v1/maps/upload/${uploadRef.mapId}/audio`, query });
    assert.equal(anonymous.status, 401);
    assert.deepEqual(authorized, []);
    const reply = await api.handle({ method: "GET", path: `/v1/maps/upload/${uploadRef.mapId}/audio`, query, headers: { authorization: "Bearer owner" } });
    assert.deepEqual(authorized, ["owner"], "existing music owner/share seam remains required");
    assert.equal(reply.status, 302, "private original-audio delivery contract remains unchanged");
    assert.equal(reply.headers.location, "https://original.invalid/source.wav");
  } finally { await rm(h.root, { recursive: true, force: true }); }
});
test("bakes nonzero lead exactly once into raw manifest, converted and cached responses", async () => {
  const h = await harness();
  try {
    const first = await h.pipeline.generate(ref, recipe);
    assert.deepEqual(h.events, ["analyze-original", "generate"]);
    assert.equal(first.record.recipe.musicalAnalysisVersion, "1.0.0");
    const bundle = JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage(first.record)));
    const m = bundle.audioManifest;
    assert.deepEqual(m.edits, { leadSeconds: 1.75, gainDb: 3 });
    assert.deepEqual(m.source, { provider: "beatsaver", mapId: ref.mapId,
      archiveSha256: "b".repeat(64), entry: SOURCE_ENTRY, serverDelivered: false,
      sourceVersionHash: SOURCE_VERSION, sourceDownloadUrl: SOURCE_URL });
    assert.deepEqual(m.verify, { kind: "sha256", sha256: sha256(await readFile(join(h.root, "original.wav"))) });
    assert.equal(first.record.sourceVersionVerifiedAt, SOURCE_VERIFIED_AT);
    assert.equal(first.record.audioBlobKey, undefined);
    assert.equal(m.musicalAnalysis.sections[0].start.chartSeconds, 1.75);
    assert.equal(m.musicalAnalysis.drops[0].sourceSeconds, 4);
    assert.equal(m.musicalAnalysis.drops[0].chartSeconds, 5.75);
    assert.equal(m.musicalAnalysis.energy.bins[0].end.chartSeconds, 9.75);
    assert.equal(m.musicalAnalysis.drops[0].beat, null);
    const raw = unzipSync(await h.deps.blobs.get(first.record.rawChartsKey));
    assert.ok(!raw[bundle.songFilename], "stored raw zip must not retain a song master");
    const rawManifest = JSON.parse(new TextDecoder().decode(raw[MANIFEST_ENTRY]));
    assert.deepEqual(rawManifest.edits, { leadSeconds: 1.75, gainDb: 3 });
    assert.equal(rawManifest.source.serverDelivered, false);
    assert.deepEqual(rawManifest.musicalAnalysis, m.musicalAnalysis, "delivery never realigns raw chart timing");
    const rawBytes = await h.deps.blobs.get(first.record.rawChartsKey);
    const second = await h.pipeline.generate(ref, recipe);
    assert.equal(second.skipped, true);
    assert.deepEqual(h.events, ["analyze-original", "generate"]);
    assert.deepEqual(await h.pipeline.fetchPackage(second.record), await h.pipeline.fetchPackage(first.record));
    const reconverter = createPipeline({ ...h.deps, converter: { converterVersion: "fixture-v2", profileHash: "p" } });
    const reconverted = await reconverter.generate(ref, recipe);
    assert.equal(reconverted.reconverted, true);
    const again = JSON.parse(new TextDecoder().decode(await reconverter.fetchPackage(reconverted.record)));
    assert.deepEqual(again.audioManifest, m, "reconversion preserves original source edits and baked alignment");
    assert.deepEqual(await h.deps.blobs.get(first.record.rawChartsKey), rawBytes, "CPU reconversion must not rewrite raw manifest or charts");
    assert.deepEqual(h.events, ["analyze-original", "generate"]);
  } finally { await rm(h.root, { recursive: true, force: true }); }
});

test("new version misses legacy raw cache without relabeling historical packages", async () => {
  const h = await harness();
  try {
    const old = await h.pipeline.generate(ref, { ...recipe, musicalAnalysisVersion: null });
    const oldBytes = await h.pipeline.fetchPackage(old.record);
    assert.equal(JSON.parse(new TextDecoder().decode(oldBytes)).audioManifest.musicalAnalysis, undefined);
    const fresh = await h.pipeline.generate(ref, recipe);
    assert.notEqual(fresh.record.intermediateKey, old.record.intermediateKey);
    assert.notEqual(fresh.record.chartKey, old.record.chartKey);
    assert.deepEqual(h.events, ["generate", "analyze-original", "generate"]);
    assert.deepEqual(await h.pipeline.fetchPackage(old.record), oldBytes);
    assert.equal((await h.pipeline.lookup(ref, recipe)).record.chartKey, fresh.record.chartKey);
  } finally { await rm(h.root, { recursive: true, force: true }); }
});

test("gate rejection and missing analysis never publish an annotated cache entry", async () => {
  const h = await harness(createRejectingGate("provider_payload"));
  try {
    await expectCode(() => h.pipeline.generate(ref, recipe), "provider_payload");
    assert.equal((await h.pipeline.lookup(ref, recipe)).hit, false);
    delete h.deps.compute.analyzeAudio;
    const missing = createPipeline(h.deps);
    await expectCode(() => missing.generate({ ...ref, mapId: "missing-analyzer" }, recipe), "generation_failed");
    assert.equal((await missing.lookup({ ...ref, mapId: "missing-analyzer" }, recipe)).hit, false);
    const invalid = createPipeline({ ...h.deps, gate: createPermissiveGate(), compute: { ...h.deps.compute, async analyzeAudio() { return null; } } });
    await expectCode(() => invalid.generate({ ...ref, mapId: "null-analysis" }, recipe), "generation_failed");
    assert.equal((await invalid.lookup({ ...ref, mapId: "null-analysis" }, recipe)).hit, false);
  } finally { await rm(h.root, { recursive: true, force: true }); }
});

test("alignment does not mutate source and refuses already shifted analysis", async () => {
  const source = original();
  const shifted = alignMusicalAnalysis(source, { leadSeconds: 1.75 });
  assert.equal(source.drops[0].chartSeconds, 4);
  assert.throws(() => alignMusicalAnalysis(shifted, { leadSeconds: 1.75 }), /unshifted/);
});

suite("opt-in strict musical variant export");
test("selected plans use existing storage/cache, preserve chart hashes and survive converter-only replay", async () => {
  const h = await harness();
  h.deps.compute.analyzeAudio = async () => { h.events.push("analyze-original"); return emptyEvidence(); };
  try {
    const unselected = await h.pipeline.generate(ref, recipe);
    const oldBytes = await h.pipeline.fetchPackage(unselected.record);
    const old = JSON.parse(new TextDecoder().decode(oldBytes));
    assert.equal(old.musicalVariants, undefined);
    const request = { ...recipe, musicalVariants: selected() };
    const first = await h.pipeline.generate(ref, request);
    assert.notEqual(first.record.intermediateKey, unselected.record.intermediateKey);
    assert.deepEqual(first.record.recipe.musicalVariants, request.musicalVariants);
    const bytes = await h.pipeline.fetchPackage(first.record);
    const bundle = JSON.parse(new TextDecoder().decode(bytes));
    assert.deepEqual(bundle.packages, old.packages, "opt-in annotation must not rewrite any chart or strict package");
    assert.equal(validateMusicalVariantAnnotations(bundle.musicalVariants), bundle.musicalVariants);
    assert.deepEqual(bundle.musicalVariants.plans.map((p) => [p.variant, p.transitions.length]), [["mixed", 0], ["ninety", 0], ["full-circle", 0]]);
    for (const entry of bundle.packages) {
      const validation = await validateAuthoredPackage(entry.package);
      assert.equal(validation.valid, true); assert.equal(validation.packageHash, entry.packageHash);
      const binding = bundle.musicalVariants.chartBindings.find((b) => b.packageId === entry.packageId);
      assert.equal(binding.packageHash, entry.packageHash);
      assert.deepEqual(binding.chartIds, entry.package.charts.map((c) => c.chartId).sort());
    }
    const raw = unzipSync(await h.deps.blobs.get(first.record.rawChartsKey));
    assert.ok(!raw[bundle.songFilename]);
    assert.equal((await h.pipeline.lookup(ref, request)).record.chartKey, first.record.chartKey);
    assert.equal((await h.pipeline.generate(ref, request)).skipped, true);
    assert.deepEqual(await h.pipeline.fetchPackage(first.record), bytes);
    assert.deepEqual(await h.pipeline.fetchPackage(unselected.record), oldBytes, "unselected historical bytes stay unchanged");
    const eventCount = h.events.length;
    const upgraded = createPipeline({ ...h.deps, converter: { converterVersion: "fixture-v2", profileHash: "p" } });
    const again = await upgraded.generate(ref, request);
    assert.equal(again.reconverted, true);
    const rebaked = JSON.parse(new TextDecoder().decode(await upgraded.fetchPackage(again.record)));
    assert.deepEqual(rebaked.musicalVariants, bundle.musicalVariants);
    assert.equal(h.events.length, eventCount, "converter-only replay must not reanalyze or run models");
    assert.deepEqual(again.record.recipe.musicalVariants, request.musicalVariants);
  } finally { await rm(h.root, { recursive: true, force: true }); }
});

test("different cold selections cannot join another selection's queue result", async () => {
  const h = await harness();
  h.deps.compute.analyzeAudio = async () => emptyEvidence();
  try {
    const a = { ...recipe, musicalVariants: { ...selected(), variants: ["mixed"] } };
    const b = { ...recipe, musicalVariants: { ...selected(), variants: ["ninety"] } };
    const qa = await h.pipeline.submit(ref, a), qb = await h.pipeline.submit(ref, b);
    assert.notEqual(qa.jobId, qb.jobId); assert.notEqual(qa.chartKey, qb.chartKey);
    assert.equal((await h.pipeline.processNext()).ok, true);
    assert.equal((await h.pipeline.processNext()).ok, true);
    for (const [job, variant] of [[qa, "mixed"], [qb, "ninety"]]) {
      const status = await h.pipeline.jobStatus(job.jobId);
      assert.equal(status.state, "done"); assert.equal(status.record.chartKey, job.chartKey);
      const bundle = JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage(status.record)));
      assert.deepEqual(bundle.musicalVariants.plans.map((p) => p.variant), [variant]);
    }
  } finally { await rm(h.root, { recursive: true, force: true }); }
});

test("canonical reservations include every chart, long activity, approach, late judgement and caller activity", async () => {
  const timing = { anchorMs: 0, tempoSegments: [{ startBeat: 0, bpm: 120 }, { startBeat: 4, bpm: 60 }],
    stopSegments: [{ startBeat: 6, durationMs: 500 }], timeSignatureSegments: [{ startBeat: 0, numerator: 4, denominator: 4 }] };
  const spawnTiming = deriveBeatSaberSpawnTiming(120, 10, 0);
  const pkg = { packageId: "test-package", source: { spawnTiming }, song: { durationSec: 30, timing }, charts: [
    { chartId: "flow", beats: [{ start: 2 }] },
    { chartId: "boxing", beats: [{ start: 4, end: 8 }] },
    { chartId: "knee", beats: [{ start: 10, end: 11 }] },
  ] };
  const bundle = { audioManifest: { sourceDurationSeconds: 30, edits: { leadSeconds: 0 } }, packages: [{ package: pkg, packageHash: `sha256:${"a".repeat(64)}` }] };
  const selection = { ...selected(), activityIntervalsMs: [{ startMs: 20_000, endMs: 21_000 }] };
  const input = structuredClone(bundle);
  const result = collectMusicalVariantReservations(bundle, selection);
  assert.deepEqual(result.occupiedIntervalsMs, [
    { startMs: 20_000, endMs: 21_000 }, { startMs: 0, endMs: 2000 },
    { startMs: 1000, endMs: 7500 }, { startMs: 7500, endMs: 10500 },
  ]);
  assert.deepEqual(bundle, input, "reservation collection must not rewrite charts");
  const analysis = { schema: "bsgen.musical-analysis", schemaVersion: 1, sections: [], drops: [
    { id: "toy-safe", chartSeconds: 15, strength: 1, confidence: 1, reasons: [] },
    { id: "toy-unsafe", chartSeconds: 20, strength: 1, confidence: 1, reasons: [] },
  ] };
  const plan = bakeMusicalVariantPlan({ ...result, analysis, policy: { ...selection.policy, maximumShiftMs: 0 }, variant: "mixed" });
  assert.deepEqual(plan.transitions.map((t) => [t.sourceCandidateId, t.cutTimeMs]), [["toy-safe", 15_000]]);
  assert.deepEqual(plan.transitions[0].state, { mode: "boxing" });
  const mismatched = structuredClone(bundle); mismatched.packages.push(structuredClone(mismatched.packages[0]));
  mismatched.packages[1].package.packageId = "another"; mismatched.packages[1].package.song.timing.anchorMs = 1;
  assert.throws(() => collectMusicalVariantReservations(mismatched, selection), /identical canonical timing/);
  const missing = structuredClone(bundle); delete missing.packages[0].package.source.spawnTiming;
  assert.throws(() => collectMusicalVariantReservations(missing, selection), /Spawn timing/);
  const unknownDuration = structuredClone(bundle); unknownDuration.audioManifest.sourceDurationSeconds = null;
  unknownDuration.audioManifest.edits.leadSeconds = 1;
  assert.throws(() => collectMusicalVariantReservations(unknownDuration, selection), /known audio endpoint/);
});

test("invalid selected evidence and missing explicit policy never publish a selected cache result", async () => {
  const h = await harness();
  try {
    const request = { ...recipe, musicalVariants: selected() };
    await expectCode(() => h.pipeline.generate(ref, request), "generation_failed"); // intentionally incomplete candidate fixture
    assert.equal((await h.pipeline.lookup(ref, request)).hit, false);
    const absent = selected(); delete absent.lateJudgementMs;
    await expectCode(() => h.pipeline.generate(ref, { ...recipe, musicalVariants: absent }), "invalid_request");
    await expectCode(() => h.pipeline.generate(ref, { ...request, musicalAnalysisVersion: null }), "invalid_request");
  } finally { await rm(h.root, { recursive: true, force: true }); }
});

test("v2 configured recipe uses the existing queue/cache/reconversion path and preserves v1 bytes", async () => {
  const h = await harness();
  h.deps.compute.analyzeAudio = async () => { h.events.push("analyze-original"); return emptyEvidence(); };
  try {
    const v1 = await h.pipeline.generate(ref, { ...recipe, musicalVariants: selected() });
    const oldBytes = await h.pipeline.fetchPackage(v1.record);
    const config = { ...selected(), version: "2.0.0", knees: { profiles: [["left"], ["left", "right"], ["right"]],
      durations: { prepareMs: 2000, holdMs: 600, descentMs: 600, recoveryMs: 800 } } };
    const request = { ...recipe, musicalVariants: config };
    const v2 = await h.pipeline.generate(ref, request);
    const bytes = await h.pipeline.fetchPackage(v2.record);
    const bundle = JSON.parse(new TextDecoder().decode(bytes));
    assert.equal(bundle.musicalVariants.schemaVersion, 2);
    assert.deepEqual(bundle.musicalVariants.kneePlans.map(p => p.cues.length), [0, 0, 0]);
    assert.deepEqual(bundle.packages, JSON.parse(new TextDecoder().decode(oldBytes)).packages);
    assert.equal((await h.pipeline.generate(ref, request)).skipped, true);
    const tuned = structuredClone(request); tuned.musicalVariants.knees.durations.holdMs = 700;
    const job = await h.pipeline.submit(ref, tuned);
    assert.notEqual(job.chartKey, v2.record.chartKey);
    assert.equal((await h.pipeline.processNext()).ok, true);
    const tunedBundle = JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage((await h.pipeline.jobStatus(job.jobId)).record)));
    assert.equal(tunedBundle.musicalVariants.kneePlans[0].durations.holdMs, 700);
    const events = h.events.length;
    const upgraded = createPipeline({ ...h.deps, converter: { converterVersion: "fixture-v2", profileHash: "p" } });
    const replay = await upgraded.generate(ref, request);
    assert.equal(replay.reconverted, true);
    assert.deepEqual(JSON.parse(new TextDecoder().decode(await upgraded.fetchPackage(replay.record))).musicalVariants, bundle.musicalVariants);
    assert.equal(h.events.length, events);
    assert.deepEqual(await h.pipeline.fetchPackage(v1.record), oldBytes);
  } finally { await rm(h.root, { recursive: true, force: true }); }
});

test("typed generation misses old cache identities while v1/v2 cached packets remain closed and unchanged", async () => {
  const { validateMusicalVariantAnnotations } = await import('@aerobeat/web-content-authoring/musical-variant-annotations');
  const h = await harness();
  h.deps.compute.analyzeAudio = async () => { h.events.push('analyze-original'); return emptyEvidence(); };
  const knees = { profiles: [['left'], ['left', 'right'], ['right']], durations: { prepareMs: 2000, holdMs: 600, descentMs: 600, recoveryMs: 800 } };
  try {
    const cached = [];
    for (const version of ['1.0.0', '2.0.0']) {
      const config = { ...selected(), version, ...(version === '2.0.0' ? { knees } : {}) };
      const result = await h.pipeline.generate(ref, { ...recipe, musicalVariants: config });
      const bytes = await h.pipeline.fetchPackage(result.record);
      const a = JSON.parse(new TextDecoder().decode(bytes)).musicalVariants;
      assert.equal(validateMusicalVariantAnnotations(a), a);
      const unknown = structuredClone(a); unknown.plans[0].cueDurationMs = 2400;
      assert.throws(() => validateMusicalVariantAnnotations(unknown), 'old closed versions do not accept typed fields');
      cached.push({ record: result.record, bytes });
    }
    const config = { ...selected(), version: '3.0.0', knees, policy: { ...selected().policy, cueLeadMs: 2400 } };
    const request = { ...recipe, musicalVariants: config };
    assert.equal((await h.pipeline.lookup(ref, request)).hit, false);
    const result = await h.pipeline.generate(ref, request);
    assert.ok(cached.every(c => c.record.chartKey !== result.record.chartKey));
    const packet = JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage(result.record)));
    assert.equal(packet.musicalVariants.schemaVersion, 3); assert.deepEqual(packet.musicalVariants.stanceActions, []);
    assert.equal(validateMusicalVariantAnnotations(packet.musicalVariants), packet.musicalVariants);
    assert.ok(packet.musicalVariants.plans.every(p => p.cueDurationMs === (p.variant === 'mixed' ? 2400 : 600)));
    assert.equal((await h.pipeline.generate(ref, request)).skipped, true);
    const events = h.events.length;
    const upgraded = createPipeline({ ...h.deps, converter: { converterVersion: 'fixture-typed-replay', profileHash: 'p' } });
    const replay = await upgraded.generate(ref, request);
    assert.equal(replay.reconverted, true);
    assert.deepEqual(JSON.parse(new TextDecoder().decode(await upgraded.fetchPackage(replay.record))).musicalVariants, packet.musicalVariants);
    assert.equal(h.events.length, events);
    for (const c of cached) assert.deepEqual(await h.pipeline.fetchPackage(c.record), c.bytes, 'old500 cache bytes never relabeled as fixed');
  } finally { await rm(h.root, { recursive: true, force: true }); }
});

test('actual selected handler/pipeline uses REAL baker for90/360 and laneoff flow/mixed with kneesOFF/ON over one immutable analyzed base', async () => {
  const h = await harness();
  // Synthesize dense model output IN the existing real archive fixture. Normal
  // converter, sanity, pipeline, storage and handler remain production paths.
  // These are not real-song music/installed or model-quality assertions.
  h.deps.compute.analyzeAudio = async () => {
    h.events.push('analyze-original');
    const point = chartSeconds => ({ sourceSeconds: chartSeconds, chartSeconds, beat: null });
    return { ...emptyEvidence(), sections: Array.from({ length: 16 }, (_, index) => ({ id: `selected-${index}`, start: point(10 + index * 10), end: point(11 + index * 10), strength: 1, confidence: 1, reasons: ['energy_change'] })), drops: [35, 95, 155].map((time, index) => ({ id: `selected-knee-${index}`, ...point(time), strength: 1, confidence: 1, reasons: ['sustained_energy_release'] })) };
  };
  h.deps.compute.run = async request => {
    h.events.push('generate');
    const packagePath = await writeFakePackage(request.outDir, 'selected-natural-source');
    const entries = unzipSync(await readFile(packagePath));
    for (const [name, bytes] of Object.entries(entries)) {
      if (!name.toLowerCase().endsWith('.dat') || name.toLowerCase() === 'info.dat') continue;
      const map = JSON.parse(new TextDecoder().decode(bytes));
      if (Array.isArray(map._notes)) {
        const first = map._notes.find(note => note._type === 0 || note._type === 1);
        map._notes = Array.from({ length: 350 }, (_, index) => index + 2).map(_time => ({ ...first, _time })); map._obstacles = []; map._sliders = []; map.sliders = [];
      } else if (Array.isArray(map.colorNotes)) {
        map.colorNotes = Array.from({ length: 350 }, (_, index) => index + 2).map(b => ({ ...map.colorNotes[0], b }));
        for (const key of ['bombNotes', 'obstacles', 'sliders', 'burstSliders']) map[key] = [];
      } else continue;
      entries[name] = new TextEncoder().encode(JSON.stringify(map));
    }
    await writeFile(packagePath, zipSync(entries));
    return { packagePath, log: GENERATION_LOG, elapsedMs: 1, bsgenVersion: '1.5.3' };
  };
  const api = createApi({ pipeline: h.pipeline, options: { inline: false }, resolveIdentity: async token => token === 'local-paid' ? { subject: 'selected-natural-test', tier: 'paid', verified: true } : null });
  // All selected profiles derive guaranteed moves by replacing source activity.
  // Cold selections still share one unchanged analyzed base and model job.
  const profiles = [{ profile: 'selected-v1', mode: 'mixed', lane: '360', knees: true }, { profile: 'selected-v1', mode: 'mixed', lane: '90', knees: true }, { profile: 'selected-v1', mode: 'boxing', lane: '360', knees: false },
    { profile: 'selected-v1', mode: 'flow', lane: 'off', knees: true },
    { profile: 'selected-v1', mode: 'flow', lane: 'off', knees: false },
    { profile: 'selected-v1', mode: 'mixed', lane: 'off', knees: false },
    { profile: 'selected-v1', mode: 'mixed', lane: 'off', knees: true }];
  const query = profile => ({ bsgenVersion: recipe.bsgenVersion, weightsHash: recipe.weightsHash, stars: '3', musicalVariants: JSON.stringify(profile) });
  try {
    const [queued, joined] = await Promise.all([profiles[0], profiles[2]].map(profile => api.handle({ method: 'POST', path: '/v1/requests', headers: { authorization: 'Bearer local-paid' }, body: { ...ref, recipe: { ...recipe, musicalVariants: profile } } })));
    assert.equal(queued.status, 202, JSON.stringify(queued)); assert.equal(joined.status, 202, JSON.stringify(joined));
    assert.equal(queued.body.jobId, joined.body.jobId, 'all requested profiles join ONE analyzed base job');
    assert.notEqual(queued.body.chartKey, joined.body.chartKey, 'requesting profiles retain own final identities');
    const enqueue = h.deps.queue.enqueue;
    let atHandoff;
    h.deps.queue.enqueue = async spec => {
      if (spec.payload?.purpose === 'family') {
        atHandoff = await Promise.all([queued,joined].map(reply => h.deps.catalog.getChart(reply.body.chartKey)));
      }
      return enqueue.call(h.deps.queue, spec);
    };
    const baseResult = await h.pipeline.processNext(); assert.equal(baseResult.ok, true, JSON.stringify(await h.pipeline.jobStatus(queued.body.jobId)));
    h.deps.queue.enqueue = enqueue;
    assert.deepEqual(atHandoff?.map(row => row?.chartKey), [queued.body.chartKey, joined.body.chartKey]);
    assert.equal((await h.deps.catalog.listByIntermediate(baseResult.record.intermediateKey)).length, 3, 'only base and requested selections before backfill');
    const family = await h.deps.queue.claim({ purpose: 'family', maxPriority: 0 });
    assert.equal(family?.payload.pin.chartKey, baseResult.record.chartKey);
    assert.equal(family.payload.pin.packageBlobKey, baseResult.record.packageBlobKey);
    assert.equal(await h.deps.queue.claim({ purpose: 'family' }), null);
    const rawBefore = await h.deps.blobs.get(baseResult.record.rawChartsKey), baseBefore = await h.pipeline.fetchPackage(baseResult.record);
    const packets = [];
    for (const profile of profiles) {
      const status = await api.handle({ method: 'GET', headers: { authorization: 'Bearer local-paid' }, path: `/v1/requests/${queued.body.jobId}`, query: { musicalVariants: JSON.stringify(profile) } });
      assert.equal(status.status, 200, JSON.stringify({ status, profile })); assert.equal(status.body.state, 'done', JSON.stringify(status));
      assert.deepEqual(status.body.selectedMusicalProfile, profile);
      if (profile === profiles[0]) {
        assert.equal(status.body.chartKey, queued.body.chartKey);
        // Simulate a catalog populated before family scheduling was enabled.
        const queue = createLocalQueueStore({ root: join(h.root, 'empty-queue') });
        const cachedPipeline = createPipeline({ ...h.deps, queue });
        const cached = await cachedPipeline.submit(ref, { ...recipe, musicalVariants: profile });
        assert.equal(cached.state, 'done');
        assert.equal(cached.record.chartKey, queued.body.chartKey);
        const recovered = await queue.claim({ purpose: 'family', maxPriority: 0 });
        assert.deepEqual(recovered?.payload.pin, family.payload.pin);
      }
      if (profile === profiles[2]) assert.equal(status.body.chartKey, joined.body.chartKey);
      if (profile.lane !== 'off') assert.equal(status.body.laneChangesAvailable, true, JSON.stringify(status));
      else assert.equal(Object.hasOwn(status.body, 'laneChangesAvailable'), false);
      if (profile.knees) assert.equal(status.body.kneeStrikesAvailable, true);
      if (profile.mode === 'mixed') assert.equal(status.body.modeSwitchesAvailable, true);
      assert.equal(Object.hasOwn(status.body, 'message'), false);
      const reply = await api.handle({ method: 'GET', headers: { authorization: 'Bearer local-paid' }, path: `/v1/maps/beatsaver/${ref.mapId}/package`, query: query(profile) });
      assert.equal(reply.status, 200, JSON.stringify(reply));
      const packet = JSON.parse(new TextDecoder().decode(reply.body)); packets.push(packet);
      const audio = await api.handle({ method: 'GET', headers: { authorization: 'Bearer local-paid' }, path: `/v1/maps/beatsaver/${ref.mapId}/audio`, query: query(profile) });
      assert.equal(audio.status, 422, JSON.stringify(audio));
      assert.equal(audio.body.code, 'audio_unavailable', 'BeatSaver audio route cannot recreate or serve hosted audio');
      assert.equal(audio.headers?.location, undefined);
      assert.deepEqual(packet.audioManifest.edits, { leadSeconds: 1.75, gainDb: 3 });
      assert.deepEqual(packet.audioManifest.source, { provider: 'beatsaver', mapId: ref.mapId,
        archiveSha256: 'b'.repeat(64), entry: SOURCE_ENTRY, serverDelivered: false,
        sourceVersionHash: SOURCE_VERSION, sourceDownloadUrl: SOURCE_URL });
      assert.deepEqual(packet.audioManifest.verify, { kind: 'sha256', sha256: sha256(await readFile(join(h.root, 'original.wav'))) });
      const a = packet.musicalVariants;
      assert.equal(packet.bsgenVersion, '1.5.3');
      assert.equal(packet.variantHeuristicVersion, '1.2.8');
      const untagged = packet.packages.map(({ bsgenVersion, variantHeuristicVersion, ...entry }) => {
        assert.equal(bsgenVersion, packet.bsgenVersion);
        assert.equal(variantHeuristicVersion, packet.variantHeuristicVersion);
        return entry;
      });
      for (const entry of packet.packages) {
        assert.equal(entry.package.song.audio, undefined, 'source delivery does not bind hosted audio into native charts');
        const checked = await validateAuthoredPackage(entry.package);
        assert.equal(checked.valid, true); assert.equal(checked.packageHash, entry.packageHash);
        if (a) {
          const binding = a.chartBindings.find(binding => binding.packageId === entry.packageId);
          assert.equal(binding.packageHash, entry.packageHash);
          assert.deepEqual(binding.chartIds, entry.package.charts.map(chart => chart.chartId).sort());
        }
      }
      if (profile.lane === 'off' && profile.mode === 'flow' && !profile.knees) {
        assert.equal(Object.hasOwn(packet, 'musicalVariants'), false, 'Flow/off/kneesOFF keeps ordinary transport without an annotation carrier');
        assert.deepEqual(untagged, JSON.parse(new TextDecoder().decode(baseBefore)).packages);
        continue;
      }
      assert.equal(a.schemaVersion, profile.knees ? 5 : profile.lane !== 'off' ? 4 : 3);
      assert.equal(Object.hasOwn(a, 'kneePlans'), profile.knees);
      if (profile.knees) assert.deepEqual(a.kneePlans.map(plan => plan.cues.length), [3, 3, 3], 'selected handler preserves all three grab profiles and this fixture\'s three real opportunities');
      if (profile.lane !== 'off') {
        const route = a.plans.find(plan => plan.variant === 'lane-turns');
        assert.ok(route.transitions.length >= 2);
        assert.equal(route.initialState.headingDegrees, 0);
        assert.equal(route.transitions.at(-1).state.headingDegrees, 0);
        assert.ok(route.transitions.every(cut => cut.cutTimeMs > cut.cueTimeMs));
      }
      if (profile.lane === 'off') {
        assert.notDeepEqual(untagged, JSON.parse(new TextDecoder().decode(baseBefore)).packages, 'body/mode windows replace dense original activity even with lanes OFF');
        if (profile.mode === 'flow') {
          assert.deepEqual(a.plans, [{ variant: 'full-circle', cueDurationMs: 600, initialState: { clockPosition: 12, headingDegrees: 0 }, transitions: [] }], 'Flow knee-only carrier is NOT a360 success');
        } else {
          assert.deepEqual(a.plans.map(plan => plan.variant), ['mixed'], 'Mixed/off has no lane carrier');
          assert.ok(a.plans[0].transitions.length > 0, 'Mixed/off retains positive real-baker mode transitions with kneesOFF or ON');
          assert.ok(a.plans[0].transitions.length >= 2);
          assert.equal(a.plans[0].cueDurationMs, 1500);
        }
      }
    }
    assert.deepEqual(h.events, ['analyze-original', 'generate'], 'all selected toggles reuse one analyzed model base');
    assert.deepEqual(await h.deps.blobs.get(baseResult.record.rawChartsKey), rawBefore);
    assert.deepEqual(await h.pipeline.fetchPackage(baseResult.record), baseBefore);
    assert.notDeepEqual(packets[0].packages, packets[2].packages, 'different modifiers derive their own actual activity');
    assert.notDeepEqual(packets[1].musicalVariants, packets[0].musicalVariants, '90 and360 keep separate selected choreography');
    assert.deepEqual(packets[0].audioManifest, packets[1].audioManifest);
  } finally { await rm(h.root, { recursive: true, force: true }); }
});
