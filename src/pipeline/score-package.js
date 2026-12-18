import { annotateMusicalVariants } from './musical-variants.js';
import { songScoreMetadata } from './song-score.js';

const forward = { mode: 'flow', lane: 'off', knees: false };

// Keep the original charts for the denominator: turns and knees can remove notes.
// Scores live on the transport wrapper, never in the hashed authored package.
export async function annotateScorePackage(bundle, input) {
  const selection = input?.profile === 'selected-v1' ? input : forward;
  const base = input ? { packages: structuredClone(bundle.packages) } : bundle;
  await annotateMusicalVariants(bundle, input);
  const scores = songScoreMetadata(base, bundle, selection);
  for (const entry of bundle.packages) entry.scoreMetadata = scores[entry.difficulty];
}
