// @ts-check
// Athlete activity profile: one event per thing an athlete does (play a song, play a
// playlist; later workouts, rewards). Built to grow: leaderboards, fitness tracking and
// habit rewards will read the same events. Popularity is its first consumer.
//
// Events are validated here (known kinds, bounded fields) so stored data stays clean.

// v3 (friends): `partial` (skips or rewinds) on playlist_play; a finished playlist sends a
// second playlist_play with completed: true and the total score, which sets playlist bests.
import { normalizeDifficulty } from "./difficulty.js";

export const ACTIVITY_SCHEMA = 3;

/** Server-owned athlete or stored event, never the submitted request body.
 * @param {{testAccount?: boolean|string}} record */
export function isTestAccount(record) {
  return record.testAccount === true || String(record.testAccount ?? '').startsWith('AB-Test-Discovery-');
}
const KINDS = new Set(["song_play", "playlist_play", "capture"]);
export const RATING_KEYS = ["flow-webcam", "flow-vr", "boxing-webcam", "boxing-vr"];
const MODES = new Set(["flow", "boxing", "mixed"]);

export const BEATSAVER_MAP_ID = /^[0-9a-f]{1,16}$/i;
/** @param {string} id */
export function canonicalMapId(id) {
  return BEATSAVER_MAP_ID.test(id) ? id.toLowerCase() : id;
}

/** @param {string | undefined} key */
export function canonicalSongKey(key) {
  return key?.startsWith('beatsaver:') ? `beatsaver:${canonicalMapId(key.slice(10))}` : key;
}

/** Stable playlist key of a standalone workout, never a versioned chart ID. @param {unknown} key */
export function isSongWorkout(key) {
  return typeof key === 'string' && /^(?:beatsaver:[a-z0-9]+|upload:upload-[a-z0-9-]+)$/.test(key);
}
// "ar": the game's AR mode (aerobeat-web-ui-kp69).
const INPUTS = new Set(["webcam", "vr", "ar", "mouse", "touch", "gamepad", "keyboard"]);

/**
 * @typedef {{athleteId: string, at: string, id: string, schema: number, kind: string, testAccount?: boolean|string, song?: string, playlist?: string,
 *   durationSec?: number, feverSec?: number, completed?: boolean, completionId?: string, runId?: string, context?: string, partial?: boolean, mode?: string, input?: string, difficulty?: string | {mode: "automatic"} | {mode: "fixed", level: string},
 *   stationId?: string, stationDate?: string, slot?: number, joinedAtSec?: number, loadFailed?: boolean, failReason?: string,
 *   score?: {points?: number, accuracy?: number, combo?: number, grade?: string, feverKept?: boolean}, finishAccuracy?: boolean, calories?: number,
 *   board?: {mode: string, difficulty: number, provider: string}, combined?: boolean, run?: any}} ActivityEvent
 * @typedef {{add: (e: ActivityEvent) => Promise<void>, recent: (athleteId: string, sinceIso: string) => Promise<ActivityEvent[]>,
 *   since: (sinceIso: string) => Promise<ActivityEvent[]>, putPopularity: (window: string, rows: any[]) => Promise<void>,
 *   getPopularity: (window: string) => Promise<any[]>, removeEvents?: (athleteId: string, ids: string[]) => Promise<void>,
 *   forgetRunId?: (athleteId: string, completionId: string) => Promise<void>, isRunForgotten?: (athleteId: string, completionId: string) => Promise<boolean>}} ActivityStore
 */

/** @param {any} b @param {string} athleteId @param {() => number} now @returns {ActivityEvent} */
export function normalizeEvent(b, athleteId, now) {
  const bad = (/** @type {string} */ m) => { throw Object.assign(new Error(m), { code: "invalid_request" }); };
  if (!b || typeof b !== "object") bad("body must be an object");
  if (!KINDS.has(b.kind)) bad(`kind must be one of ${[...KINDS].join(", ")}`);
  if (b.kind === "song_play" && typeof b.song !== "string") bad("song_play needs song (provider:id)");
  if (b.kind === "playlist_play" && typeof b.playlist !== "string") bad("playlist_play needs playlist");
  if (b.ratingKey !== undefined && !RATING_KEYS.includes(b.ratingKey)) bad("unknown ratingKey");
  if (b.mode !== undefined && !MODES.has(b.mode)) bad("unknown mode");
  if (b.input !== undefined && !INPUTS.has(b.input)) bad("unknown input");
  const num = (/** @type {any} */ v, /** @type {number} */ max) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined);
  if (b.completionId !== undefined && (typeof b.completionId !== "string" || !/^[A-Za-z0-9_.:-]{1,128}$/.test(b.completionId))) bad("completionId must be a stable 1–128 character workout ID");
  // enm7: combined:<playlist> is the server-built combined finish.
  if (typeof b.completionId === "string" && b.completionId.startsWith("combined:")) bad("completionId combined: is reserved");
  // bfbg.50: a song_play inside a playlist run names that run; the finished playlist_play's
  // completionId is the same id. completionId keeps its per-song meaning (leaderboard dedupe).
  if (b.runId !== undefined && (typeof b.runId !== "string" || !/^[A-Za-z0-9_.:-]{1,128}$/.test(b.runId))) bad("runId must be a stable 1–128 character workout ID");
  if (b.context !== undefined && !["workout", "preview", "test", "replay", "radio"].includes(b.context)) bad("unknown activity context");
  if (b.context === 'radio') {
    if (b.kind !== 'song_play' || !/^beatsaver:[a-f0-9]{1,16}$/i.test(b.song)
      || typeof b.stationId !== 'string' || !/^[a-z0-9-]{1,40}$/.test(b.stationId)
      || (b.stationDate !== undefined && (typeof b.stationDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.stationDate)))
      || !Number.isSafeInteger(b.slot) || b.slot < 0 || !Number.isSafeInteger(b.joinedAtSec) || b.joinedAtSec < 0
      || typeof b.partial !== 'boolean' || b.completed !== !b.partial || (b.completed && b.joinedAtSec !== 0)) bad('invalid radio play');
    if (b.loadFailed === true) {
      if (!b.partial || b.durationSec !== 0 || b.joinedAtSec !== 0 || !b.stationDate
        || !['refused', 'fetch', 'decode', 'version'].includes(b.failReason)) bad('invalid radio failure');
      // A failed load is diagnostic only. Never copy scores, stats or rating sections.
      const at = new Date(now()).toISOString();
      return { athleteId, at, id: `${at}#${Math.random().toString(36).slice(2, 8)}`, schema: ACTIVITY_SCHEMA,
        kind: 'song_play', context: 'radio', song: canonicalSongKey(b.song), stationId: b.stationId,
        stationDate: b.stationDate, slot: b.slot, joinedAtSec: 0, durationSec: 0, partial: true,
        completed: false, loadFailed: true, failReason: b.failReason };
    }
    if (!(num(b.durationSec, 6 * 3600) > 0) || b.failReason !== undefined) bad('invalid radio play');
  }
  const songFinish = b.kind === 'song_play' && (!b.context || b.context === 'workout') && /^(beatsaver|aerobeat):/.test(b.song);
  // enm7: a completed song inside a playlist run sends no partial:false; it keeps its grade too.
  // Ranking still needs body.leaderboard + completionId (leaderboard.record), never these fields.
  const finish = b.completed === true && (b.kind === 'playlist_play' ? b.partial === false : songFinish && b.partial !== true);
  const accuracy = num(b.score?.accuracy, finish || b.context === 'radio' ? 100 : 1e9);
  const feverSec = b.context === 'radio' ? num(b.feverSec, b.durationSec) : undefined;
  const at = new Date(now()).toISOString();
  return {
    athleteId, at, id: `${at}#${Math.random().toString(36).slice(2, 8)}`, schema: ACTIVITY_SCHEMA, kind: b.kind,
    ...(b.song ? { song: canonicalSongKey(String(b.song).slice(0, 80)) } : {}),
    ...(b.playlist ? { playlist: canonicalSongKey(String(b.playlist).slice(0, 80)) } : {}),
    ...(num(b.durationSec, 6 * 3600) !== undefined ? { durationSec: num(b.durationSec, 6 * 3600) } : {}),
    ...(feverSec !== undefined ? { feverSec } : {}),
    ...(typeof b.completed === "boolean" ? { completed: b.completed } : {}),
    ...(b.completionId ? { completionId: b.completionId } : {}),
    // jc61: a partial playlist_play names its run too (it has no completionId), so its Results summary joins the run row.
    ...((b.kind === "song_play" || (b.kind === "playlist_play" && b.partial === true)) && b.runId ? { runId: b.runId } : {}),
    ...(b.context ? { context: b.context } : {}),
    ...(b.context === 'radio' ? { stationId: b.stationId, stationDate: b.stationDate, slot: b.slot, joinedAtSec: b.joinedAtSec } : {}),
    ...(typeof b.partial === "boolean" ? { partial: b.partial } : {}),
    ...(b.mode ? { mode: b.mode } : {}), ...(b.input ? { input: b.input } : {}),
    // Older clients send the chart's display label, not a fixed-mode selection.
    difficulty: typeof b.difficulty === "string" ? b.difficulty.slice(0, 20) : normalizeDifficulty(b.difficulty),
    // Older events accepted arbitrary score.accuracy numbers, not necessarily Results percentages.
    ...(finish && accuracy !== undefined ? { finishAccuracy: true } : {}),
    ...(b.score && typeof b.score === 'object' ? { score: {
      ...(num(b.score.points, 1e9) !== undefined ? { points: b.score.points } : {}),
      ...(num(b.score.combo, 1e9) !== undefined ? { combo: b.score.combo } : {}),
      ...(accuracy !== undefined ? { accuracy } : {}),
      ...(finish && ['E', 'D', 'C', 'B', 'A', 'A+', 'S'].includes(b.score.grade) ? { grade: b.score.grade } : {}),
      ...(finish && typeof b.score.feverKept === 'boolean' ? { feverKept: b.score.feverKept } : {}),
    } } : {}),
    ...(num(b.calories, 10000) !== undefined ? { calories: num(b.calories, 10000) } : {}),
    // v2 (athlete score): per-section results feed the rating on the server.
    ...(RATING_KEYS.includes(b.ratingKey) ? { ratingKey: b.ratingKey } : {}),
    ...(Array.isArray(b.sections) ? { sections: b.sections.slice(0, 64).map((/** @type {any} */ x) => ({ stars: num(x?.stars, 10), notes: num(x?.notes, 10000), s: num(x?.s, 1) }))
      .filter((/** @type {any} */ x) => x.stars !== undefined && x.notes !== undefined && x.s !== undefined) } : {}),
    ...(num(b.punches, 100000) !== undefined ? { punches: num(b.punches, 100000) } : {}),
    // hits: every judged hit (Flow cuts and Boxing punches); punches stays as the Boxing subset.
    ...(num(b.hits, 100000) !== undefined ? { hits: num(b.hits, 100000) } : {}),
    ...(typeof b.region === "string" && /^[A-Z]{2}$/.test(b.region) ? { region: b.region } : {}),
    ...(num(b.accuracy, 100) !== undefined ? { accuracy: num(b.accuracy, 100) } : {}),
    ...(num(b.avgStars, 10) !== undefined ? { avgStars: num(b.avgStars, 10) } : {}),
    ...(b.captureId ? { captureId: String(b.captureId).slice(0, 64) } : {}),
    ...(typeof b.bytes === "number" ? { bytes: num(b.bytes, 20e6) } : {}),
    // enm7: Global board facts of an in-playlist song, for a combined finish; invalid facts are dropped.
    ...(b.kind === "song_play" && validBoard(b.board) ? { board: { mode: b.board.mode, difficulty: b.board.difficulty, provider: b.board.provider } } : {}),
    // bfbg.50 (workout history): a completed playlist may carry its Results summary. jc61: a partial
    // run (ended early or skipped songs) keeps it too; only history reads it, partial still counts nowhere.
    ...(b.kind === "playlist_play" && b.completed === true && b.run && typeof b.run === "object" ? { run: normalizeRun(b.run) } : {}),
  };
}

/** @param {any} b */
const validBoard = (b) => Boolean(b) && typeof b === "object" && ["flow", "boxing"].includes(b.mode) &&
  [1, 2, 3, 4, 5].includes(b.difficulty) && ["aerobeat", "beatsaver"].includes(b.provider);

/** Bounded copy of a finished run's Results summary; invalid fields are dropped, never guessed.
 * @param {any} r */
function normalizeRun(r) {
  const num = (/** @type {any} */ v, /** @type {number} */ max) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined);
  const text = (/** @type {any} */ v, /** @type {number} */ max) => (typeof v === "string" && v.trim() ? v.slice(0, max) : undefined);
  const grade = (/** @type {any} */ v) => (typeof v === "string" && v.length >= 1 && v.length <= 4 ? v : undefined);
  /** @param {Record<string, unknown>} o */
  const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  const songs = Array.isArray(r.songs) ? r.songs.slice(0, 64)
    .filter((/** @type {any} */ s) => s && typeof s.song === "string" && /^[a-z]+:[^\s]{1,80}$/.test(s.song))
    .map((/** @type {any} */ s) => defined({ song: canonicalSongKey(s.song), title: text(s.title, 200), artist: text(s.artist, 200),
      score: num(s.score, 1e9), grade: grade(s.grade), accuracy: num(s.accuracy, 100), hits: num(s.hits, 100000), misses: num(s.misses, 100000) })) : undefined;
  return defined({ title: text(r.title, 200), mode: MODES.has(r.mode) ? r.mode : undefined, input: INPUTS.has(r.input) ? r.input : undefined,
    grade: grade(r.grade), accuracy: num(r.accuracy, 100), feverKept: typeof r.feverKept === "boolean" ? r.feverKept : undefined,
    points: num(r.points, 1e9), durationSec: num(r.durationSec, 6 * 3600), calories: num(r.calories, 10000), songs });
}

/** @param {unknown} key */
export function isPrivateActivityKey(key) {
  return typeof key === "string" && /^(?:for-you-|upload[:-])/i.test(key);
}

/**
 * Nightly popularity: unique athletes per playlist and per song over a window.
 * @param {ActivityEvent[]} events
 */
export function popularity(events) {
  /** @type {Map<string, Set<string>>} */ const pl = new Map(); /** @type {Map<string, Set<string>>} */ const so = new Map();
  for (const e of events) {
    if (e.loadFailed || e.combined === true) continue;
    if (e.playlist && !isPrivateActivityKey(e.playlist)) (pl.get(e.playlist) ?? pl.set(e.playlist, new Set()).get(e.playlist))?.add(e.athleteId);
    if (e.song && !isPrivateActivityKey(e.song)) (so.get(e.song) ?? so.set(e.song, new Set()).get(e.song))?.add(e.athleteId);
  }
  const rank = (/** @type {Map<string, Set<string>>} */ m, /** @type {string} */ kind) => [...m].map(([id, s]) => ({ kind, id, athletes: s.size })).sort((a, b) => b.athletes - a.athletes || a.id.localeCompare(b.id));
  return [...rank(pl, "playlist"), ...rank(so, "song")];
}

/** Daily-stable pseudo-random index (same athlete + day → same pick). @param {string} seed @param {number} n */
function pick(seed, n) { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return Math.abs(h) % n; }

/**
 * The "For You" group: Recommended, Popular, New To You — all chosen from the archive.
 * @param {{archive: any[], events: ActivityEvent[], library: {song: string}[], popular: any[], catalogInfo: (song: string) => {tags?: string[], bpm?: number, artist?: string} | undefined, athleteId: string, day: string}} o
 */
export function forYou({ archive, events, library, popular, catalogInfo, athleteId, day }) {
  const played = new Map(); for (const e of events) if (e.playlist) played.set(e.playlist, e.at > (played.get(e.playlist) ?? "") ? e.at : played.get(e.playlist));
  const cutoff = new Date(Date.parse(`${day}T00:00:00Z`) - 14 * 86_400_000).toISOString();
  const fresh = archive.filter((p) => !played.has(p.id) || played.get(p.id) < cutoff);
  const pool = fresh.length ? fresh : archive;
  const key = (/** @type {any} */ s) => `${s.provider}:${s.provider === "beatsaver" ? String(s.mapId).toLowerCase() : s.mapId}`;

  // Taste profile from library + played songs.
  const tags = new Map(), artists = new Map(); const bpms = [];
  const liked = [...library.map((l) => l.song), ...events.filter((e) => e.song && !e.loadFailed).map((e) => /** @type {string} */ (e.song))];
  for (const s of liked) {
    const i = catalogInfo(s); if (!i) continue;
    for (const t of i.tags ?? []) tags.set(t, (tags.get(t) ?? 0) + 1);
    if (i.artist) artists.set(i.artist.toLowerCase(), (artists.get(i.artist.toLowerCase()) ?? 0) + 1);
    if (i.bpm) bpms.push(i.bpm);
  }
  bpms.sort((a, b) => a - b); const medBpm = bpms.length ? bpms[Math.floor(bpms.length / 2)] : null;
  const score = (/** @type {any} */ p) => {
    let s = 0;
    for (const song of p.songs) {
      const i = catalogInfo(key(song)); if (!i) continue;
      for (const t of i.tags ?? []) s += tags.get(t) ?? 0;
      if (i.artist) s += 2 * (artists.get(i.artist.toLowerCase()) ?? 0);
      if (medBpm && i.bpm) s += Math.max(0, 1 - Math.abs(i.bpm - medBpm) / 40);
    }
    return s / Math.max(1, p.songs.length);
  };

  const popularIds = popular.filter((r) => r.kind === "playlist").map((r) => r.id).filter((id) => pool.some((p) => p.id === id)).slice(0, 25);
  const popularPick = popularIds.length ? pool.find((p) => p.id === popularIds[pick(`${athleteId}${day}`, popularIds.length)])
    : pool[pick(`${athleteId}${day}`, Math.max(1, Math.min(25, pool.length)))] ?? null;
  const hasTaste = tags.size + artists.size + bpms.length > 0;
  const recommended = hasTaste ? [...pool].sort((a, b) => score(b) - score(a) || String(b.date).localeCompare(String(a.date)))[0] ?? null : popularPick ?? null;
  const newToYou = archive.filter((p) => !played.has(p.id)).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] ?? null;
  return {
    name: "For You",
    playlists: [
      { slot: "recommended", title: "Recommended", playlist: recommended ?? null, basis: hasTaste ? "taste" : "popular-fallback" },
      { slot: "popular", title: "Popular", playlist: popularPick ?? null },
      { slot: "new_to_you", title: "New To You", playlist: newToYou },
    ],
  };
}

/**
 * Community totals for a window: athletes, plays, minutes, punches — global, per region,
 * and per playlist (weekly athletes on a playlist for the Playlist detail screen).
 * @param {ActivityEvent[]} events
 */
export const REGION_FLOOR = 50;
export function communityTotals(events) {
  const blank = () => ({ athletes: new Set(), plays: 0, seconds: 0, punches: 0, hits: 0 });
  const global = blank(); /** @type {Map<string, any>} */ const region = new Map(); /** @type {Map<string, any>} */ const playlist = new Map(); /** @type {Map<string, any>} */ const song = new Map();
  const add = (/** @type {any} */ t, /** @type {any} */ e) => { t.athletes.add(e.athleteId); if (e.kind === "song_play") { t.plays++; t.seconds += e.durationSec ?? 0; t.punches += e.punches ?? 0; t.hits += e.hits ?? e.punches ?? 0; } };
  for (const e of events) {
    if (e.loadFailed || e.combined === true) continue;
    if (e.kind !== "song_play" && e.kind !== "playlist_play") continue;
    add(global, e);
    if (e.region) add(region.get(e.region) ?? region.set(e.region, blank()).get(e.region), e);
    if (e.playlist && !isPrivateActivityKey(e.playlist)) add(playlist.get(e.playlist) ?? playlist.set(e.playlist, blank()).get(e.playlist), e);
    if (e.song && e.kind === "song_play" && !isPrivateActivityKey(e.song)) add(song.get(e.song) ?? song.set(e.song, blank()).get(e.song), e);
  }
  const out = (/** @type {any} */ t) => ({ athletes: t.athletes.size, plays: t.plays, minutes: Math.round(t.seconds / 60), punches: t.punches, hits: t.hits });
  // Privacy floor: a country appears only with at least 50 athletes in the window.
  for (const [k, v] of [...region]) if (v.athletes.size < REGION_FLOOR) region.delete(k);
  return { global: out(global), regions: Object.fromEntries([...region].map(([k, v]) => [k, out(v)])), playlists: Object.fromEntries([...playlist].map(([k, v]) => [k, out(v)])), songs: Object.fromEntries([...song].map(([k, v]) => [k, out(v)])) };
}
