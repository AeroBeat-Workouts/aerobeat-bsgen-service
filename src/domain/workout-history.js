// @ts-check
// Personal workout history (aerobeat-web-ui-bfbg.50): one row per run, newest first.
//
// A run is the playlist finish (its completionId) plus every song_play naming it in runId; a
// song_play's own completionId is its per-song id. Older songs without runId group by
// completionId. An event with neither is its own single-song row. Rows use the stored
// Results summary (`run` on the playlist finish) when present, else only what the events
// themselves say; unknown values are null, never guessed.
//
// Names (aerobeat-web-ui-7ok0): song_play events carry no title or artist, so rows without a
// stored summary have none. nameRows fills the missing ones for one page from what the server
// already stores (released playlist titles and covers, cached BeatSaver song info); it never
// fetches a provider and never overwrites a name the run summary supplied.
//
// Cost (v1): the caller passes the athlete's whole activity partition (one key query per
// request) and this groups, filters and pages it in memory. Fine at current per-athlete
// volumes; a per-run index row is the follow-up if a partition grows large.
import { isSongWorkout } from "./activity.js";

export const HISTORY_DEFAULT_LIMIT = 20, HISTORY_MAX_LIMIT = 50;
// Previews and dev test plays are not workouts the athlete would expect to see.
const HIDDEN_CONTEXTS = new Set(["preview", "test"]);

const bad = (/** @type {string} */ m) => { throw Object.assign(new Error(m), { code: "invalid_request" }); };

/** History events: song and playlist plays that really ran. @param {any} e */
// Without a run id only a song_play is a row (one row per song); a lone playlist_play is not.
// enm7: a combined playlist finish is server-built from other runs; it has no row of its own.
const historyEvent = (e) => (e.kind === "song_play" || (e.kind === "playlist_play" && (e.completionId || e.runId))) && !e.loadFailed && !HIDDEN_CONTEXTS.has(e.context) && e.combined !== true;

/** Row id of an event: its run id (runId, else completionId), or its own id. @param {any} e */
export const runId = (e) => e.runId || e.completionId || e.id;

/** Every stored activity event of one run (what DELETE removes): completionId or runId equals id,
 * or, for an event with neither, its own id. @param {any[]} events @param {string} id */
export function runEvents(events, id) {
  return events.filter((e) => (e.kind === "song_play" || e.kind === "playlist_play") && e.combined !== true &&
    (e.completionId === id || e.runId === id || (!e.completionId && !e.runId && e.id === id)));
}

const finished = (/** @type {any} */ e) => e.completed === true && e.partial === false;
const n = (/** @type {any} */ v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const orNull = (/** @type {any} */ v) => (v === undefined ? null : v);

/** @param {any} s stored run song or derived song */
const songRow = (s) => ({ song: s.song, title: orNull(s.title), artist: orNull(s.artist), score: n(s.score), grade: orNull(s.grade),
  accuracy: n(s.accuracy), hits: n(s.hits), misses: n(s.misses) });

/** Sum of a field when every item reports it; otherwise null. @param {any[]} items @param {(x: any) => any} get */
function total(items, get) {
  if (!items.length) return null;
  let sum = 0;
  for (const x of items) { const v = n(get(x)); if (v === null) return null; sum += v; }
  return sum;
}

/** @param {string} id @param {any[]} group one run's events */
function buildRow(id, group) {
  const byTime = [...group].sort((a, b) => cmp(a.at, b.at) || cmp(a.id, b.id));
  const finishes = byTime.filter((e) => e.kind === "playlist_play" && finished(e));
  // The first finish wins (retries repeat it); a later retry may be the one carrying the summary.
  const finish = finishes[0] ?? null;
  // jc61: a partial run's summary (completed, partial: true) gives its row a grade; a full finish wins.
  const run = finishes.find((e) => e.run)?.run ?? byTime.find((e) => e.kind === "playlist_play" && e.completed === true && e.run)?.run ?? null;
  // Retries repeat a song with the same run ID; keep each song's first play (as athlete-stats does).
  const seen = new Set();
  const songs = byTime.filter((e) => e.kind === "song_play" && !seen.has(e.song) && seen.add(e.song));
  const playlist = finish?.playlist ?? byTime.find((e) => e.playlist)?.playlist ?? null;
  const kind = (group[0].runId || group[0].completionId) && playlist && !isSongWorkout(playlist) ? "playlist" : "song";
  const lone = songs.length === 1 && kind === "song" ? songs[0] : null;
  const first = (/** @type {(e: any) => any} */ get) => { for (const e of byTime) { const v = get(e); if (v !== undefined && v !== null) return v; } return null; };
  const scoreOf = (/** @type {any} */ e) => e?.score ?? {};
  const accuracyOf = (/** @type {any} */ e) => (e?.finishAccuracy === true ? n(e.score?.accuracy) : null);
  const derivedSongs = songs.map((e) => songRow({ song: e.song, score: e.score?.points, grade: e.score?.grade, accuracy: accuracyOf(e), hits: e.hits }));
  const source = finish ?? lone;
  return {
    id, kind,
    at: finish?.at ?? byTime[byTime.length - 1].at,
    playlist,
    title: run?.title ?? null,
    cover: null,
    mode: run?.mode ?? first((e) => e.mode),
    input: run?.input ?? first((e) => e.input),
    // jc61: an older single-song finish without a summary or grade falls back to its song_play.
    grade: run?.grade ?? scoreOf(source).grade ?? orNull(scoreOf(lone).grade),
    accuracy: run?.accuracy ?? accuracyOf(source) ?? accuracyOf(lone),
    feverKept: run?.feverKept ?? orNull(scoreOf(source).feverKept),
    points: run?.points ?? n(scoreOf(source).points) ?? total(songs, (e) => e.score?.points),
    durationSec: run?.durationSec ?? n(finish?.durationSec) ?? total(songs, (e) => e.durationSec),
    calories: run?.calories ?? n(finish?.calories) ?? total(songs, (e) => e.calories),
    songs: run?.songs ? run.songs.map(songRow) : derivedSongs,
  };
}

/** @param {string} at @param {string} id */
const encodeCursor = (at, id) => Buffer.from(`${at}|${id}`).toString("base64url");
/** @param {string} c */
function decodeCursor(c) {
  const text = Buffer.from(c, "base64url").toString("utf8");
  const bar = text.indexOf("|");
  if (bar < 1 || !/^\d{4}-\d{2}-\d{2}T/.test(text)) bad("invalid cursor");
  return { at: text.slice(0, bar), id: text.slice(bar + 1) };
}
/** @param {any} v @param {string} name */
function day(v, name) {
  const t = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(`${v}T00:00:00Z`) : NaN;
  // Round-trip so 2026-02-31 is refused rather than rolled into March.
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== v) bad(`${name} must be a YYYY-MM-DD date`);
  return t;
}

/** Code-unit order, the same order the cursor comparison uses. @param {string} x @param {string} y */
const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
/** Newest first; ties by id so paging never skips or repeats. @param {any} a @param {any} b */
const newestFirst = (a, b) => cmp(b.at, a.at) || cmp(b.id, a.id);

/**
 * One page of the athlete's history.
 * from/to are UTC calendar days, both inclusive. q matches run title, song titles and song keys.
 * @param {any[]} events one athlete's stored activity
 * @param {{cursor?: string, limit?: string|number, q?: string, from?: string, to?: string, mode?: string, input?: string, grade?: string}} [query]
 */
export function historyPage(events, query = {}) {
  const limitText = query.limit ?? String(HISTORY_DEFAULT_LIMIT);
  if (!/^\d{1,4}$/.test(String(limitText)) || Number(limitText) < 1) bad("limit must be a positive integer");
  const limit = Math.min(HISTORY_MAX_LIMIT, Number(limitText));
  const from = query.from ? day(query.from, "from") : null;
  const to = query.to ? day(query.to, "to") + 86_400_000 : null;
  const cursor = query.cursor ? decodeCursor(query.cursor) : null;
  const q = typeof query.q === "string" && query.q.trim() ? query.q.trim().toLowerCase() : null;

  /** @type {Map<string, any[]>} */ const groups = new Map();
  for (const e of events) {
    if (!historyEvent(e)) continue;
    const key = runId(e);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)?.push(e);
  }
  const rows = [...groups].map(([id, group]) => buildRow(id, group)).filter((row) => {
    const at = Date.parse(row.at);
    if (from !== null && !(at >= from)) return false;
    if (to !== null && !(at < to)) return false;
    if (query.mode && row.mode !== query.mode) return false;
    if (query.input && row.input !== query.input) return false;
    if (query.grade && row.grade !== query.grade) return false;
    if (q && ![row.title, ...row.songs.flatMap((/** @type {any} */ s) => [s.title, s.song])].some((t) => typeof t === "string" && t.toLowerCase().includes(q))) return false;
    return true;
  }).sort(newestFirst);
  const start = cursor ? rows.findIndex((r) => r.at < cursor.at || (r.at === cursor.at && r.id < cursor.id)) : 0;
  const page = start < 0 ? [] : rows.slice(start, start + limit);
  const more = start >= 0 && start + limit < rows.length;
  return { items: page, nextCursor: more ? encodeCursor(page[page.length - 1].at, page[page.length - 1].id) : null };
}

export const NAME_LOOKUP_MAX = 200;
const NAME_CONCURRENCY = 8;

/**
 * Fill missing names on one page of rows from stored metadata only. A playlist row takes its
 * playlist's title and cover (no cover once the playlist was removed); a single-song row takes its song's title; every song takes its
 * cached title and artist. Unknown stays null; a failed lookup is treated as unknown.
 * @param {any[]} rows one page from historyPage
 * @param {{songInfo?: (song: string) => Promise<{title?: unknown, artist?: unknown} | null | undefined>,
 *   playlist?: (id: string) => Promise<{title?: unknown, cover?: unknown, status?: unknown} | null | undefined>}} lookups
 */
export async function nameRows(rows, { songInfo, playlist } = {}) {
  const text = (/** @type {unknown} */ v) => (typeof v === "string" && v.trim() ? v : null);
  /** @template T @param {string[]} keys @param {((k: string) => Promise<T>) | undefined} get @returns {Promise<Map<string, T | null>>} */
  async function lookup(keys, get) {
    /** @type {Map<string, T | null>} */ const out = new Map();
    if (!get) return out;
    const list = [...new Set(keys)].slice(0, NAME_LOOKUP_MAX);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(NAME_CONCURRENCY, list.length) }, async () => {
      while (next < list.length) { const k = list[next++]; out.set(k, await get(k).catch(() => null)); }
    }));
    return out;
  }
  const playlists = await lookup(rows.filter((r) => r.kind === "playlist" && r.playlist && (r.title === null || r.cover === null)).map((r) => r.playlist), playlist);
  const songs = await lookup(rows.flatMap((r) => r.songs.filter((/** @type {any} */ s) => s.title === null || s.artist === null).map((/** @type {any} */ s) => s.song)), songInfo);
  return rows.map((r) => {
    const named = r.songs.map((/** @type {any} */ s) => {
      const info = songs.get(s.song);
      return info ? { ...s, title: s.title ?? text(info.title), artist: s.artist ?? text(info.artist) } : s;
    });
    const p = r.kind === "playlist" ? playlists.get(r.playlist) : null;
    const title = r.title ?? (r.kind === "playlist" ? text(p?.title) : named.length === 1 ? named[0].title : null);
    // A removed playlist keeps its title but not its art, as on the public playlist card.
    return { ...r, title, cover: r.cover ?? (p?.status === "removed" ? null : text(p?.cover)), songs: named };
  });
}
