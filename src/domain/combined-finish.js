// @ts-check
// Combined playlist completion (aerobeat-web-ui-enm7).
//
// An athlete who finished every song of a released catalog playlist inside that playlist, across
// one or more partial runs, gets one server-built playlist_play: `combined: true`, completionId
// `combined:<playlist>`, built from the best (most points) finished play of each song. Only plays
// that name this playlist count; the same song played alone or from another playlist never does.
// The best plays must span at least 2 runs (run key: runId, else the event's own id for older
// plays): one full run is its own finish and never gets a combined copy. Known gap, accepted: one
// partial run that finished every song (for example after a rewind) spans 1 run, so it doesn't combine.
// An athlete keeps at most one combined finish per playlist: a better total replaces it.
// A combined finish is never a workout: popularity, achievements, athlete stats, community totals,
// workout history and rating ignore it. One deliberate exception: the playlist's own personal
// Preview completion line counts it once. Pure: callers load the events and the playlist.
import { canonicalSongKey, canonicalMapId, isSongWorkout } from "./activity.js";

/** @param {any} e */
export const isCombined = (e) => e?.kind === "playlist_play" && e.combined === true;

/** A finished song_play inside playlist `id`. @param {any} e @param {string} id */
export const inPlaylistFinish = (e, id) => e.kind === "song_play" && e.completed === true && e.partial !== true &&
  e.playlist === id && !e.loadFailed && (!e.context || e.context === "workout");

/** Results letter for an accuracy, the same bands as the client. @param {number} accuracy */
export const gradeFor = (accuracy) => accuracy < 60 ? "E" : accuracy < 70 ? "D" : accuracy < 80 ? "C" : accuracy < 90 ? "B" : accuracy < 95 ? "A" : "A+";

const pointsOf = (/** @type {any} */ e) => (typeof e.score?.points === "number" && Number.isFinite(e.score.points) ? e.score.points : 0);
// Plays saved before enm7 lost their grade but kept score.accuracy: on a completed in-playlist song the host merges the
// Results awards (grade, accuracy) into score, so that accuracy is the Results one. It can never prove S (no grade kept).
const accuracyOf = (/** @type {any} */ e) => (typeof e.score?.accuracy === "number" && e.score.accuracy >= 0 && e.score.accuracy <= 100
  && (e.finishAccuracy === true || (e.kind === "song_play" && e.completed === true)) ? e.score.accuracy : undefined);
/** @param {Record<string, unknown>} o */
const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/**
 * The combined finish these events earn for this playlist, or null: not every current song has a
 * finished in-playlist play, the best plays come from one run, or a saved full finish (real or
 * combined) already has at least these points.
 * `leaderboard` is the POST-shaped body for leaderboard.record, only when every best play carries
 * board facts and every song still counts; otherwise null (Global is skipped).
 * @param {any[]} events one athlete's stored activity
 * @param {{id: string, title?: string, songs: any[]}} playlist released catalog playlist
 * @param {{isTakenDown?: (song: any) => boolean}} [o] songs taken down after a copyright notice don't count
 */
export function combinedFinish(events, playlist, { isTakenDown = () => false } = {}) {
  const id = playlist.id;
  const songs = (playlist.songs ?? []).filter((s) => !isTakenDown(s))
    .map((s) => ({ s, key: canonicalSongKey(`${s.provider}:${s.mapId ?? s.id}`) }));
  if (!songs.length) return null;
  /** @type {Map<string, any>} */ const best = new Map();
  for (const e of events) {
    if (!inPlaylistFinish(e, id)) continue;
    const prev = best.get(e.song);
    if (!prev || pointsOf(e) > pointsOf(prev) || (pointsOf(e) === pointsOf(prev) && e.at < prev.at)) best.set(e.song, e);
  }
  const plays = songs.map(({ key }) => best.get(key));
  if (plays.some((p) => !p)) return null;
  if (new Set(plays.map((p) => p.runId || p.id)).size < 2) return null;
  const points = plays.reduce((n, p) => n + pointsOf(p), 0);
  // It must beat every saved full finish of this playlist, real or combined: a lower copy adds nothing.
  const saved = events.filter((e) => e.kind === "playlist_play" && e.playlist === id && e.completed === true && e.partial === false)
    .reduce((n, e) => Math.max(n, pointsOf(e)), -1);
  if (saved >= points) return null;

  const accuracies = plays.map(accuracyOf);
  const mean = accuracies.every((a) => a !== undefined) ? accuracies.reduce((n, a) => n + /** @type {number} */ (a), 0) / accuracies.length : undefined;
  const accuracy = mean === undefined ? undefined : Math.round(mean * 100) / 100;
  const grade = plays.every((p) => p.score?.grade === "S") ? "S" : mean === undefined ? undefined : gradeFor(mean);
  const durations = plays.map((p) => p.durationSec);
  const durationSec = durations.every((d) => typeof d === "number") ? durations.reduce((n, d) => n + d, 0) : undefined;
  const event = {
    kind: "playlist_play", playlist: id, completed: true, partial: false, context: "workout", combined: true, completionId: `combined:${id}`,
    ...defined({ durationSec }), ...(accuracy !== undefined ? { finishAccuracy: true } : {}),
    score: defined({ points, accuracy, grade }),
    run: defined({ title: playlist.title, grade, accuracy, points,
      songs: plays.map((p) => defined({ song: p.song, score: pointsOf(p), grade: p.score?.grade, accuracy: accuracyOf(p) })) }),
  };

  // Global: what leaderboard.record checks on a full run (board(), song ids, points, duration).
  const boards = plays.map((p) => p.board);
  // Per-song level: 'auto' only when the play says Automatic, else its fixed level; selection() folds a uniform list.
  const levels = plays.map((p, i) => (p.difficulty?.mode === "automatic" ? "auto" : p.difficulty?.mode === "fixed" && boards[i] ? String(boards[i].difficulty) : null));
  const complete = songs.length === playlist.songs.length && boards.every(Boolean) && levels.every(Boolean) && durationSec !== undefined;
  const leaderboard = complete ? {
    kind: "playlist_play", playlist: id, completed: true, partial: false, score: { points }, durationSec: Math.round(/** @type {number} */ (durationSec)),
    leaderboard: {
      mode: boards.map((b) => b.mode).join(","),
      difficulty: levels.join(","),
      provider: boards.map((b) => b.provider).join(","),
      songs: songs.map(({ s }, i) => ({ id: s.mapId ?? s.id, points: pointsOf(plays[i]), difficulty: boards[i].difficulty })),
    },
  } : null;
  return { event, leaderboard };
}

/**
 * Catch-up plan (enm7): the combined finishes earned by plays of playlists released in the last 30 days.
 * Used by scripts/enm7-catchup.js and POST /v1/admin/enm7-catchup.
 * @param {{events: any[], playlists: any[], today: string, takedowns?: any[]}} o
 */
export function planCatchup({ events, playlists, today, takedowns = [] }) {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10);
  const released = playlists.filter((p) => p.status === "scheduled" && p.date && p.date <= today && p.date >= from && p.songs?.length && !isSongWorkout(p.id));
  const down = new Set(takedowns.map((t) => `${t.provider}:${canonicalMapId(String(t.mapId))}`));
  const isTakenDown = (/** @type {any} */ s) => down.has(`${s.provider}:${canonicalMapId(String(s.mapId))}`);
  /** @type {Map<string, any[]>} */ const byAthlete = new Map();
  for (const e of events) if (e?.athleteId) (byAthlete.get(e.athleteId) ?? byAthlete.set(e.athleteId, []).get(e.athleteId))?.push(e);
  const rows = [];
  for (const [athleteId, mine] of byAthlete) {
    const writes = [];
    for (const p of released) {
      const c = combinedFinish(mine, p, { isTakenDown });
      if (c) writes.push({ playlist: p.id, ...c });
    }
    const unproven = mine.filter((e) => released.some((p) => inPlaylistFinish(e, p.id)) && e.score?.accuracy === 100 && !e.score?.grade).length;
    if (writes.length || unproven) rows.push({ athleteId, writes, unproven });
  }
  return { released: released.length, rows };
}
