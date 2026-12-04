// CPU-only replay of an existing generated archive through the actual service.
// This runs the real original-PCM analyzer, gate, converter, strip/store/cache path.
// It does NOT invoke model inference or assert that replay charts match the source.
// Usage: node scripts/check-musical-export.js AUDIO ZIP BSGEN_ROOT PYTHON VENDOR_ROOT OUT [LEAD] [HISTORICAL_MANIFEST] [MUSICAL_VARIANTS_JSON]
// MUSICAL_VARIANTS_JSON is trusted explicit configuration, never a product default.
// Pair a retained manifest with its matching original and charts; no inference.
import assert from "node:assert/strict";
import { copyFile, mkdir, writeFile, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { unzipSync } from "fflate";
import { createPipeline } from "../src/pipeline/generate.js";
import { createLocalComputeRunner } from "../src/local/compute-runner.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createAeroBeatGate } from "../src/pipeline/beatsaver-gate.js";
import { sha256 } from "../src/pipeline/manifest.js";
import { MANIFEST_ENTRY } from "../src/client/assemble.js";
import { collectMusicalVariantReservations } from "../src/pipeline/musical-variants.js";
import { validateMusicalVariantAnnotations } from "@aerobeat/web-content-authoring";
const [audio, zip, bsgenRoot, python, vendorRoot, output, leadInput = "1.75", historicalManifestPath, musicalVariantsPath] = process.argv.slice(2);
const musicalVariants = musicalVariantsPath ? JSON.parse(await readFile(musicalVariantsPath, "utf8")) : undefined;
const historical = historicalManifestPath ? JSON.parse(await readFile(historicalManifestPath, "utf8")) : null;
if (![audio, zip, bsgenRoot, python, vendorRoot, output].every(Boolean)) throw new Error("required: AUDIO ZIP BSGEN_ROOT PYTHON VENDOR_ROOT OUT [LEAD]");
const lead = historical?.edits?.leadSeconds ?? Number(leadInput);
assert.ok(Number.isFinite(lead) && lead > 0 && lead <= 10);
const out = resolve(output);
await mkdir(out, { recursive: true });
const analyzer = createLocalComputeRunner({ bsgenRoot: resolve(bsgenRoot), python: resolve(python), device: "cpu" });
const events = [];
const blobs = createLocalBlobStore({ root: join(out, "blobs") });
const digest = historical?.source?.archiveSha256 ?? sha256(new Uint8Array(await readFile(audio)));
const pipeline = createPipeline({
  blobs, catalog: createLocalCatalogStore({ root: join(out, "catalog") }),
  queue: createLocalQueueStore({ root: join(out, "queue") }),
  compute: {
    async analyzeAudio(request) { events.push("actual-original-PCM-analysis"); return analyzer.analyzeAudio(request); },
    async run(request) {
      events.push("existing-archive-replay-NOT-model-inference");
      const packagePath = join(request.outDir, "replay.zip");
      await copyFile(zip, packagePath);
      // Explicit controlled alignment input, NOT a claim about a model's own log.
      return { packagePath, log: `song: starts at 0.00 s; ${lead.toFixed(2)} s of silence put before it`, elapsedMs: 0, bsgenVersion: "archive-replay" };
    },
  },
  providers: { beatsaver: {
    async resolve(ref) { return { ref, archiveDigest: digest, title: "CPU export archive replay" }; },
    async audio() { return { kind: "audio", path: resolve(audio), async dispose() {} }; },
  } },
  gate: createAeroBeatGate({ vendorRepoPath: resolve(vendorRoot) }),
  workDir: join(out, "work"), converter: { converterVersion: "musical-cpu-replay-v1", profileHash: "default" },
});
const ref = { provider: "beatsaver", mapId: historical?.source?.mapId ?? "musical-cpu-replay" };
const recipe = { bsgenVersion: "archive-replay", weightsHash: "not-inference", stars: [3], musicalAnalysisVersion: "1.0.0", ...(musicalVariants ? { musicalVariants } : {}) };
const result = await pipeline.generate(ref, recipe);
const bundleBytes = await pipeline.fetchPackage(result.record);
const bundle = JSON.parse(new TextDecoder().decode(bundleBytes));
const manifest = bundle.audioManifest;
const analysis = manifest.musicalAnalysis;
assert.equal(analysis.timing.audioLeadInSeconds, manifest.edits.leadSeconds);
let alignedPoints = 0;
function check(value) {
  if (!value || typeof value !== "object") return;
  if (typeof value.sourceSeconds === "number") {
    assert.equal(value.chartSeconds, value.sourceSeconds + manifest.edits.leadSeconds);
    assert.equal(value.beat, null); alignedPoints++;
  }
  for (const child of Object.values(value)) check(child);
}
check(analysis);
assert.ok(alignedPoints > 0);
const raw = unzipSync(await blobs.get(result.record.rawChartsKey));
assert.ok(!raw[bundle.songFilename]);
assert.deepEqual(JSON.parse(new TextDecoder().decode(raw[MANIFEST_ENTRY])), manifest);
const cached = await pipeline.generate(ref, recipe);
assert.equal(cached.skipped, true);
assert.deepEqual(await pipeline.fetchPackage(cached.record), bundleBytes);
assert.deepEqual(events, ["actual-original-PCM-analysis", "existing-archive-replay-NOT-model-inference"]);
await writeFile(join(out, "converted.json"), bundleBytes);
await writeFile(join(out, "audio-manifest.json"), JSON.stringify(manifest, null, 2));
let variantSummary;
if (musicalVariants) {
  validateMusicalVariantAnnotations(bundle.musicalVariants);
  const reservations = collectMusicalVariantReservations(bundle, musicalVariants);
  variantSummary = { schema: bundle.musicalVariants.schema, plannerVersion: bundle.musicalVariants.plannerVersion,
    policy: musicalVariants.policy, lateJudgementMs: musicalVariants.lateJudgementMs,
    reservationCount: reservations.occupiedIntervalsMs.length, chartBindings: bundle.musicalVariants.chartBindings.length,
    plans: bundle.musicalVariants.plans.map((plan) => ({ variant: plan.variant, safeCuts: plan.transitions.length })),
    note: "Explicit replay TEST policy, not approved gameplay defaults; zero safe cuts is honest omission" };
  await writeFile(join(out, "musical-variants.json"), JSON.stringify(bundle.musicalVariants, null, 2));
  // Reuse the approved archive's already-rendered audio. Do not generate audio.
  // Plans, converted packages and final exports are freshly produced above.
  const { exportConvertedPackages } = await import("@aerobeat/web-content-authoring");
  const { createAeroContentRuntime, validateRuntimePackage } = await import("@aerobeat/web-content");
  const song = unzipSync(new Uint8Array(await readFile(zip)))[bundle.songFilename];
  assert.ok(song?.length, "matching retained archive must contain its rendered song");
  const before = structuredClone(bundle);
  const exported = await exportConvertedPackages({ bundle, song });
  assert.deepEqual(bundle, before);
  for (const entry of exported) {
    const length = new DataView(entry.bytes.buffer, entry.bytes.byteOffset, entry.bytes.byteLength).getUint32(8, true);
    const metadata = JSON.parse(new TextDecoder().decode(entry.bytes.slice(12, 12 + length)));
    assert.equal(metadata.version, 2);
    assert.equal(metadata.package.schemaId, "aerobeat.song-package.v6");
    const source = bundle.packages.find(p => p.packageId === metadata.package.packageId);
    assert.deepEqual(metadata.package.charts, source.package.charts);
    assert.deepEqual(metadata.musicalVariants.plans, bundle.musicalVariants.plans);
    if (bundle.musicalVariants.kneePlans) assert.deepEqual(metadata.musicalVariants.kneePlans, bundle.musicalVariants.kneePlans);
    const validated = await validateRuntimePackage(metadata.package, { declaredPackageHash: entry.packageHash });
    assert.equal(validated.packageHash.value, entry.packageHash.slice(7));
    const runtime = createAeroContentRuntime({ persistenceResolver: { exportPackage: async () => ({ bytes: entry.bytes }) } });
    try {
      await runtime.loadPersistenceHandle({ schema: "aerobeat/persistence_handle", version: 1, storage: "memory", namespace: "test.musical.replay", key: entry.difficulty,
        packageId: metadata.package.packageId, packageHash: validated.packageHash });
      assert.equal(runtime.getSnapshot().state, "ready");
      assert.deepEqual(JSON.parse(JSON.stringify(runtime.getMusicalVariants())), metadata.musicalVariants);
      assert.ok(Object.isFrozen(runtime.getMusicalVariants()));
      assert.deepEqual(runtime.readAsset(bundle.songFilename), song);
      await runtime.reload();
      assert.deepEqual(JSON.parse(JSON.stringify(runtime.getMusicalVariants())), metadata.musicalVariants);
    } finally { runtime.destroy(); }
    await writeFile(join(out, `${entry.difficulty}.aeropkg`), entry.bytes);
  }
  variantSummary.roundtrip = { exportedPackages: exported.length, strictConsumer: "pass", reload: "pass", audio: "existing matching archive bytes, no new audio", screenshot: "N/A backend" };
  variantSummary.kneeProfiles = bundle.musicalVariants.kneePlans?.map(p => ({ hands: p.hands, durations: p.durations, cues: p.cues.length }));
}
const summary = { ...(variantSummary ? { musicalVariants: variantSummary } : {}), evidence: `actual CPU analyzer and service export; existing archive replay, ${historical ? "matching retained source identity and historical manifest lead" : "controlled lead"}; NOT model inference or installed acceptance`,
  events, alignedPoints, timing: analysis.timing, sections: analysis.sections.length, drops: analysis.drops.length,
  firstDrop: analysis.drops[0] ?? null, record: result.record, cacheHit: cached.skipped,
  noSongInRaw: true, manifestPath: join(out, "audio-manifest.json") };
await writeFile(join(out, "summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
