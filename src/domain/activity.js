// @ts-check
// Athlete activity profile: one event per thing an athlete does (play a song, play a
// playlist; later workouts, rewards). Built to grow: leaderboards, fitness tracking and
// habit rewards will read the same events. Popularity is its first consumer.
//
// Events are validated here (known kinds, bounded fields) so stored data stays clean.

export const ACTIVITY_SCHEMA = 2;
const KINDS = new Set(["song_play", "playlist_play", "capture"]);
export const RATING_KEYS = ["flow-webcam", "flow-vr", "boxing-webcam", "boxing-vr"];
const MODES = new Set(["flow", "boxing"]);
const INPUTS = new Set(["webcam", "vr", "mouse", "touch", "gamepad", "keyboard"]);

/**
 * @typedef {{athleteId: string, at: string, id: string, schema: number, kind: string, song?: string, playlist?: string,
 *   durationSec?: number, completed?: boolean, mode?: string, input?: string, difficulty?: string,
 *   score?: {points?: number, accuracy?: number, combo?: number}, calories?: number}} ActivityEvent
 * @typedef {{add: (e: ActivityEvent) => Promise<void>, recent: (athleteId: string, sinceIso: string) => Promise<ActivityEvent[]>,
 *   since: (sinceIso: string) => Promise<ActivityEvent[]>, putPopularity: (window: string, rows: any[]) => Promise<void>,
 *   getPopularity: (window: string) => Promise<any[]>}} ActivityStore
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
  const at = new Date(now()).toISOString();
  return {
    athleteId, at, id: `${at}#${Math.random().toString(36).slice(2, 8)}`, schema: ACTIVITY_SCHEMA, kind: b.kind,
    ...(b.song ? { song: String(b.song).slice(0, 80) } : {}),
    ...(b.playlist ? { playlist: String(b.playlist).slice(0, 80) } : {}),
    ...(num(b.durationSec, 6 * 3600) !== undefined ? { durationSec: num(b.durationSec, 6 * 3600) } : {}),
    ...(typeof b.completed === "boolean" ? { completed: b.completed } : {}),
    ...(b.mode ? { mode: b.mode } : {}), ...(b.input ? { input: b.input } : {}),
    ...(typeof b.difficulty === "string" ? { difficulty: b.difficulty.slice(0, 20) } : {}),
    ...(b.score && typeof b.score === "object" ? { score: Object.fromEntries(["points", "accuracy", "combo"].map((k) => [k, num(b.score[k], 1e9)]).filter(([, v]) => v !== undefined)) } : {}),
    ...(num(b.calories, 10000) !== undefined ? { calories: num(b.calories, 10000) } : {}),
    // v2 (athlete score): per-section results feed the rating on the server.
    ...(RATING_KEYS.includes(b.ratingKey) ? { ratingKey: b.ratingKey } : {}),
    ...(Array.isArray(b.sections) ? { sections: b.sections.slice(0, 64).map((/** @type {any} */ x) => ({ stars: num(x?.stars, 10), notes: num(x?.notes, 10000), s: num(x?.s, 1) }))
      .filter((/** @type {any} */ x) => x.stars !== undefined && x.notes !== undefined && x.s !== undefined) } : {}),
    ...(num(b.accuracy, 100) !== undefined ? { accuracy: num(b.accuracy, 100) } : {}),
    ...(num(b.avgStars, 10) !== undefined ? { avgStars: num(b.avgStars, 10) } : {}),
    ...(b.captureId ? { captureId: String(b.captureId).slice(0, 64) } : {}),
    ...(typeof b.bytes === "number" ? { bytes: num(b.bytes, 20e6) } : {}),
  };
}

/**
 * Nightly popularity: unique athletes per playlist and per song over a window.
 * @param {ActivityEvent[]} events
 */
export function popularity(events) {
  /** @type {Map<string, Set<string>>} */ const pl = new Map(); /** @type {Map<string, Set<string>>} */ const so = new Map();
  for (const e of events) {
    if (e.playlist) (pl.get(e.playlist) ?? pl.set(e.playlist, new Set()).get(e.playlist))?.add(e.athleteId);
    if (e.song) (so.get(e.song) ?? so.set(e.song, new Set()).get(e.song))?.add(e.athleteId);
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
  const liked = [...library.map((l) => l.song), ...events.filter((e) => e.song).map((e) => /** @type {string} */ (e.song))];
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
