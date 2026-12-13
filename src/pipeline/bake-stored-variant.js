import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { bsIntermediateKey, chartKey as finalKey, hashValue } from '../domain/identity.js';
import { storedRecipe } from '../domain/ready-chart.js';
import { normalizeSelectedMusicalProfile } from '../domain/selected-musical-profile.js';
import { annotateMusicalVariants } from './musical-variants.js';
import { selectedMetadata, tagVariant, variantHeuristicVersion } from './variant-metadata.js';

export { variantHeuristicVersion };
export const variantSelections = ['flow', 'boxing', 'mixed'].flatMap(mode =>
  ['off', '90', '360'].flatMap(lane => [false, true].map(knees => ({ profile: 'selected-v1', mode, lane, knees }))));

// Match deployed dc0ef66, not the paired branch's optional raw Flow guard.
// This is a lookup namespace, independent of the heuristic that fills it.
function deployedFingerprint(converter, selection) {
  return hashValue({ converterVersion: converter.converterVersion, modes: [...(converter.modes ?? [])].sort(),
    profileHash: hashValue({ baseProfileHash: converter.profileHash, selectedMusicalProfilePresetVersion: '1.2.3', selection }) });
}
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

/** CPU only. Read one exact BeatSaver base; no raw conversion, submit or generation fallback. */
export async function bakeStoredVariant({ catalog, blobs, converter, chartKey, packageSha256, selection: input }) {
  const selection = normalizeSelectedMusicalProfile(input);
  const base = await catalog.getChart(chartKey);
  const source = base && storedRecipe(base);
  if (!source || base.provider !== 'beatsaver' || base.chartKey !== chartKey || base.packageSha256 !== packageSha256 ||
      source.musicalVariants || base.selectedMusicalProfile || source.musicalAnalysisVersion !== '1.0.0') {
    throw new Error('Expected the pinned analyzed BeatSaver base');
  }
  const bytes = await blobs.get(base.packageBlobKey);
  if (!bytes || sha256(bytes) !== packageSha256) throw new Error('Stored base digest mismatch');
  const bundle = JSON.parse(gunzipSync(bytes));
  if (bundle.musicalVariants || !bundle.packages?.length || bundle.rawChartsKey !== base.rawChartsKey) throw new Error('Expected unmodified base charts');
  const recipe = { ...source, musicalVariants: selection };
  const intermediateKey = bsIntermediateKey(recipe, base, base.inputDigest);
  const converterFingerprint = deployedFingerprint(converter, selection);
  const key = finalKey(intermediateKey, converterFingerprint);
  await annotateMusicalVariants(bundle, selection);
  tagVariant(bundle, recipe);
  const output = gzipSync(JSON.stringify(bundle), { level: 9 });
  // Publish by swapping the catalog pointer after upload. Old readers retain
  // their original bytes and SHA even if the upload or catalog write fails.
  const packageBlobKey = `converted/${key}/${sha256(output)}.json.gz`;
  const stored = await blobs.put(packageBlobKey, output);
  if (stored.sha256 !== sha256(output)) throw new Error('Variant upload digest mismatch');
  const record = { ...base, recipe, intermediateKey, chartKey: key, converterFingerprint,
    baseChartKey: chartKey, basePackageSha256: packageSha256,
    packageBlobKey, manifestBlobKey: packageBlobKey, packageSha256: stored.sha256,
    createdAt: new Date().toISOString(), ...selectedMetadata(bundle, recipe) };
  await catalog.putChart(record);
  return record;
}
