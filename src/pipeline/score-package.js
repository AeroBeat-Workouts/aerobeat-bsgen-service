import { gunzipSync } from 'node:zlib';
import { validateAuthoredPackage } from '@aerobeat/web-content-authoring';
import { annotateMusicalVariants } from './musical-variants.js';
import { songScoreMetadata } from './song-score.js';

const forward = { mode: 'flow', lane: 'off', knees: false };

// Keep the original charts for the denominator: turns and knees can remove notes.
// Scores live on the transport wrapper, never in the hashed authored package.
export async function annotateScorePackage(bundle, input) {
  // Bind the delivered upload, not bsgen's audio or the reconversion placeholder.
  // Musical variants must see the final hash when constructing chart bindings.
  if (bundle.audioManifest?.source?.provider === 'upload') {
    const digest = bundle.audioManifest.verify?.sha256;
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new TypeError('Missing upload audio digest');
    for (const entry of bundle.packages) {
      entry.package.song.audio = { filePath: bundle.songFilename, contentHash: `sha256:${digest}` };
      const checked = await validateAuthoredPackage(entry.package);
      if (!checked.valid) throw new TypeError('Invalid upload audio binding');
      entry.packageHash = checked.packageHash;
    }
  }
  const base = input ? { packages: structuredClone(bundle.packages) } : bundle;
  await annotateMusicalVariants(bundle, input);
  attachScores(bundle, packageScores(base, bundle, input));
}

// A base package can be played as either Flow or Boxing without a new request.
export function packageScores(base, bundle, input) {
  const selected = input?.profile === 'selected-v1';
  const scores = songScoreMetadata(base, bundle, selected ? input : forward);
  if (!selected) {
    const boxing = songScoreMetadata(base, bundle, { ...forward, mode: 'boxing' });
    for (const level of Object.keys(scores)) scores[level].boxing = boxing[level];
  }
  return scores;
}

// Flow and Boxing can share identical chart bytes but score different targets.
export function scoreKey(sha, selection, baseSha) {
  if (!selection) return `song-scores/v1/${sha}.json.gz`;
  if (selection.profile !== 'selected-v1' || (baseSha != null && !/^[a-f0-9]{64}$/.test(baseSha))) return null;
  const { mode, lane, knees } = selection;
  // Legacy files are written only after offline raw chart and timing matching.
  return `song-scores/v1/${sha}/${baseSha ?? 'legacy'}-${mode}-${lane}-${knees}.json.gz`;
}

// Older chart bundles stay immutable. A missing backfill must not stop playback.
export async function cachedScores(blobs, sha, selection, baseSha) {
  const key = scoreKey(sha, selection, baseSha);
  if (!key) return null;
  try {
    const bytes = await blobs.get(key);
    return bytes ? JSON.parse(gunzipSync(bytes)) : null;
  } catch {
    return null;
  }
}

export function attachScores(bundle, scores) {
  for (const entry of bundle.packages) entry.scoreMetadata = scores[entry.difficulty];
}
