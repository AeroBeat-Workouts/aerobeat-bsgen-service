import { isDeepStrictEqual } from 'node:util';

// Older conversions used different title slugs for the same generated chart.
// Resolve those only offline, never by title or by song ID alone.
export function legacyScoreBase(candidates, selected) {
  const matches = candidates.filter(b => b.rawChartsKey && b.rawChartsKey === selected.rawChartsKey);
  if (matches.length !== 1) throw new Error('Missing unique raw chart match');
  const [base] = matches;
  const packages = selected.packages.map(({ difficulty, package: target }) => {
    const original = base.packages.find(p => p.difficulty === difficulty)?.package;
    if (!original?.source?.sourceDifficultyHash || !original.song?.timing ||
        !isDeepStrictEqual(original.source, target.source) || !isDeepStrictEqual(original.song.timing, target.song.timing)) {
      throw new Error(`Different legacy source or timing for ${difficulty}`);
    }
    // Only the comparison copy uses the selected slug. Never rewrite a cached package.
    return { difficulty, package: { ...original, packageId: target.packageId } };
  });
  return { packages };
}
