// @ts-check
// Cache identity tests.
//
// These protect the property that makes the whole cache honest: identity includes
// the provider archive digest, so a replaced upload cannot silently serve charts
// built from bytes that no longer exist.

import assert from "node:assert/strict";
import { suite, test, expectCode } from "../scripts/run-tests.js";
import {
  normalizeRecipe,
  generatorFingerprint,
  converterFingerprint,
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

test("musical analysis defaults to the supported version while explicit null stays historical", () => {
  assert.ok(RECIPE_FIELDS.includes("musicalAnalysisVersion"));
  assert.equal(BASE_RECIPE.musicalAnalysisVersion, "1.0.0");
  assert.equal(normalizeRecipe({ ...BASE_RECIPE, musicalAnalysisVersion: undefined }).musicalAnalysisVersion, "1.0.0");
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
  for (const recipe of [unannotated, { ...BASE_RECIPE, musicalAnalysisVersion: undefined }, normalizeRecipe({ ...BASE_RECIPE, musicalAnalysisVersion: null })]) {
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

test("converter fingerprint ignores mode order", () => {
  const a = converterFingerprint({ converterVersion: "1.0.0", profileHash: "p", modes: ["flow", "boxing"] });
  const b = converterFingerprint({ converterVersion: "1.0.0", profileHash: "p", modes: ["boxing", "flow"] });
  assert.equal(a, b);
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