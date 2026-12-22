import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalizeRecipe, generatorFingerprint, recipeConverterFingerprint } from "../src/domain/identity.js";
import { compatibleCandidates, compatibleGeneration, recipeForStoredGeneration, storedRecipe } from "../src/domain/ready-chart.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
const { suite, test } = process.argv[1]?.endsWith("/spark-cache-queue.test.js")
  ? { suite() {}, test: (await import("node:test")).test } : await import("../scripts/run-tests.js");
const converter = { converterVersion: "fixture", profileHash: "rules" };
const old = normalizeRecipe({ bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), musicalAnalysisVersion: "1.0.0" });
const wanted = normalizeRecipe({ bsgenVersion: "1.5.4", weightsHash: "c".repeat(64) });
const ref = { provider: "beatsaver", mapId: "a014" }, digest = "b".repeat(64);
const request = { ref, meta: { archiveDigest: digest }, recipe: wanted, pinned: false };
function record(recipe = old, extra = {}) {
  return { chartKey: "legacy-key", intermediateKey: "legacy-generation", ...ref, mapId: "A014", inputDigest: digest,
    generatorFingerprint: generatorFingerprint(recipe), converterFingerprint: recipeConverterFingerprint(converter, recipe),
    recipe: { ...recipe }, bsgenVersion: recipe.bsgenVersion, stars: recipe.stars, modes: recipe.modes,
    rawChartsKey: "raw.zip", packageBlobKey: "native.gz", packageSha256: "native-hash", createdAt: "2026-12-10T00:00:00Z", ...extra };
}
async function stores(fn) {
  const root = await mkdtemp(join(tmpdir(), "spark-stores-"));
  try { await fn(root); } finally { await rm(root, { recursive: true, force: true }); }
}
import { queueFamilyBackfill } from '../src/pipeline/family-backfill.js';
suite("Spark ready and queue semantics");

test('player completion stays visible while its pinned family waits behind players', () => stores(async root => {
  const q = createLocalQueueStore({root});
  const base = record(old, {...ref, mapId:'10002', chartKey:'1'.repeat(64), packageSha256:'2'.repeat(64), sourceVersionHash:'3'.repeat(40)});
  const player = await q.enqueue({intermediateKey:base.intermediateKey, provider:base.provider, mapId:base.mapId,
    inputDigest:digest, priority:1, payload:{purpose:'cold', chartKey:base.chartKey}});
  const lease = await q.claim({minPriority:1});
  await q.complete(player.id,lease.leaseId);
  const family = await queueFamilyBackfill(q,base);
  assert.notEqual(family.id,player.id);
  assert.equal(await q.claim(),null,'generic generation workers must ignore CPU jobs');
  assert.equal((await q.get(player.id)).state,'done');
  assert.equal(await q.claim({minPriority:1}),null);
  assert.equal(await q.claim({purpose:'backfill'}),null);
  const job = await q.claim({provider:'beatsaver',purpose:'family',minPriority:0,maxPriority:0});
  assert.equal(job.id,family.id);
  assert.equal(job.payload.pin.packageSha256,base.packageSha256);
  assert.equal(job.payload.pin.sourceVersionHash,base.sourceVersionHash);
  assert.equal((await queueFamilyBackfill(q,base)).leaseId,job.leaseId);
  await q.fail(job.id,job.leaseId,'held');
  assert.equal((await queueFamilyBackfill(q,base)).state,'failed');
  assert.equal((await q.get(player.id)).state,'done');
  for (const other of [{provider:'upload'}, {provider:'youtube'}, {recipe:wanted}, {recipe:{...old,musicalVariants:{profile:'selected-v1'}}}]) {
    assert.equal(await queueFamilyBackfill(q,{...base,...other}),null);
  }
  await assert.rejects(queueFamilyBackfill(q,{...base,sourceVersionHash:null}),/pin/);
  assert.equal((await q.list()).length,2);
}));

test("default ordinary accepts enriched analysis and old producer without relabeling accepted keys", () => {
  const source = record(), hits = compatibleCandidates([source], request, converter);
  assert.equal(hits.length, 1); assert.equal(hits[0].record, source); assert.equal(source.mapId, "A014"); assert.equal(source.bsgenVersion, "1.5.3");
});
test("strict pin, digest, map, semantic overrides and private providers reject incompatible generations", () => {
  assert.equal(compatibleGeneration(record(), { ...request, pinned: true }), null);
  for (const override of [{ seed: 8 }, { offsetMs: 2 }, { bpmOverride: 123 }, { njs: 12 }, { nps: 4 }, { stars: [3] }, { modes: ["flow"] }]) {
    assert.equal(compatibleGeneration(record(), { ...request, recipe: normalizeRecipe({ ...wanted, ...override }) }), null);
  }
  for (const extra of [{ inputDigest: "d".repeat(64) }, { mapId: "a015" }, { provider: "upload" }, { provider: "youtube" }]) assert.equal(compatibleGeneration(record(old, extra), request), null);
});
test("unknown historical recipe is not guessed; omitted legacy null defaults require matching fingerprint", () => {
  assert.equal(storedRecipe(record(old, { recipe: null })), null);
  const legacy = record(); delete legacy.recipe.njs; delete legacy.recipe.nps;
  assert.ok(storedRecipe(legacy)); legacy.recipe.seed = 7; assert.equal(storedRecipe(legacy), null);
});
test("ready selection and current converter contract are strict, while analyzed raw can derive another family", () => {
  const a = { profile: "selected-v1", mode: "flow", lane: "90", knees: true };
  const b = { profile: "selected-v1", mode: "boxing", lane: "360", knees: false };
  // A normalized ordinary recipe contains explicit null analysis; selected needs1.0.0.
  const selected = normalizeRecipe({ ...wanted, musicalAnalysisVersion: "1.0.0", musicalVariants: b }), req = { ...request, recipe: selected };
  const source = record(normalizeRecipe({ ...old, musicalVariants: a }));
  assert.equal(compatibleCandidates([source], req, converter).length, 0);
  assert.equal(compatibleCandidates([source], req, converter, { raw: true }).length, 1);
  const incompatible = record(old, { converterFingerprint: "unsupported-converter" });
  assert.equal(compatibleCandidates([incompatible], request, converter).length, 0);
  assert.equal(compatibleCandidates([incompatible], request, converter, { raw: true }).length, 1);
  const derived = recipeForStoredGeneration(selected, old);
  assert.equal(derived.bsgenVersion, old.bsgenVersion); assert.equal(derived.weightsHash, old.weightsHash); assert.equal(generatorFingerprint(derived), generatorFingerprint(old));
  const unannotated = normalizeRecipe({ ...old, musicalAnalysisVersion: null });
  assert.equal(compatibleCandidates([record(unannotated)], req, converter, { raw: true }).length, 0);
});
test("candidate ordering is deterministic, favors current producer, then newest creation and stable key tie", () => {
  const a = record(old, { chartKey: "a" }), b = record(old, { chartKey: "b" });
  assert.deepEqual(compatibleCandidates([b, a], request, converter).map(c => c.record.chartKey), ["a", "b"]);
  const current = record(normalizeRecipe({ ...wanted, musicalAnalysisVersion: "1.0.0" }), { chartKey: "current" });
  assert.equal(compatibleCandidates([a, current], request, converter)[0].record.chartKey, "current");
});
test("local catalog aliases preserve historical values; concurrent factories keep all native rows", () => stores(async root => {
  const a = createLocalCatalogStore({ root }), b = createLocalCatalogStore({ root });
  await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b).putChart(record(old, { chartKey: String(i) }))));
  const rows = await a.listByMap("beatsaver", "a014"); assert.equal(rows.length, 20); assert.ok(rows.every(r => r.mapId === "A014"));
  assert.equal((await b.listByMap("beatsaver", "A014")).length, 20);
}));
test("source association is conditional metadata-only and retains a concurrent native/audio write", () => stores(async root => {
  const a = createLocalCatalogStore({ root }), b = createLocalCatalogStore({ root });
  await a.putChart(record());
  const association = { inputDigest: digest, sourceVersionHash: "e".repeat(40), sourceDownloadUrl: "https://cdn.test/chart.zip", sourceVersionVerifiedAt: "2026-12-10T21:00:00Z" };
  assert.equal(await a.associateSourceVersion("missing", association), null);
  assert.equal(await a.associateSourceVersion("legacy-key", { ...association, inputDigest: "wrong" }), null);
  await Promise.all([a.putChart(record(old, { packageSha256: "new-native", audioBlobKey: "existing-audio" })), b.associateSourceVersion("legacy-key", association)]);
  const result = await a.getChart("legacy-key"); assert.equal(result.packageSha256, "new-native"); assert.equal(result.audioBlobKey, "existing-audio"); assert.equal(result.sourceVersionHash, association.sourceVersionHash);
}));
test("queued work promotes atomically across local factories; leased work joins without priority or fence theft", () => stores(async root => {
  const a = createLocalQueueStore({ root }), b = createLocalQueueStore({ root });
  const spec = { intermediateKey: "one", ...ref, inputDigest: digest, priority: 0, payload: { purpose: "backfill", recipe: old } };
  const [first, promoted] = await Promise.all([a.enqueue(spec), b.enqueue({ ...spec, priority: 2 })]);
  assert.equal(first.id, promoted.id); assert.equal((await a.list()).length, 1); assert.equal(promoted.priority, 2);
  assert.equal(await a.claim({ provider: "beatsaver", purpose: "backfill", minPriority: 0, maxPriority: 0 }), null);
  const lease = await b.claim({ minPriority: 1, leaseMs: 60000 }); assert.equal(lease.id, first.id);
  const joined = await a.enqueue({ ...spec, priority: 3 });
  assert.equal(joined.id, lease.id); assert.equal(joined.leaseId, lease.leaseId);
  assert.equal(joined.leaseExpiresAt, lease.leaseExpiresAt); assert.deepEqual(joined.payload, lease.payload);
  assert.equal(joined.priority, 3); assert.equal(await b.claim({ minPriority: 1 }), null);
}));
test("Spark claims only BeatSaver unattended priority zero, excluding private/normal and promoted work", () => stores(async root => {
  const q = createLocalQueueStore({ root });
  for (const [id, provider, purpose, priority] of [["upload", "upload", "backfill", 0], ["normal", "beatsaver", "cold", 0], ["paid", "beatsaver", "backfill", 2], ["spark", "beatsaver", "backfill", 0]]) {
    await q.enqueue({ intermediateKey: id, provider, mapId: "a014", inputDigest: digest, priority, payload: { purpose } });
  }
  const options = { provider: "beatsaver", purpose: "backfill", minPriority: 0, maxPriority: 0, leaseMs: 60000 };
  const leased = await q.claim(options); assert.equal(leased.intermediateKey, "spark"); assert.equal(await q.claim(options), null);
}));
