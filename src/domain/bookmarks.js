// @ts-check
// Account bookmarks (aerobeat-web-ui-8ok2): songs and playlists an athlete saved for later,
// shared by every device they sign in on. Stored in the social store, one partition per
// athlete: pk `bookmarks#<athleteId>`, sk `b#<id>`, data {id, kind, at, song?}.
// Only Get/Put/Delete/Query are used (the API role has no BatchWriteItem), so a merge writes
// one row at a time.
import { BEATSAVER_MAP_ID } from "./activity.js";

export const MAX_BOOKMARKS = 500;
const PK = (/** @type {string} */ a) => `bookmarks#${a}`;
const SK = (/** @type {string} */ id) => `b#${id}`;
// Same character set as activity completion/run IDs, without ':' (a colon means a song key).
const PLAYLIST_ID = /^[A-Za-z0-9_.-]{1,128}$/;
const HASH = /^[0-9a-f]{40}$/;
const COVER_KEYS = ["png", "ktx128", "ktx256", "ktx512"];
const IDENTITY_KEYS = new Set(["provider", "mapId", "versionHash"]);

const bad = (/** @type {string} */ m) => Object.assign(new Error(m), { code: "invalid_request" });

/** Validate and canonicalize a bookmark id: an API playlist id, or `beatsaver:<lowercase mapId>`.
 * @param {unknown} raw @returns {{id: string, kind: "playlist"|"song", mapId?: string}} */
export function parseBookmarkId(raw) {
  if (typeof raw !== "string") throw bad("bookmark id must be a string");
  if (raw.startsWith("beatsaver:")) {
    const mapId = raw.slice(10);
    if (!BEATSAVER_MAP_ID.test(mapId)) throw bad("song bookmarks are beatsaver:<hex mapId>");
    return { id: `beatsaver:${mapId.toLowerCase()}`, kind: "song", mapId: mapId.toLowerCase() };
  }
  // "merge" is the upload route, not a bookmark.
  if (!PLAYLIST_ID.test(raw) || raw === "." || raw === ".." || raw === "merge") throw bad("bookmark id must be a playlist id (1–128 letters, digits, '_', '.', '-') or beatsaver:<hex mapId>");
  return { id: raw, kind: "playlist" };
}

const text = (/** @type {unknown} */ v, /** @type {number} */ max) => typeof v === "string" && v.trim() ? v.slice(0, max) : undefined;
const url = (/** @type {unknown} */ v) => typeof v === "string" && v.length <= 1000 && /^https:\/\/[^\s]+$/.test(v) ? v : undefined;
const num = (/** @type {unknown} */ v, /** @type {number} */ max) => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= max ? v : undefined;

/** Keep only the song's display facts, each bounded. Unknown or invalid fields are dropped.
 * @param {unknown} raw @param {string} mapId */
export function songFacts(raw, mapId) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const s = /** @type {any} */ (raw);
  const versionHash = typeof s.versionHash === "string" && HASH.test(s.versionHash.toLowerCase()) ? s.versionHash.toLowerCase() : undefined;
  let coverVariants;
  if (s.coverVariants && typeof s.coverVariants === "object" && !Array.isArray(s.coverVariants)) {
    const kept = Object.fromEntries(COVER_KEYS.map((k) => [k, url(s.coverVariants[k])]).filter(([, v]) => v));
    if (Object.keys(kept).length) coverVariants = kept;
  }
  const difficulties = Array.isArray(s.beatsaverDifficulties)
    ? s.beatsaverDifficulties.slice(0, 10).filter((d) => (typeof d === "string" && d.trim() && d.length <= 20) || (Number.isInteger(d) && d >= 0 && d <= 10))
    : [];
  const beatsaverDifficulties = difficulties.length ? difficulties : undefined;
  const out = { provider: "beatsaver", mapId, versionHash, name: text(s.name, 200), songName: text(s.songName, 200), artist: text(s.artist, 200),
    mapper: text(s.mapper, 200), seconds: num(s.seconds, 86400), bpm: num(s.bpm, 1000), cover: url(s.cover), coverVariants,
    beatsaverDifficulties, previewUrl: url(s.previewUrl) };
  const kept = Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
  // Nothing displayable survived (identity keys alone are not facts): no facts, so stored
  // ones are not replaced by a bare stub.
  return Object.keys(kept).some((k) => !IDENTITY_KEYS.has(k)) ? kept : undefined;
}

/** @param {any} row */
const view = (row) => ({ id: row.id, kind: row.kind, at: row.at, ...(row.song ? { song: row.song } : {}) });
export const newestFirst = (/** @type {any} */ a, /** @type {any} */ b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id);

/** Rows of one athlete, as stored (account export/removal use the same partition). @param {any} social @param {string} a */
export async function listBookmarkRows(social, a) { return social.query(PK(a), "b#"); }
/** Account deletion: every bookmark row of this athlete. @param {any} social @param {string} a */
export async function forgetBookmarks(social, a) { for (const r of await listBookmarkRows(social, a)) await social.del(PK(a), r.sk); }

/** @param {{social: any, now?: () => number}} options */
export function createBookmarks({ social, now = Date.now }) {
  const list = async (/** @type {string} */ a) => ({ items: (await listBookmarkRows(social, a)).map(view).sort(newestFirst) });
  /** Client `at` (merge only): a valid past instant, else now. @param {unknown} at @param {string} iso */
  const clientAt = (at, iso) => {
    const t = typeof at === "string" ? Date.parse(at) : NaN;
    return Number.isFinite(t) && t >= Date.UTC(2020, 0, 1) && t <= now() ? new Date(t).toISOString() : iso;
  };
  return {
    list,
    /** Account deletion (and the under-13 age step): remove every row. @param {string} a */
    forget: (a) => forgetBookmarks(social, a),
    /** Idempotent add. An existing row keeps its first `at`; supplied song facts replace the old ones.
     * @param {string} a @param {unknown} rawId @param {unknown} body */
    async add(a, rawId, body) {
      const ref = parseBookmarkId(rawId);
      if (body != null && (typeof body !== "object" || Array.isArray(body))) throw bad("body must be an object");
      const song = ref.kind === "song" ? songFacts(/** @type {any} */ (body)?.song, /** @type {string} */ (ref.mapId)) : undefined;
      const existing = await social.get(PK(a), SK(ref.id));
      if (!existing && (await listBookmarkRows(social, a)).length >= MAX_BOOKMARKS) throw bad(`You can keep up to ${MAX_BOOKMARKS} bookmarks. Remove one to add another.`);
      const row = { id: ref.id, kind: ref.kind, at: existing?.at ?? new Date(now()).toISOString(), ...(song ? { song } : existing?.song ? { song: existing.song } : {}) };
      await social.put(PK(a), SK(ref.id), row);
      return view(row);
    },
    /** Always succeeds for a valid id, even when the row is already gone. @param {string} a @param {unknown} rawId */
    async remove(a, rawId) {
      const ref = parseBookmarkId(rawId);
      await social.del(PK(a), SK(ref.id));
      return { removed: true, id: ref.id };
    },
    /** One-time union upload from a device: only adds, never deletes or refreshes. An existing
     * row keeps its song facts (fresh ones come through PUT), takes song facts only when it has
     * none, and moves to the device's time only when that is earlier. Invalid ids are skipped
     * (old local data must not block recovery); exceeding the cap writes nothing.
     * @param {string} a @param {unknown} body */
    async merge(a, body) {
      const input = /** @type {any} */ (body)?.items;
      if (!Array.isArray(input)) throw bad("items must be an array");
      if (input.length > MAX_BOOKMARKS) throw bad(`merge accepts at most ${MAX_BOOKMARKS} items`);
      const iso = new Date(now()).toISOString();
      /** @type {Map<string, any>} */ const rows = new Map((await listBookmarkRows(social, a)).map((r) => [r.id, view(r)]));
      const changed = new Set();
      for (const item of input) {
        let ref;
        try { ref = parseBookmarkId(item?.id); } catch { continue; }
        const song = ref.kind === "song" ? songFacts(item.song, /** @type {string} */ (ref.mapId)) : undefined;
        const at = clientAt(item.at, iso), row = rows.get(ref.id);
        if (!row) { rows.set(ref.id, { id: ref.id, kind: ref.kind, at, ...(song ? { song } : {}) }); changed.add(ref.id); continue; }
        if (at < row.at) { row.at = at; changed.add(ref.id); }
        if (song && !row.song) { row.song = song; changed.add(ref.id); }
      }
      if (rows.size > MAX_BOOKMARKS) throw bad(`You can keep up to ${MAX_BOOKMARKS} bookmarks; this merge would make ${rows.size}. Nothing was added.`);
      for (const id of changed) await social.put(PK(a), SK(id), rows.get(id));
      return list(a);
    },
  };
}
