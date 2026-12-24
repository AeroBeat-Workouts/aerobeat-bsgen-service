import { bsIntermediateKey, chartKey, converterFingerprint, normalizeRecipe, recipeConverterFingerprint } from './identity.js';

// Use the serving build's converter and selected preset, never a count of rows:
// several generations of the same selection can coexist in the catalog.
export function radioFamilies({ catalog, snapshot, removed, recipe, converter }) {
  const base = normalizeRecipe({ ...recipe, musicalAnalysisVersion: '1.0.0', musicalVariants: undefined });
  const baseFp = converterFingerprint(converter);
  const fingerprints = [];
  for (const mode of ['flow', 'boxing', 'mixed']) {
    for (const lane of ['off', '90', '360']) {
      for (const knees of [false, true]) {
        const musicalVariants = { profile: 'selected-v1', mode, lane, knees };
        fingerprints.push(recipeConverterFingerprint(converter, { ...base, musicalVariants }));
      }
    }
  }
  const records = new Map();
  for (const row of catalog) {
    if (row.provider !== 'beatsaver' || !row.packageBlobKey || !row.difficulties?.length) continue;
    const id = `beatsaver:${row.mapId}`;
    if (!removed.has(id) && snapshot.songs[id] && snapshot.songs[id].sourceVersionHash === row.sourceVersionHash) {
      records.set(row.chartKey, row);
    }
  }
  const families = new Map();
  for (const row of records.values()) {
    if (row.recipe?.musicalVariants || !row.inputDigest) continue;
    const intermediate = bsIntermediateKey(base, row, row.inputDigest);
    if (row.chartKey !== chartKey(intermediate, baseFp)) continue;
    if (fingerprints.every(fp => records.has(chartKey(intermediate, fp)))) {
      families.set(`beatsaver:${row.mapId}`, row);
    }
  }
  return families;
}

// Selected variants annotate the base packages without changing their audio timeline.
export function radioDuration(bundle) {
  const entries = bundle?.packages;
  if (!Array.isArray(entries) || !entries.length) return null;
  // Keep the package consistency check, but the last chart beat is not the audio end.
  const chart = entries[0]?.package?.song?.durationSec;
  if (!Number.isFinite(chart) || chart <= 0 || !entries.every(entry => entry?.package?.song?.durationSec === chart)) return null;
  const source = bundle.audioManifest?.sourceDurationSeconds;
  const lead = bundle.audioManifest?.edits?.leadSeconds;
  if (!Number.isFinite(source) || source <= 0 || !Number.isFinite(lead) || lead < 0) return null;
  const end = source + lead;
  return Number.isFinite(end) ? end : null;
}
