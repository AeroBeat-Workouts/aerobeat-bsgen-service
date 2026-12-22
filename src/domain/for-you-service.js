// @ts-check
// Song-level recommendations over the existing chart catalog. No audio or playlist writes.
import { randomUUID } from "node:crypto";
import { composeForYouWorkout } from "./for-you-workout.js";
import { createRecsCache } from './recs-cache.js';
import { rankSongs } from './recs-rank.js';
import { liveWorkout } from './recs-live.js';
import { allowsForYouRating } from './for-you-safety.js';

const DAY = 86_400_000;
const MAX_CANDIDATES = 24;

// Share the shipped candidate limit and interleaving with offline replay.
export function v1Seeds({ known, events, popularity, library, at }) {
  const seeds = [
    events.filter(event => event.kind === 'song_play' && event.completed === true
      && Date.parse(event.at) >= at - 30 * DAY && Date.parse(event.at) <= at)
      .sort((a, b) => String(b.at).localeCompare(String(a.at))).map(event => event.song),
    popularity.filter(row => row.kind === 'song').map(row => row.id),
    library.map(row => row.song),
  ].map(rows => [...new Set(rows)].filter(song => known.has(song)));
  const ordered = new Set();
  for (let i = 0; i < Math.max(...seeds.map(rows => rows.length)); i++) {
    for (const rows of seeds) if (rows[i]) ordered.add(rows[i]);
    if (ordered.size >= MAX_CANDIDATES) break;
  }
  if (ordered.size < MAX_CANDIDATES) for (const song of [...known.keys()].sort()) {
    ordered.add(song);
    if (ordered.size >= MAX_CANDIDATES) break;
  }
  return [...ordered].slice(0, MAX_CANDIDATES);
}
const key = (ref) => `${ref.provider}:${String(ref.mapId).toLowerCase()}`;

/**
 * Catalog membership means a chart passed intake, not permission to bypass normal
 * package/playback checks. Removal eligibility is rechecked on every request.
 * @param {{catalogMaps: Function, activity: any, picks?: any, pipeline: any,
 * music?: any, readRecsSnapshot?: Function, fetchSongInfo: Function, popular: Function, chartReadiness: Function, today?: Function, now?: () => number}} deps
 */
export function createForYouWorkouts({ catalogMaps, activity, picks, music, readRecsSnapshot, pipeline, fetchSongInfo, popular, chartReadiness, today, now = Date.now }) {
  const opening = new Map();
  const getSnapshot = createRecsCache(readRecsSnapshot);
  async function daily(athleteId, date, at) {
    const history = await activity.getMixes(athleteId);
    const previous = history[0];
    let saved = history;
    let basis = previous?.basis ?? 'popular-fallback';
    if (!previous || previous.date < date) {
      const excluded = new Set(previous?.songs.map(key));
      const result = await generate(athleteId, at, excluded);
      basis = result.basis;
      if (result.workout) {
        const mix = { ...result.workout, id: `for-you-${randomUUID()}`, date, basis };
        saved = [mix, ...history.slice(0, 6)];
        // Across Lambda instances only the first open wins. Return that snapshot.
        if (!await activity.saveMixes(athleteId, saved, previous?.date)) saved = await activity.getMixes(athleteId);
      }
    }
    const mixes = (await Promise.all(saved.map(replay))).filter(Boolean);
    const workout = mixes.find(mix => mix.date === date) ?? null;
    return { state: workout ? 'ready' : 'insufficient_catalog', basis: workout?.basis ?? basis, workout, mixes };
  }

  async function replay(mix) {
    const songs = await Promise.all(mix.songs.map(async ({ cover, coverVariants, reason, discovery, ...song }) => {
      if (await pipeline.isTakenDown(song)) return null;
      const info = await activity.getSongInfo(key(song));
      if (info?.available === false || (info && !allowsForYouRating(info))) return null;
      const hash = info?.sourceVersionHash?.toLowerCase();
      return hash && cover?.endsWith(`-${hash}.256.png`) ? { ...song, cover, coverVariants } : song;
    }));
    if (songs.includes(null)) return null;
    const { cover, coverVariants, ...plain } = mix;
    return { ...plain, songs, ...(songs[0].cover ? { cover: songs[0].cover, coverVariants: songs[0].coverVariants } : {}) };
  }

  async function generate(athleteId, at, excluded) {
      const snapshot = await getSnapshot(at);
      if (snapshot) {
        const [events, library, saves] = await Promise.all([
          activity.recent(athleteId, new Date(at - 30 * DAY).toISOString()),
          picks?.list(athleteId) ?? [], music?.playlistSaves?.(athleteId) ?? [],
        ]);
        const selected = library.filter(row => !row.via || row.via === 'pick')
          .map(row => ({ song: row.song, at: row.addedAt ?? row.at }));
        const ranking = rankSongs({ snapshot, events, picks: selected, saves, nowMs: at, excluded });
        return liveWorkout(ranking, { pipeline, fetchSongInfo, chartReadiness, activity, at });
      }
      const [catalog, events, library, popularity] = await Promise.all([
        catalogMaps(),
        athleteId ? activity.recent(athleteId, new Date(at - 30 * DAY).toISOString()) : [],
        athleteId && picks ? picks.list(athleteId) : [],
        popular(),
      ]);
      // Prioritize real personal and community signals before a stable neutral fill.
      // Only catalog members can enter; private/shared/upload identities never do.
      const known = new Map(catalog.filter((ref) => ref.provider === "beatsaver" && !excluded.has(key(ref)) && /^[0-9a-f]+$/i.test(String(ref.mapId)))
        .map((ref) => [key(ref), { provider: "beatsaver", mapId: String(ref.mapId).toLowerCase() }]));
      const ordered = v1Seeds({ known, events, popularity, library, at });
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
          if (info?.available !== true || !allowsForYouRating(info)) return null;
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
  }

  return {
    /** @param {string} athleteId */
    async get(athleteId) {
      const at = now();
      const date = today ? await today() : new Date(at).toISOString().slice(0, 10);
      const id = `${athleteId}:${date}`;
      if (!opening.has(id)) opening.set(id, daily(athleteId, date, at).finally(() => opening.delete(id)));
      return opening.get(id);
    },
  };
}
