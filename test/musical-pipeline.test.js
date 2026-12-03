// @ts-check
// Real service generate/export/converter/store boundary with explicitly injected
// analyzer and model fixtures. This is NOT an installed model-generation claim.
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { suite, test, expectCode } from "../scripts/run-tests.js";
import { writeFakePackage } from "./helpers/fake-package.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { alignMusicalAnalysis } from "../src/pipeline/musical-analysis.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createPermissiveGate, createRejectingGate } from "../src/pipeline/gate.js";
import { MANIFEST_ENTRY } from "../src/client/assemble.js";

const point = (s) => ({ sourceSeconds: s, chartSeconds: s, beat: null });
const original = () => ({ schema: "bsgen.musical-analysis", schemaVersion: 1,
  algorithmVersion: "1.0.0", timing: { audioLeadInSeconds: 0, beatCount: 0 },
  sections: [{ start: point(0), end: point(8) }], drops: [{ ...point(4) }],
  energy: { bins: [{ start: point(0), end: point(8), rmsRelative: 0.5 }] } });
const recipe = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [3] };
const ref = { provider: "beatsaver", mapId: "musical-fixture" };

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
      async resolve(r) { return { ref: r, archiveDigest: "b".repeat(64), title: "Fixture" }; },
      async audio() { return { kind: "audio", path: audioPath, async dispose() {} }; },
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
          log: "song: starts at 0.25 s; 1.75 s of silence put before it\nsong: -20 LUFS, quieter than target; raised 3.0 dB",
          elapsedMs: 1, bsgenVersion: "1.5.3" };
      },
    }, gate, workDir: join(root, "w"), converter: { converterVersion: "fixture-v1", profileHash: "p" },
  };
  return { root, deps, events, pipeline: createPipeline(deps) };
}

suite("musical generate/export");
test("bakes nonzero lead exactly once into raw manifest, converted and cached responses", async () => {
  const h = await harness();
  try {
    const first = await h.pipeline.generate(ref, recipe);
    assert.deepEqual(h.events, ["analyze-original", "generate"]);
    assert.equal(first.record.recipe.musicalAnalysisVersion, "1.0.0");
    const bundle = JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage(first.record)));
    const m = bundle.audioManifest;
    assert.equal(m.edits.leadSeconds, 1.75);
    assert.equal(m.edits.gainDb, 3);
    assert.equal(m.musicalAnalysis.sections[0].start.chartSeconds, 1.75);
    assert.equal(m.musicalAnalysis.drops[0].sourceSeconds, 4);
    assert.equal(m.musicalAnalysis.drops[0].chartSeconds, 5.75);
    assert.equal(m.musicalAnalysis.energy.bins[0].end.chartSeconds, 9.75);
    assert.equal(m.musicalAnalysis.drops[0].beat, null);
    const raw = unzipSync(await h.deps.blobs.get(first.record.rawChartsKey));
    assert.ok(!raw[bundle.songFilename], "stored raw zip must not retain a song master");
    assert.deepEqual(JSON.parse(new TextDecoder().decode(raw[MANIFEST_ENTRY])), m);
    const second = await h.pipeline.generate(ref, recipe);
    assert.equal(second.skipped, true);
    assert.deepEqual(h.events, ["analyze-original", "generate"]);
    assert.deepEqual(await h.pipeline.fetchPackage(second.record), await h.pipeline.fetchPackage(first.record));
    const reconverter = createPipeline({ ...h.deps, converter: { converterVersion: "fixture-v2", profileHash: "p" } });
    const reconverted = await reconverter.generate(ref, recipe);
    assert.equal(reconverted.reconverted, true);
    const again = JSON.parse(new TextDecoder().decode(await reconverter.fetchPackage(reconverted.record)));
    assert.deepEqual(again.audioManifest, m, "reconversion must preserve baked alignment byte values");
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
