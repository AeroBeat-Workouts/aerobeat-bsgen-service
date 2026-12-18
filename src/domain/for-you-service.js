// @ts-check
// Song-level recommendations over the existing chart catalog. No audio or playlist writes.
import { composeForYouWorkout } from "./for-you-workout.js";

const DAY = 86_400_000;
const MAX_CANDIDATES = 24;
const key = (ref) => `${ref.provider}:${String(ref.mapId).toLowerCase()}`;

/**
 * Catalog membership means a chart passed intake, not permission to bypass normal
 * package/playback checks. Removal eligibility is rechecked on every request.
 * @param {{catalogMaps: Function, activity: any, picks?: any, pipeline: any,
 * fetchSongInfo: Function, popular: Function, chartReadiness: Function, now?: () => number}} deps
 */
export function createForYouWorkouts({ catalogMaps, activity, picks, pipeline, fetchSongInfo, popular, chartReadiness, now = Date.now }) {
  return {
    /** @param {string | null} athleteId */
    async get(athleteId) {
      const at = now();
      const [catalog, events, library, popularity] = await Promise.all([
        catalogMaps(),
        athleteId ? activity.recent(athleteId, new Date(at - 30 * DAY).toISOString()) : [],
        athleteId && picks ? picks.list(athleteId) : [],
        popular(),
      ]);
      // Prioritize real personal and community signals before a stable neutral fill.
      // Only catalog members can enter; private/shared/upload identities never do.
      const known = new Map(catalog.filter((ref) => ref.provider === "beatsaver" && /^[0-9a-f]+$/i.test(String(ref.mapId)))
        .map((ref) => [key(ref), { provider: "beatsaver", mapId: String(ref.mapId).toLowerCase() }]));
      const seeds = [
        events.filter((event) => event.kind === "song_play" && event.completed === true
          && Date.parse(event.at) >= at - 30 * DAY && Date.parse(event.at) <= at)
          .sort((a, b) => String(b.at).localeCompare(String(a.at))).map((event) => event.song),
        popularity.filter((row) => row.kind === "song").map((row) => row.id),
        library.map((row) => row.song),
      ].map((rows) => [...new Set(rows)].filter((song) => known.has(song)));
      // One large library or repeated-play history must not hide every other signal.
      const ordered = [];
      for (let i = 0; i < Math.max(...seeds.map((rows) => rows.length)); i++) {
        for (const rows of seeds) if (rows[i] && !ordered.includes(rows[i])) ordered.push(rows[i]);
        if (ordered.length >= MAX_CANDIDATES) break;
      }
      for (const song of [...known.keys()].sort()) {
        if (ordered.length >= MAX_CANDIDATES) break;
        if (!ordered.includes(song)) ordered.push(song);
      }
      ordered.length = Math.min(ordered.length, MAX_CANDIDATES);
      const candidates = [];
      // At most two parallel waves of provider probes (4s metadata + 4s availability
      // per probe), below the deployed 29s API deadline. Warm reads use the cache.
      for (let i = 0; i < ordered.length; i += 12) {
        const cacheWrites = [];
        const batch = await Promise.all(ordered.slice(i, i + 12).map(async (song) => {
          const ref = known.get(song);
          if (await pipeline.isTakenDown(ref)) return null;
          let info = await activity.getSongInfo(song);
          if (!info || !Number.isFinite(info.forYouFetchedAt) || at - info.forYouFetchedAt >= DAY || info.forYouFetchedAt > at) {
            info = await fetchSongInfo(song).catch(() => null);
            if (info) {
              info = { ...info, forYouFetchedAt: at };
              cacheWrites.push([song, info]);
            }
          }
          if (!info || info.available !== true || info.nsfw === true) return null;
          return { ...ref, ...info, eligible: true, visibility: "public",
            charts: [{ characteristic: "Standard", difficulty: info.npsDifficulty, nps: info.nps }] };
        }));
        // The local ActivityStore is one read/modify/write file; keep its writes
        // serial while retaining parallel provider I/O. AWS also accepts this order.
        for (const [song, info] of cacheWrites) await activity.putSongInfo(song, info);
        candidates.push(...batch.filter(Boolean));
      }
      const result = composeForYouWorkout({ candidates, events, library, popular: popularity, asOf: new Date(at).toISOString() });
      if (!result.workout) return result;
      // Only probe the selected songs. Old cached metadata may lack a version.
      const covers = await Promise.all(result.workout.songs.map(async song => {
        const hash = candidates.find(c => c.mapId === song.mapId)?.sourceVersionHash;
        if (typeof hash !== 'string' || !/^[a-f0-9]{40}$/i.test(hash) || !/^[a-f0-9]{1,16}$/.test(song.mapId)) return {};
        const chart = await chartReadiness(song.mapId, hash.toLowerCase()).catch(() => null);
        return chart?.coverVariants ? { cover: chart.coverVariants.png, coverVariants: chart.coverVariants } : {};
      }));
      Object.assign(result.workout, covers[0]);
      result.workout.songs.forEach((song, i) => Object.assign(song, covers[i]));
      return result;
    },
  };
}
