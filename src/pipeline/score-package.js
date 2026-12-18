import { gunzipSync } from 'node:zlib';
import { annotateMusicalVariants } from './musical-variants.js';
import { songScoreMetadata } from './song-score.js';

const forward = { mode: 'flow', lane: 'off', knees: false };

// Keep the original charts for the denominator: turns and knees can remove notes.
// Scores live on the transport wrapper, never in the hashed authored package.
export async function annotateScorePackage(bundle, input) {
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

export const scoreKey = sha => `song-scores/v1/${sha}.json.gz`;

// Older chart bundles stay immutable. A missing backfill must not stop playback.
export async function cachedScores(blobs, sha) {
  try {
    const bytes = await blobs.get(scoreKey(sha));
    return bytes ? JSON.parse(gunzipSync(bytes)) : null;
  } catch {
    return null;
  }
}

export function attachScores(bundle, scores) {
  for (const entry of bundle.packages) entry.scoreMetadata = scores[entry.difficulty];
}
