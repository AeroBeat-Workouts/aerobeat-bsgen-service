import { nextWave } from './recs-rank.js';
import { allowsForYouRating } from './for-you-safety.js';
import { composeRankedWorkout } from './for-you-workout.js';

// A snapshot ranks candidates; only a fresh provider check and a ready generated
// base chart for that same version authorize inclusion in a new mix.
async function probe(row, { pipeline, fetchSongInfo, chartReadiness }) {
  const { id, song } = row;
  const { provider, mapId, sourceVersionHash } = song;
  if (provider !== 'beatsaver' || !/^[a-f0-9]{1,16}$/.test(mapId) || id !== `beatsaver:${mapId}` ||
      !/^[a-f0-9]{40}$/.test(sourceVersionHash) || await pipeline.isTakenDown({ provider, mapId })) return null;
  const info = await fetchSongInfo(id);
  if (info?.available !== true || !allowsForYouRating(info) ||
      info.sourceVersionHash?.toLowerCase() !== sourceVersionHash ||
      !Number.isFinite(info.seconds) || info.seconds <= 0 || info.seconds > 1500 ||
      !Number.isFinite(info.nps) || info.nps < 0 || info.nps > 6 || !['Expert', 'Hard', 'ExpertPlus'].includes(info.npsDifficulty)) return null;
  const chart = await chartReadiness(mapId, sourceVersionHash);
  if (!chart?.ready) return null;
  const { seconds, nps, npsDifficulty } = info;
  return { ...row, song: { ...song, seconds, nps, npsDifficulty }, info, coverVariants: chart.coverVariants };
}

export async function liveWorkout(ranking, deps, budgetMs = 16_000) {
  const checked = new Set(), passed = [];
  const { basis } = ranking;
  let timer;
  const deadline = new Promise(resolve => { timer = setTimeout(() => resolve(null), budgetMs); });
  try {
    for (let i = 0; i < 2; i++) {
      const wave = nextWave(ranking, checked);
      if (!wave.length) break;
      for (const row of wave) checked.add(row.id);
      const batch = await Promise.race([deadline, Promise.all(wave.map(row => probe(row, deps).catch(() => null)))]);
      if (!batch) return { state: 'insufficient_catalog', basis, workout: null };
      const ranked = batch.filter(Boolean);
      passed.push(...ranked);
      let result = composeRankedWorkout({ ranked, basis });
      if (!result.workout && i && passed.length > ranked.length) result = composeRankedWorkout({ ranked: passed, basis });
      if (!result.workout) continue;
      for (const song of result.workout.songs) {
        const { id, info, coverVariants } = passed.find(row => row.song.mapId === song.mapId);
        await deps.activity.putSongInfo(id, { ...info, forYouFetchedAt: deps.at });
        if (coverVariants) Object.assign(song, { cover: coverVariants.png, coverVariants });
      }
      return result;
    }
    return { state: 'insufficient_catalog', basis, workout: null };
  } finally {
    clearTimeout(timer);
  }
}
