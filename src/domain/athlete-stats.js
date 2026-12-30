// @ts-check
// Account "Your Progress": lifetime stats derived from one athlete's own activity.
// Pure except for the injected song-info and playlist-title lookups. No table scans:
// callers pass the athlete's own events (one per-athlete key query).
import { isSongWorkout } from "./activity.js";
import { weekOf } from "./friend-activity.js";

export const DEFAULT_WEEKS = 12, MAX_WEEKS = 26;
// Distinct played songs looked up in the songinfo# cache, most played first.
export const MAX_SONG_LOOKUPS = 200;
const LOOKUP_CONCURRENCY = 8;

// BeatSaver's genre taxonomy (beatsaver-common-mp tags.kt, MapTagType.Genre). Style tags
// (tech, dance-style, speed, balanced, challenge, accuracy, fitness, poodle) describe how a
// map plays, not the music, so they never count. `ai` is a Genre-typed map-origin flag,
// not a music genre, so it is excluded too. Unknown free-form tags are ignored.
export const GENRE_TAGS = Object.freeze({
  swing: "Swing", nightcore: "Nightcore", "folk-acoustic": "Folk & Acoustic", "kids-family": "Kids & Family",
  ambient: "Ambient", "funk-disco": "Funk & Disco", jazz: "Jazz", "classical-orchestral": "Classical & Orchestral",
  soul: "Soul", speedcore: "Speedcore", punk: "Punk", rb: "R&B", holiday: "Holiday", vocaloid: "Vocaloid",
  "j-rock": "J-Rock", trance: "Trance", "drum-and-bass": "Drum and Bass", "comedy-meme": "Comedy & Meme",
  instrumental: "Instrumental", hardcore: "Hardcore", "k-pop": "K-Pop", indie: "Indie", techno: "Techno",
  house: "House", "video-game-soundtrack": "Video Game", "tv-movie-soundtrack": "TV & Film",
  alternative: "Alternative", dubstep: "Dubstep", metal: "Metal", anime: "Anime", "hip-hop-rap": "Hip Hop & Rap",
  "j-pop": "J-Pop", dance: "Dance", rock: "Rock", pop: "Pop", electronic: "Electronic",
});

/** Workout song plays: playlist summaries cover the same songs; older producers omit context.
 * @param {any} event */
const workoutSong = (event) => event.kind === "song_play" && !event.loadFailed &&
  (!event.context || event.context === "workout" || event.context === "radio");

/** Lifetime minutes and calories (also GET /v1/me progress). Null when nothing was reported.
 * @param {Array<import('./activity.js').ActivityEvent>} events */
export function lifetimeWorkoutTotals(events) {
  let seconds = null, calories = null;
  const timed = new Set(), estimated = new Set();
  for (const event of events) {
    if (event.kind !== "song_play" || (event.context && event.context !== "workout" && event.context !== "radio")) continue;
    const { durationSec, calories: estimate, completionId } = event;
    // A retry may supply a missing metric. Legacy plays without IDs remain separate.
    if (typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec >= 0 && !timed.has(completionId)) {
      seconds = (seconds ?? 0) + durationSec;
      if (completionId) timed.add(completionId);
    }
    if (typeof estimate === "number" && Number.isFinite(estimate) && estimate >= 0 && !estimated.has(completionId)) {
      calories = (calories ?? 0) + estimate;
      if (completionId) estimated.add(completionId);
    }
  }
  return { lifetimeWorkoutMinutes: seconds === null ? null : seconds / 60, lifetimeEstimatedCalories: calories };
}

/** A completed scored workout, the same rule as achievements' completion# rows. @param {any} e */
const completedWorkout = (e) => e.kind === "playlist_play" && e.completed === true && e.partial === false &&
  Boolean(e.completionId) && e.context === "workout" && e.combined !== true; // enm7: combined finishes are not workouts

/** An activity that marks a workout day, the same rule as achievements' day# rows. @param {any} e */
export function marksDay(e) {
  if (completedWorkout(e)) return true;
  if (e.kind !== "song_play" || e.completed !== true || e.partial === true) return false;
  return !e.context || e.context === "workout" || (e.context === "radio" && e.partial === false && e.joinedAtSec === 0);
}

/** Calendar day number (days since epoch) in a zone; DST-safe. @param {string} timeZone */
export function localDay(timeZone) {
  const calendar = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" });
  return (/** @type {number} */ ms) => {
    const [month, day, year] = calendar.format(ms).split("/").map(Number);
    return Date.UTC(year, month - 1, day) / 86_400_000;
  };
}
const isoDate = (/** @type {number} */ day) => new Date(day * 86_400_000).toISOString().slice(0, 10);

/** Run cap with bounded concurrency. @template T, R @param {T[]} items @param {(t: T) => Promise<R>} fn */
async function mapLimited(items, fn) {
  /** @type {R[]} */ const out = []; let next = 0;
  await Promise.all(Array.from({ length: Math.min(LOOKUP_CONCURRENCY, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

/**
 * @param {{events: any[], timeZone: string, now: number, weeks?: number,
 *   songInfo?: (song: string) => Promise<{tags?: string[]} | null | undefined>,
 *   playlistTitle?: (id: string) => Promise<string | null | undefined>}} o
 */
export async function athleteStats({ events, timeZone, now, weeks = DEFAULT_WEEKS, songInfo, playlistTitle }) {
  const dayOf = localDay(timeZone);
  const today = dayOf(now);

  // Completed workouts and favorite playlist: one credit per completion ID.
  const completions = new Set();
  /** @type {Map<string, {plays: number, last: string}>} */ const playlistPlays = new Map();
  /** @type {Set<number>} */ const days = new Set();
  for (const e of events) {
    if (marksDay(e)) { const at = Date.parse(e.at); if (Number.isFinite(at) && at <= now) days.add(dayOf(at)); }
    if (!completedWorkout(e) || completions.has(e.completionId)) continue;
    completions.add(e.completionId);
    // A single song is a one-song workout, not a playlist.
    if (typeof e.playlist !== "string" || isSongWorkout(e.playlist)) continue;
    const row = playlistPlays.get(e.playlist) ?? { plays: 0, last: "" };
    playlistPlays.set(e.playlist, { plays: row.plays + 1, last: e.at > row.last ? e.at : row.last });
  }

  // Streaks: consecutive local days. Current is alive through yesterday (Friends liveStreak).
  const sorted = [...days].sort((a, b) => a - b);
  let best = 0, run = 0, previous = NaN;
  for (const d of sorted) { run = d === previous + 1 ? run + 1 : 1; best = Math.max(best, run); previous = d; }
  const last = sorted.at(-1);
  const currentStreakDays = last !== undefined && last >= today - 1 ? run : 0;

  // Minutes per ISO week (Monday start) in the athlete's zone, deduplicated like lifetime totals.
  const monday = today - (new Date(today * 86_400_000).getUTCDay() + 6) % 7;
  const weekKeys = Array.from({ length: weeks }, (_, i) => weekOf(isoDate(monday - 7 * (weeks - 1 - i))));
  /** @type {Map<string, number>} */ const weekSeconds = new Map(weekKeys.map((k) => [k, 0]));
  const timed = new Set();
  /** @type {Map<string, number>} */ const songPlays = new Map();
  const played = new Set();
  for (const e of events) {
    if (!workoutSong(e)) continue;
    const { durationSec, completionId } = e;
    if (typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec >= 0 && !timed.has(completionId)) {
      if (completionId) timed.add(completionId);
      const at = Date.parse(e.at);
      const key = Number.isFinite(at) ? weekOf(isoDate(dayOf(at))) : null;
      if (key && weekSeconds.has(key)) weekSeconds.set(key, /** @type {number} */ (weekSeconds.get(key)) + durationSec);
    }
    // Retries repeat the song and its ID; count each song of a run once.
    const playKey = completionId ? `${completionId}\0${e.song}` : null;
    if (playKey && played.has(playKey)) continue;
    if (playKey) played.add(playKey);
    if (typeof e.song === "string" && e.song.startsWith("beatsaver:")) songPlays.set(e.song, (songPlays.get(e.song) ?? 0) + 1);
  }

  // Top genre from cached BeatSaver metadata only; no provider calls on this route.
  let topGenre = null;
  if (songInfo && songPlays.size) {
    const songs = [...songPlays].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).slice(0, MAX_SONG_LOOKUPS);
    const infos = await mapLimited(songs, async ([song]) => songInfo(song).catch(() => null));
    /** @type {Map<string, number>} */ const tags = new Map();
    songs.forEach(([, plays], i) => {
      for (const tag of new Set(infos[i]?.tags ?? [])) if (Object.hasOwn(GENRE_TAGS, tag)) tags.set(tag, (tags.get(tag) ?? 0) + plays);
    });
    const [tag, plays] = [...tags].sort(([a, x], [b, y]) => y - x || a.localeCompare(b))[0] ?? [];
    if (tag) topGenre = { tag, name: GENRE_TAGS[/** @type {keyof typeof GENRE_TAGS} */ (tag)], plays };
  }

  let favoritePlaylist = null;
  const [top] = [...playlistPlays].sort(([a, x], [b, y]) => y.plays - x.plays || y.last.localeCompare(x.last) || a.localeCompare(b));
  if (top) {
    const title = playlistTitle ? await playlistTitle(top[0]).catch(() => null) : null;
    favoritePlaylist = { id: top[0], title: title ?? null, plays: top[1].plays };
  }

  return {
    totalWorkoutMinutes: lifetimeWorkoutTotals(events).lifetimeWorkoutMinutes,
    workoutsCompleted: completions.size,
    currentStreakDays, bestStreakDays: best,
    favoritePlaylist, topGenre,
    weeklyMinutes: weekKeys.map((week) => ({ week, minutes: Math.round(/** @type {number} */ (weekSeconds.get(week)) / 6) / 10 })),
  };
}
