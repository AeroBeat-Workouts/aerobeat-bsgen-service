// @ts-check
// Cache identity for generated charts.
//
// Two keys, deliberately separate:
//
//   BsIntermediateKey = (provider, mapId, generatorFingerprint, inputDigest)
//     The expensive part: a bsgen run over one provider archive.
//
//   ChartKey = (BsIntermediateKey, converterFingerprint)
//     The cheap part: AeroBeat conversion of one intermediate. A converter change
//     invalidates charts without re-running the generator.
//
// Two decisions worth keeping visible:
//
// 1. `inputDigest` is IN the intermediate key. A mapper can replace an archive under
//    the same map id, so identity by map id alone would serve charts generated from
//    bytes that no longer exist. Putting the digest in the key makes that a clean
//    miss instead of a silent stale serve.
//
// 2. Identity is per map, never per song audio. Two mappers covering the same song
//    are two different charts and must not collapse.

import { createHash } from "node:crypto";
import { normalizeMusicalVariants } from "./musical-variants.js";
import { selectedMusicalProfilePresetVersion } from "./selected-musical-profile.js";

// Service-owned CPU source filtering, independent of frozen authoring/model pins.
export const converterPostprocessVersion = "flow-chain-1.0.0";

/**
 * @typedef {"beatsaver" | "youtube" | "upload"} Provider
 * @typedef {{provider: Provider, mapId: string}} MapRef
 */

/** Recipe fields; musicalVariants binds selection to the existing generation queue identity. */
export const RECIPE_FIELDS = Object.freeze([
  "bsgenVersion",
  "weightsHash",
  "stars",
  "bpmOverride",
  "offsetMs",
  "njs",
  "nps",
  "format",
  "seed",
  "modes",
  "musicalAnalysisVersion",
  "musicalVariants",
]);

/**
 * @typedef {object} Recipe
 * @property {string} bsgenVersion      e.g. "1.5.3"
 * @property {string} weightsHash       sha256 of the model weights bundle
 * @property {number[]} stars           star ladder to generate
 * @property {number|null} bpmOverride
 * @property {number} offsetMs
 * @property {number|null} njs
 * @property {number|null} nps
 * @property {"v2"|"v3"} format
 * @property {number} seed
 * @property {string[]} modes           e.g. ["flow", "boxing"]
 * @property {"1.0.0"|null} [musicalAnalysisVersion] null/absent on historical unannotated recipes
 * @property {import("./musical-variants.js").MusicalVariants} [musicalVariants] Opt-in conversion annotations
 */

/**
 * Canonical identity for NEW work only. Non-hex legacy/test IDs and other
 * providers are intentionally unchanged; stored keys/artifacts are never rewritten.
 * @param {string} provider
 * @param {string} mapId
 */
export function canonicalMapId(provider, mapId) {
  return provider === "beatsaver" && typeof mapId === "string" && /^[0-9a-f]+$/i.test(mapId)
    ? mapId.toLowerCase() : mapId;
}

/** @template {{provider: string, mapId: string}} T @param {T} ref */
export function canonicalSongRef(ref) {
  return { ...ref, mapId: canonicalMapId(ref.provider, ref.mapId) };
}

/** Stable JSON: sorted keys, no whitespace, so hashing is deterministic. */
export function canonicalJson(value) {
  /** @param {unknown} v @returns {unknown} */
  const norm = (v) => {
    if (v === null || typeof v !== "object") return v;
    if (Array.isArray(v)) return v.map(norm);
    const obj = /** @type {Record<string, unknown>} */ (v);
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const k of Object.keys(obj).sort()) out[k] = norm(obj[k]);
    return out;
  };
  return JSON.stringify(norm(value));
}

/** @param {unknown} value */
export function hashValue(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

/**
 * Validate and normalize a recipe, filling defaults. Throws invalid_request on
 * anything the service cannot honestly act on.
 * @param {Partial<Recipe>} input
 * @returns {Recipe}
 */
export function normalizeRecipe(input) {
  const stars = input.stars ?? [2, 3, 4, 5, 6];
  if (!Array.isArray(stars) || stars.length === 0) {
    throw Object.assign(new Error("recipe.stars must be a non-empty array"), { code: "invalid_request" });
  }
  for (const s of stars) {
    if (typeof s !== "number" || !Number.isFinite(s) || s <= 0 || s > 12) {
      throw Object.assign(new Error(`recipe.stars contains an invalid value: ${s}`), { code: "invalid_request" });
    }
  }
  const format = input.format ?? "v3";
  if (format !== "v2" && format !== "v3") {
    throw Object.assign(new Error(`recipe.format must be "v2" or "v3", got ${format}`), { code: "invalid_request" });
  }
  const modes = input.modes ?? ["flow", "boxing"];
  if (!Array.isArray(modes) || modes.length === 0) {
    throw Object.assign(new Error("recipe.modes must be a non-empty array"), { code: "invalid_request" });
  }
  const seed = input.seed ?? 42;
  if (!Number.isInteger(seed)) {
    throw Object.assign(new Error("recipe.seed must be an integer"), { code: "invalid_request" });
  }
  if (input.bsgenVersion !== undefined && typeof input.bsgenVersion !== "string") {
    throw Object.assign(new Error("recipe.bsgenVersion must be a string"), { code: "invalid_request" });
  }

  // Source intake must not activate a new default generation recipe. Trusted
  // musical callers explicitly opt in; ordinary current-main keys stay exact.
  const musicalVariants = normalizeMusicalVariants(input.musicalVariants);
  const musicalAnalysisVersion = input.musicalAnalysisVersion === undefined
    ? (musicalVariants?.profile === "selected-v1" ? "1.0.0" : null)
    : input.musicalAnalysisVersion;
  if (musicalAnalysisVersion !== null && musicalAnalysisVersion !== "1.0.0") {
    throw Object.assign(new Error('recipe.musicalAnalysisVersion must be null or "1.0.0"'), { code: "invalid_request" });
  }

  if (musicalVariants && musicalAnalysisVersion !== "1.0.0") {
    throw Object.assign(new Error('recipe.musicalVariants requires musicalAnalysisVersion "1.0.0"'), { code: "invalid_request" });
  }

  return {
    // A recipe that does not pin a version is not a recipe: it would silently
    // change meaning whenever upstream releases. Callers must supply it.
    bsgenVersion: input.bsgenVersion
      ? String(input.bsgenVersion)
      : (() => {
          throw Object.assign(new Error("recipe.bsgenVersion is required"), { code: "invalid_request" });
        })(),
    weightsHash: input.weightsHash
      ? String(input.weightsHash)
      : (() => {
          throw Object.assign(new Error("recipe.weightsHash is required"), { code: "invalid_request" });
        })(),
    stars: [...stars].sort((a, b) => a - b),
    bpmOverride: input.bpmOverride ?? null,
    offsetMs: input.offsetMs ?? 0,
    njs: input.njs ?? null,
    nps: input.nps ?? null,
    format,
    seed,
    modes: [...modes].sort(),
    musicalAnalysisVersion,
    ...(musicalVariants ? { musicalVariants } : {}),
  };
}

/**
 * Fingerprint the generation half of the recipe.
 * @param {Recipe} recipe
 */
export function generatorFingerprint(recipe) {
  const musicalVariants = normalizeMusicalVariants(recipe.musicalVariants);
  return hashValue({
    bsgenVersion: recipe.bsgenVersion,
    weightsHash: recipe.weightsHash,
    stars: recipe.stars,
    bpmOverride: recipe.bpmOverride,
    offsetMs: recipe.offsetMs,
    njs: recipe.njs,
    nps: recipe.nps,
    format: recipe.format,
    seed: recipe.seed,
    // Historical recipes must hash exactly as before. New analysis needs a fresh
    // intermediate, not a conversion of cached raw charts lacking audio analysis.
    ...(recipe.musicalAnalysisVersion == null ? {} : { musicalAnalysisVersion: recipe.musicalAnalysisVersion }),
    // Queue deduplication uses this intermediate: distinct selections must not
    // join the first selection's job. Unselected historical hashes stay exact.
    ...(musicalVariants && musicalVariants.profile !== "selected-v1" ? { musicalVariants } : {}),
  });
}

/** New selected presets share expensive analyzed raw charts, not final outputs. */
export function recipeConverterFingerprint(converter, recipe) {
  const selection = recipe.musicalVariants;
  if (selection?.profile !== "selected-v1") return converterFingerprint(converter);
  return converterFingerprint({ ...converter, profileHash: hashValue({
    baseProfileHash: converter.profileHash, selectedMusicalProfilePresetVersion, selection,
  }) });
}

/**
 * Fingerprint the conversion half. Separate so a converter change does not need a
 * regeneration pass.
 *
 * `modes` retains the existing conversion identity. Selection belongs only to
 * generation identity; converter-only upgrades can reuse that selected raw recipe.
 * @param {{converterVersion: string, profileHash: string, modes?: string[]}} input
 */
export function converterFingerprint(input) {
  return hashValue({
    converterVersion: input.converterVersion,
    postprocessVersion: converterPostprocessVersion,
    profileHash: input.profileHash,
    modes: [...(input.modes ?? [])].sort(),
  });
}

/**
 * @param {Recipe} recipe
 * @param {MapRef} ref
 * @param {string} inputDigest sha256 of the provider archive
 */
export function bsIntermediateKey(recipe, ref, inputDigest) {
  return hashValue({
    kind: "bs-intermediate",
    provider: ref.provider,
    mapId: canonicalMapId(ref.provider, ref.mapId),
    generatorFingerprint: generatorFingerprint(recipe),
    inputDigest,
  });
}

/**
 * Historical case-sensitive identity, ONLY for probing active jobs during
 * migration. New generation must use bsIntermediateKey, never this helper.
 * No caller-facing recipe/API option selects this formula.
 * @param {Recipe} recipe
 * @param {MapRef} ref
 * @param {string} inputDigest
 */
export function legacyBsIntermediateKey(recipe, ref, inputDigest) {
  return hashValue({
    kind: "bs-intermediate",
    provider: ref.provider,
    mapId: ref.mapId,
    generatorFingerprint: generatorFingerprint(recipe),
    inputDigest,
  });
}

/**
 * @param {string} intermediateKey
 * @param {string} converterFp
 */
export function chartKey(intermediateKey, converterFp) {
  return hashValue({ kind: "chart", intermediateKey, converterFingerprint: converterFp });
}

/**
 * Human-readable identity for logs and debugging. Never used as a cache key, so
 * a format change here is safe; the hashed forms above are the contract.
 * @param {MapRef} ref
 */
export function describeMapRef(ref) {
  return `${ref.provider}:${ref.mapId}`;
}

/**
 * Refresh metadata used to decide whether a stored artifact is still valid against
 * the provider's current state. Never part of the key: a mismatch is reported as
 * `input_stale` rather than silently treated as a miss, because the athlete asked
 * for a specific map and deserves to know it changed.
 *
 * @param {{storedDigest: string, currentDigest: string}} state
 * @returns {{valid: boolean, code?: "input_stale"}}
 */
export function checkFreshness(state) {
  if (state.storedDigest !== state.currentDigest) return { valid: false, code: "input_stale" };
  return { valid: true };
}