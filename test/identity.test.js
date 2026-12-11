// @ts-check
// Cache identity tests.
//
// These protect the property that makes the whole cache honest: identity includes
// the provider archive digest, so a replaced upload cannot silently serve charts
// built from bytes that no longer exist.

import assert from "node:assert/strict";
import { normalizeMusicalVariants } from "../src/domain/musical-variants.js";
import { suite, test, expectCode } from "../scripts/run-tests.js";
import {
  normalizeRecipe,
  generatorFingerprint,
  converterFingerprint,
  converterPostprocessVersion,
  bsIntermediateKey,
  chartKey,
  checkFreshness,
  canonicalJson,
  hashValue,
  RECIPE_FIELDS,
} from "../src/domain/identity.js";

/** @type {import("../src/domain/identity.js").Recipe} */
const BASE_RECIPE = normalizeRecipe({
  bsgenVersion: "1.5.3",
  weightsHash: "a".repeat(64),
  musicalAnalysisVersion: "1.0.0",
  stars: [2, 3, 4, 5, 6],
  seed: 42,
});

const DIGEST = "b".repeat(64);
const REF = { provider: /** @type {const} */ ("beatsaver"), mapId: "5aa2" };

suite("recipe normalization");

test("canonical JSON is key-order independent", () => {
  assert.equal(canonicalJson({ a: 1, b: 2 }), canonicalJson({ b: 2, a: 1 }));
  assert.equal(canonicalJson({ a: [1, { z: 1, y: 2 }] }), canonicalJson({ a: [1, { y: 2, z: 1 }] }));
});

test("stars are sorted so ladder order does not change identity", () => {
  const forward = normalizeRecipe({ ...BASE_RECIPE, stars: [2, 3, 4] });
  const backward = normalizeRecipe({ ...BASE_RECIPE, stars: [4, 3, 2] });
  assert.deepEqual(forward.stars, [2, 3, 4]);
  assert.equal(generatorFingerprint(forward), generatorFingerprint(backward));
});

test("a recipe without a pinned version is rejected", async () => {
  // Not defaulted on purpose: an unpinned recipe would change meaning silently
  // whenever upstream released.
  await expectCode(
    () => normalizeRecipe({ weightsHash: "c".repeat(64) }),
    "invalid_request",
    "missing bsgenVersion",
  );
  await expectCode(
    () => normalizeRecipe({ bsgenVersion: "1.5.3" }),
    "invalid_request",
    "missing weightsHash",
  );
});

test("invalid star values and formats are rejected", async () => {
  for (const stars of [[], [0], [-1], [13], ["4"]]) {
    await expectCode(
      () => normalizeRecipe({ ...BASE_RECIPE, stars: stars }),
      "invalid_request",
      `stars=${JSON.stringify(stars)}`,
    );
  }
  await expectCode(
    () => normalizeRecipe({ ...BASE_RECIPE, format: "v9" }),
    "invalid_request",
    "bad format",
  );
});

test("omitted musical analysis stays historical while explicit analysis remains opt-in", () => {
  assert.ok(RECIPE_FIELDS.includes("musicalAnalysisVersion"));
  assert.equal(BASE_RECIPE.musicalAnalysisVersion, "1.0.0");
  assert.equal(normalizeRecipe({ ...BASE_RECIPE, musicalAnalysisVersion: undefined }).musicalAnalysisVersion, null);
  assert.equal(normalizeRecipe({ ...BASE_RECIPE, musicalAnalysisVersion: "1.0.0" }).musicalAnalysisVersion, "1.0.0");
  assert.equal(normalizeRecipe({ ...BASE_RECIPE, musicalAnalysisVersion: null }).musicalAnalysisVersion, null);
});

test("unsupported musical analysis versions and coercible values are rejected", async () => {
  for (const musicalAnalysisVersion of ["1.0.1", "2.0.0", "", " 1.0.0 ", "v1.0.0", 1, false, {}, []]) {
    await expectCode(
      () => normalizeRecipe({ ...BASE_RECIPE, musicalAnalysisVersion }),
      "invalid_request",
      `musicalAnalysisVersion=${JSON.stringify(musicalAnalysisVersion)}`,
    );
  }
});

suite("cache key composition");

test("new analysis cannot reuse a historical raw intermediate or its converted chart", () => {
  const historical = normalizeRecipe({ ...BASE_RECIPE, musicalAnalysisVersion: null });
  assert.notEqual(generatorFingerprint(BASE_RECIPE), generatorFingerprint(historical));
  const currentKey = bsIntermediateKey(BASE_RECIPE, REF, DIGEST);
  const historicalKey = bsIntermediateKey(historical, REF, DIGEST);
  assert.notEqual(currentKey, historicalKey);
  const converter = converterFingerprint({ converterVersion: "1.0.0", profileHash: "p" });
  assert.notEqual(chartKey(currentKey, converter), chartKey(historicalKey, converter));
});

test("null and absent analysis versions preserve the exact legacy hash object", () => {
  // Pin the old object independently: no version property, not even null.
  const legacyObject = {
    bsgenVersion: BASE_RECIPE.bsgenVersion,
    weightsHash: BASE_RECIPE.weightsHash,
    stars: BASE_RECIPE.stars,
    bpmOverride: BASE_RECIPE.bpmOverride,
    offsetMs: BASE_RECIPE.offsetMs,
    njs: BASE_RECIPE.njs,
    nps: BASE_RECIPE.nps,
    format: BASE_RECIPE.format,
    seed: BASE_RECIPE.seed,
  };
  const { musicalAnalysisVersion, ...unannotated } = BASE_RECIPE;
  for (const recipe of [unannotated, { ...BASE_RECIPE, musicalAnalysisVersion: undefined }, normalizeRecipe({ ...BASE_RECIPE, musicalAnalysisVersion: undefined }), normalizeRecipe({ ...BASE_RECIPE, musicalAnalysisVersion: null })]) {
    assert.equal(generatorFingerprint(recipe), hashValue(legacyObject));
    const legacyKey = hashValue({ kind: "bs-intermediate", ...REF, generatorFingerprint: hashValue(legacyObject), inputDigest: DIGEST });
    assert.equal(bsIntermediateKey(recipe, REF, DIGEST), legacyKey);
  }
  assert.equal(generatorFingerprint(BASE_RECIPE), hashValue({ ...legacyObject, musicalAnalysisVersion: "1.0.0" }));
});

test("the same inputs produce the same key", () => {
  const a = bsIntermediateKey(BASE_RECIPE, REF, DIGEST);
  const b = bsIntermediateKey(BASE_RECIPE, REF, DIGEST);
  assert.equal(a, b);
});

test("a changed archive digest is a different key", () => {
  // This is the mapper re-uploading. Identity must move, or we would serve charts
  // built from a file that does not exist any more.
  const a = bsIntermediateKey(BASE_RECIPE, REF, DIGEST);
  const b = bsIntermediateKey(BASE_RECIPE, REF, "c".repeat(64));
  assert.notEqual(a, b);
});

test("a changed weights hash is a different key", () => {
  // Upstream has already swapped weights under a stable HF repo id once.
  const a = bsIntermediateKey(BASE_RECIPE, REF, DIGEST);
  const changed = normalizeRecipe({ ...BASE_RECIPE, weightsHash: "d".repeat(64) });
  const b = bsIntermediateKey(changed, REF, DIGEST);
  assert.notEqual(a, b, "weights change must invalidate the generator fingerprint");
});

test("a changed seed is a different key", () => {
  const a = bsIntermediateKey(BASE_RECIPE, REF, DIGEST);
  const changed = normalizeRecipe({ ...BASE_RECIPE, seed: 43 });
  assert.notEqual(a, bsIntermediateKey(changed, REF, DIGEST));
});

test("two maps of the same song do not collapse", () => {
  // Per-map identity: the chart a mapper authored is the unit, not the audio.
  const a = bsIntermediateKey(BASE_RECIPE, { provider: "beatsaver", mapId: "5aa2" }, DIGEST);
  const b = bsIntermediateKey(BASE_RECIPE, { provider: "beatsaver", mapId: "25f" }, DIGEST);
  assert.notEqual(a, b);
});

test("the same map id on two providers does not collapse", () => {
  const a = bsIntermediateKey(BASE_RECIPE, { provider: "beatsaver", mapId: "abc" }, DIGEST);
  const b = bsIntermediateKey(BASE_RECIPE, { provider: "youtube", mapId: "abc" }, DIGEST);
  assert.notEqual(a, b);
});

test("converter and generator are separate keys", () => {
  // A converter change should invalidate charts without a regeneration pass.
  const intermediate = bsIntermediateKey(BASE_RECIPE, REF, DIGEST);
  const v1 = converterFingerprint({ converterVersion: "1.0.0", profileHash: "p1", modes: ["boxing"] });
  const v2 = converterFingerprint({ converterVersion: "1.1.0", profileHash: "p1", modes: ["boxing"] });
  assert.equal(bsIntermediateKey(BASE_RECIPE, REF, DIGEST), intermediate, "converter change leaves the intermediate key alone");
  assert.notEqual(chartKey(intermediate, v1), chartKey(intermediate, v2), "converter change moves the chart key");
});

test("service postprocessing invalidates old converted keys under unchanged authoring pins without changing generation", () => {
  const converter = { converterVersion: 'web-content-authoring@0.1.0+src.105a65b55f8c', profileHash: 'default', modes: [] };
  const old = hashValue(converter);
  const current = converterFingerprint(converter);
  assert.notEqual(current, old);
  assert.equal(current, hashValue({ ...converter, postprocessVersion: 'flow-chain-1.0.0' }));
  const intermediate = bsIntermediateKey(BASE_RECIPE, REF, DIGEST);
  assert.notEqual(chartKey(intermediate, current), chartKey(intermediate, old));
  assert.equal(bsIntermediateKey(BASE_RECIPE, REF, DIGEST), intermediate);
});

test("converter fingerprint ignores mode order", () => {
  const a = converterFingerprint({ converterVersion: "1.0.0", profileHash: "p", modes: ["flow", "boxing"] });
  const b = converterFingerprint({ converterVersion: "1.0.0", profileHash: "p", modes: ["boxing", "flow"] });
  assert.equal(a, b);
});

suite("opt-in musical variant identity");

const selection = () => ({
  version: "1.0.0", variants: ["full-circle", "mixed", "ninety"],
  policy: { cueLeadMs: 500, recoveryMs: 500, maximumShiftMs: 2000, minimumSpacingMs: 8000, beatStep: 0.25 },
  lateJudgementMs: 1000,
  activityIntervalsMs: [{ startMs: 10, endMs: 20 }, { startMs: 0, endMs: 1 }, { startMs: 10, endMs: 10 }],
});
const conversion = (musicalVariants) => converterFingerprint({ converterVersion: "1.0.0", profileHash: "p", modes: ["flow"], musicalVariants });
const generation = (musicalVariants) => generatorFingerprint({ ...BASE_RECIPE, musicalVariants });

test("selection normalizes order without mutating or retaining input objects", () => {
  const input = selection();
  const before = structuredClone(input);
  const normalized = normalizeMusicalVariants(input);
  assert.deepEqual(normalized.variants, ["mixed", "ninety", "full-circle"]);
  assert.deepEqual(normalized.activityIntervalsMs, [{ startMs: 0, endMs: 1 }, { startMs: 10, endMs: 10 }, { startMs: 10, endMs: 20 }]);
  assert.deepEqual(input, before);
  assert.notEqual(normalized.policy, input.policy);
  assert.notEqual(normalized.activityIntervalsMs[0], input.activityIntervalsMs[1]);
  assert.deepEqual(normalizeRecipe({ ...BASE_RECIPE, musicalVariants: input }).musicalVariants, normalized);
  assert.equal(generation(input), generation({ ...input, variants: [...input.variants].reverse(), activityIntervalsMs: [...input.activityIntervalsMs].reverse() }));
});

test("absent and null selection preserve recipe output and the current postprocessing conversion hash", () => {
  const oldRecipe = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [2, 3, 4, 5, 6], bpmOverride: null, offsetMs: 0, njs: null, nps: null, format: "v3", seed: 42, modes: ["boxing", "flow"], musicalAnalysisVersion: "1.0.0" };
  for (const musicalVariants of [undefined, null]) {
    assert.equal(normalizeMusicalVariants(musicalVariants), undefined);
    const recipe = normalizeRecipe({ ...BASE_RECIPE, musicalVariants });
    assert.deepEqual(recipe, oldRecipe);
    assert.equal(Object.hasOwn(recipe, "musicalVariants"), false);
    assert.equal(generatorFingerprint(recipe), generatorFingerprint(BASE_RECIPE));
    assert.equal(conversion(musicalVariants), hashValue({ converterVersion: "1.0.0", postprocessVersion: converterPostprocessVersion, profileHash: "p", modes: ["flow"] }));
  }
});

test("selection changes generation identity while converter identity stays unchanged", () => {
  assert.ok(RECIPE_FIELDS.includes("musicalVariants"));
  const selected = normalizeRecipe({ ...BASE_RECIPE, musicalVariants: selection() });
  assert.notEqual(generatorFingerprint(selected), generatorFingerprint(BASE_RECIPE));
  assert.notEqual(bsIntermediateKey(selected, REF, DIGEST), bsIntermediateKey(BASE_RECIPE, REF, DIGEST));
  assert.equal(conversion(selected.musicalVariants), conversion(undefined));
  const v1 = conversion(selected.musicalVariants);
  const v2 = converterFingerprint({ converterVersion: "2.0.0", profileHash: "p", modes: ["flow"] });
  const intermediate = bsIntermediateKey(selected, REF, DIGEST);
  assert.notEqual(chartKey(intermediate, v1), chartKey(intermediate, v2));
  assert.equal(bsIntermediateKey(selected, REF, DIGEST), intermediate, "converter-only changes reuse selected raw identity");
  assert.throws(() => normalizeRecipe({ ...BASE_RECIPE, musicalAnalysisVersion: null, musicalVariants: selection() }), { code: "invalid_request" });
});

test("each policy, variant, late judgement and activity change changes generation identity", () => {
  const base = selection();
  const fingerprint = generation(base);
  const changes = Object.keys(base.policy).map((key) => ({ ...base, policy: { ...base.policy, [key]: base.policy[key] + 1 } }));
  for (const variant of ["mixed", "ninety", "full-circle"]) changes.push({ ...base, variants: [variant] });
  changes.push({ ...base, lateJudgementMs: base.lateJudgementMs + 1 });
  changes.push({ ...base, activityIntervalsMs: [] });
  changes.push({ ...base, activityIntervalsMs: [{ startMs: 11, endMs: 20 }, ...base.activityIntervalsMs.slice(1)] });
  changes.push({ ...base, activityIntervalsMs: [{ startMs: 10, endMs: 21 }, ...base.activityIntervalsMs.slice(1)] });
  const fingerprints = changes.map(generation);
  assert.ok(changes.every((value) => conversion(value) === conversion(undefined)));
  assert.ok(fingerprints.every((value) => value !== fingerprint));
  assert.equal(new Set(fingerprints).size, changes.length);
});

test("selection rejects missing and unknown fields at every object level", () => {
  const base = selection();
  const malformed = [false, 1, "1.0.0", [], {}, { ...base, extra: true }, { ...base, policy: { ...base.policy, extra: 0 } }, { ...base, activityIntervalsMs: [{ startMs: 0, endMs: 1, extra: 0 }] }];
  for (const key of Object.keys(base)) { const copy = structuredClone(base); delete copy[key]; malformed.push(copy); }
  for (const key of Object.keys(base.policy)) { const copy = structuredClone(base); delete copy.policy[key]; malformed.push(copy); }
  for (const key of ["startMs", "endMs"]) { const copy = structuredClone(base); delete copy.activityIntervalsMs[0][key]; malformed.push(copy); }
  for (const input of malformed) assert.throws(() => normalizeMusicalVariants(input), { code: "invalid_request" });
});

test("selection rejects unsupported versions, bad variants, invalid numbers and intervals", () => {
  const base = selection();
  const malformed = [];
  for (const version of [null, undefined, 1, "", "1.0.1", "2.0.0", " 1.0.0"]) malformed.push({ ...base, version });
  for (const variants of [null, "mixed", [], ["unknown"], ["mixed", "mixed"], ["mixed", "ninety", "full-circle", "mixed"], new Array(1)]) malformed.push({ ...base, variants });
  const badNumbers = [-1, NaN, Infinity, -Infinity, "0", null, undefined, false, 86400001];
  for (const value of badNumbers) {
    for (const key of Object.keys(base.policy)) malformed.push({ ...base, policy: { ...base.policy, [key]: value } });
    malformed.push({ ...base, lateJudgementMs: value });
    malformed.push({ ...base, activityIntervalsMs: [{ startMs: value, endMs: 86400000 }] });
    malformed.push({ ...base, activityIntervalsMs: [{ startMs: 0, endMs: value }] });
  }
  malformed.push({ ...base, policy: { ...base.policy, beatStep: 0 } });
  for (const activityIntervalsMs of [null, {}, [null], [[]], new Array(1), [{ startMs: 2, endMs: 1 }], Array(65537).fill({ startMs: 0, endMs: 0 })]) malformed.push({ ...base, activityIntervalsMs });
  for (const input of malformed) {
    assert.throws(() => normalizeMusicalVariants(input), { code: "invalid_request" });
    assert.throws(() => normalizeRecipe({ ...BASE_RECIPE, musicalVariants: input }), { code: "invalid_request" });
    assert.throws(() => generation(input), { code: "invalid_request" });
  }
  const boundary = { ...base, policy: { cueLeadMs: 0, recoveryMs: 0, maximumShiftMs: 86400000, minimumSpacingMs: 0, beatStep: 86400000 }, lateJudgementMs: 86400000, activityIntervalsMs: Array(65536).fill({ startMs: 86400000, endMs: 86400000 }) };
  assert.equal(normalizeMusicalVariants(boundary).activityIntervalsMs.length, 65536);
});

suite("freshness");

test("a matching digest is valid", () => {
  assert.deepEqual(checkFreshness({ storedDigest: "x", currentDigest: "x" }), { valid: true });
});

test("a changed digest reports input_stale rather than a silent miss", () => {
  // Treating this as a miss would quietly regenerate; the athlete asked for a
  // specific map and deserves to know the upload changed underneath them.
  const result = checkFreshness({ storedDigest: "x", currentDigest: "y" });
  assert.equal(result.valid, false);
  assert.equal(result.code, "input_stale");
});