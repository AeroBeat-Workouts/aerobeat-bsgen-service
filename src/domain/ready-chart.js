// Ready serving is not new-generation identity. Return the stored producer unchanged.
import { canonicalJson, canonicalMapId, generatorFingerprint, normalizeRecipe, recipeConverterFingerprint } from "./identity.js";

/** An explicit producer/tier pin retains exact generation semantics. */
export function isProducerPinned(input) {
  return input.version !== undefined || input.bsgenVersion !== undefined || input.weightsHash !== undefined;
}

/** Recover a historical recipe only when its existing fingerprint proves the defaults. */
export function storedRecipe(record) {
  if (!record.recipe) return null;
  try {
    const recipe = normalizeRecipe(record.recipe);
    if (record.bsgenVersion !== recipe.bsgenVersion || record.generatorFingerprint !== generatorFingerprint(recipe)) return null;
    if (canonicalJson(record.stars) !== canonicalJson(recipe.stars) || canonicalJson([...(record.modes ?? [])].sort()) !== canonicalJson(recipe.modes)) return null;
    return recipe;
  } catch { return null; }
}

/** Same source and chart semantics; a default BeatSaver request may reuse an older producer. */
export function compatibleGeneration(record, { ref, meta, recipe, pinned, analysisOmitted = true }) {
  if (ref.provider !== "beatsaver" || record.provider !== ref.provider || canonicalMapId(ref.provider, record.mapId) !== canonicalMapId(ref.provider, ref.mapId)) return null;
  if (record.inputDigest !== meta.archiveDigest) return null;
  const source = storedRecipe(record);
  if (!source) return null;
  // Older non-selected profiles participate in generator identity; do not treat
  // them as the shared selected-v1 raw family.
  if (source.musicalVariants && source.musicalVariants.profile !== "selected-v1" &&
      canonicalJson(source.musicalVariants) !== canonicalJson(recipe.musicalVariants ?? null)) return null;
  if (pinned && generatorFingerprint(source) !== generatorFingerprint(recipe)) return null;
  for (const field of ["stars", "seed", "format", "bpmOverride", "offsetMs", "njs", "nps", "modes"]) {
    if (canonicalJson(source[field]) !== canonicalJson(recipe[field])) return null;
  }
  // Extra analysis is harmless metadata ONLY for an ordinary unselected request.
  if (source.musicalAnalysisVersion !== recipe.musicalAnalysisVersion &&
      !(analysisOmitted && recipe.musicalAnalysisVersion == null && !recipe.musicalVariants && source.musicalAnalysisVersion === "1.0.0" && !pinned)) return null;
  return source;
}

export function compatibleCandidates(records, request, converter, { raw = false } = {}) {
  const candidates = [];
  const seen = new Set();
  for (const record of records) {
    if (seen.has(record.chartKey)) continue;
    seen.add(record.chartKey);
    const source = compatibleGeneration(record, request);
    if (!source) continue;
    if (raw) {
      if (!record.rawChartsKey) continue;
    } else {
      if (canonicalJson(source.musicalVariants ?? null) !== canonicalJson(request.recipe.musicalVariants ?? null)) continue;
      // Exact current conversion/selection contract, not a version-label allowlist.
      if (record.converterFingerprint !== recipeConverterFingerprint(converter, request.recipe)) continue;
    }
    candidates.push({ record, recipe: source });
  }
  const rank = source => Number(source.bsgenVersion !== request.recipe.bsgenVersion || source.weightsHash !== request.recipe.weightsHash);
  return candidates.sort((a, b) => rank(a.recipe) - rank(b.recipe) ||
    Number(a.recipe.musicalAnalysisVersion !== request.recipe.musicalAnalysisVersion) - Number(b.recipe.musicalAnalysisVersion !== request.recipe.musicalAnalysisVersion) ||
    String(b.record.createdAt ?? "").localeCompare(String(a.record.createdAt ?? "")) || a.record.chartKey.localeCompare(b.record.chartKey));
}

/** CPU derivation keeps the real raw producer and analysis, never the new default label. */
export function recipeForStoredGeneration(requested, source) {
  return normalizeRecipe({ ...requested, bsgenVersion: source.bsgenVersion, weightsHash: source.weightsHash,
    musicalAnalysisVersion: source.musicalAnalysisVersion });
}
