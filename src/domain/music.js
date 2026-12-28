// @ts-check
// My Music: a paid athlete's private song library, personal playlists and sharing with friends.
// Plan: aerobeat-web-assembly/.plans/2026-12-02-my-music.md.
//
// - Songs are files the athlete uploads (browser -> S3 through a size-locked presigned PUT) or
//   YouTube links fetched by the home-network relay. Both are stored the same way, per athlete:
//   `library-audio/<athlete>/<sha256>.<ext>`, and both are the song `upload:<sha256>`.
// - Charts are cached by hash (provider "upload"), so two athletes with the same file share one
//   chart. `upload-meta/<sha>.json` tells the generator where a copy of the file is.
// - Every new song counts as a pick against the daily new-song cap, like any other first pick.
// - Playlists may be shared with friends of any tier; a friend plays the owner's copy.
// - Tombstone-ready: `takedowns.get("upload", sha)` refuses a removed file, and `forDmca`
//   gives the DMCA module ownersOf / markRemoved / clearRemoved.
//
// Records (social table, pk/sk):
//   ath#<a> / music#<sha>          the library entry
//   ath#<a> / ytreq#<videoId>      a YouTube link waiting for the relay
//   music#<sha> / own#<a>          who owns a copy of this file (reverse index)
//   ath#<a> / mpl#<id>             a personal playlist
//   ath#<friend> / mshare#<owner>#<id>   a playlist shared with this friend
//   ath#<a> / rights               the account-level rights promise

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { getFriendsModeration } from "./friends-moderation.js";
import { checkSongVideo } from "./playlists.js";

export const MUSIC_DEFAULTS = Object.freeze({
  "music.free.maxSongs": 0,
  "music.paid.maxSongs": 500,
  "music.admin.maxSongs": 100_000,
  "music.free.maxBytes": 0,
  "music.paid.maxBytes": 3 * 1024 ** 3,
  "music.admin.maxBytes": 1024 ** 4,
  "music.free.maxPlaylists": 5,
  "music.paid.maxPlaylists": null, // null means unlimited (JSON-safe).
  "music.admin.maxPlaylists": null,
  "music.free.maxShareFriends": 0,
  "music.paid.maxShareFriends": 25,
  "music.admin.maxShareFriends": 100,
  "music.maxPlaylistSongs": 100,
  "music.maxFileBytes": 64 * 1024 * 1024,
});

export const AUDIO_EXTS = ["mp3", "m4a", "ogg", "flac", "wav", "webm"];
const MAGIC = /** @type {Record<string, (b: Uint8Array) => boolean>} */ ({
  ogg: (b) => b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53,
  mp3: (b) => (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0),
  wav: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46,
  flac: (b) => b[0] === 0x66 && b[1] === 0x4c && b[2] === 0x61 && b[3] === 0x43,
  m4a: (b) => b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70,
  webm: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
});
/** The audio format of some bytes, or null. @param {Uint8Array} b */
export const sniffAudio = (b) => AUDIO_EXTS.find((e) => MAGIC[e](b)) ?? null;

const UPLOAD_WINDOW_MS = 3_600_000; // presigned PUT lifetime; an unfinished upload frees its slot after this
const err = (/** @type {string} */ code, /** @type {string} */ m) => Object.assign(new Error(m), { code });
const bad = (/** @type {string} */ m) => { throw err("invalid_request", m); };
const sha256 = (/** @type {Uint8Array} */ b) => createHash("sha256").update(b).digest("hex");
const P = (/** @type {string} */ a) => `ath#${a}`;
const clean = (/** @type {unknown} */ s, n = 200) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const songKeyOf = (/** @type {{provider: string, mapId: string}} */ s) => `${s.provider}:${s.provider === "beatsaver" ? String(s.mapId).toLowerCase() : s.mapId}`;
const ytId = (/** @type {string} */ u) => (String(u).match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([A-Za-z0-9_-]{11})/) ?? String(u).match(/^([A-Za-z0-9_-]{11})$/))?.[1] ?? null;

/**
 * @param {{
 *   social: import("./friend-graph.js").SocialItems,
 *   blobs: {get: (k: string) => Promise<Uint8Array | null>, put: (k: string, b: Uint8Array) => Promise<unknown>, has: (k: string) => Promise<boolean>, delete: (k: string) => Promise<void>},
 *   files: {presignPut: (key: string, bytes: number) => Promise<string>, presignGet: (key: string) => Promise<string>},
 *   pipeline: {submit: Function, jobStatus: Function},
 *   picks: {has: (a: string, s: string) => Promise<boolean>, add: (a: string, s: string, via: string) => Promise<boolean>, countedToday: (a: string) => Promise<number>},
 *   settings?: {all: () => Promise<Record<string, unknown>>},
 *   takedowns?: {get: (provider: string, mapId: string) => Promise<unknown>},
 *   isKnownPublicSong?: (ref: {provider: string, mapId: string}) => Promise<boolean>,
 *   onQueued?: () => Promise<unknown>,
 *   now?: () => number,
 * }} o
 */
export function createMusic({ social, blobs, files, pipeline, picks, settings, takedowns, isKnownPublicSong, onQueued, now = Date.now }) {
  // A stored null (or other non-number) falls back to the default rather than meaning 0.
  const conf = async () => { const c = /** @type {Record<string, any>} */ ({ ...MUSIC_DEFAULTS, ...(settings ? await settings.all() : {}) }); for (const k of Object.keys(MUSIC_DEFAULTS)) if (typeof c[k] !== "number") c[k] = /** @type {any} */ (MUSIC_DEFAULTS)[k]; return c; };
  const limitsFor = async (/** @type {string} */ tier) => {
    const c = await conf();
    const t = ["free", "paid", "admin"].includes(tier) ? tier : "free";
    // Playlist count is the current product entitlement, not a legacy settings cap.
    return { maxSongs: Number(c[`music.${t}.maxSongs`]), maxBytes: Number(c[`music.${t}.maxBytes`]), maxPlaylists: t === "free" ? 5 : null,
      maxShareFriends: Number(c[`music.${t}.maxShareFriends`]), maxPlaylistSongs: Number(c["music.maxPlaylistSongs"]), maxFileBytes: Number(c["music.maxFileBytes"]),
      dailyNewSongs: Number(c[`tiers.${t}.dailyNewSongs`] ?? 0) };
  };
  const iso = () => new Date(now()).toISOString();
  const songs = async (/** @type {string} */ a) => social.query(P(a), "music#");
  const entry = async (/** @type {string} */ a, /** @type {string} */ sha) => social.get(P(a), `music#${sha}`);
  const putEntry = (/** @type {string} */ a, /** @type {any} */ e) => { const { sk: _sk, ...d } = e; return social.put(P(a), `music#${e.sha}`, d); };
  const isTombstoned = async (/** @type {string} */ provider, /** @type {string} */ id) => Boolean(takedowns && (await takedowns.get(provider, id)));

  /** Songs and bytes in use (pending YouTube links count as a song; removed songs don't). @param {string} a */
  async function usage(a) {
    const list = (await songs(a)).filter((s) => !s.removed && !s.retainedObjectKey && s.state !== "missing" && !(s.state === "uploading" && now() - Date.parse(s.addedAt) > UPLOAD_WINDOW_MS));
    const pending = await social.query(P(a), "ytreq#");
    return { songs: list.length + pending.filter((p) => p.state !== "failed").length, bytes: list.reduce((n, s) => n + Number(s.bytes ?? 0), 0) };
  }

  /** Paid-only, attested, within limits, not struck out. @param {string} a @param {string} tier @param {any} body @param {number} bytes @param {any} [dmca] */
  async function admit(a, tier, body, bytes, dmca) {
    const lim = await limitsFor(tier);
    if (lim.maxSongs <= 0) throw err("forbidden_tier", "My Music is part of AeroBeat Premium.");
    if (body?.attest !== true) bad("Tick \"I have the rights to upload this\" to add a song.");
    if (dmca?.uploadsAllowed) {
      const v = await dmca.uploadsAllowed(a);
      if (!v.allowed) throw err("uploads_disabled", "Uploads are turned off for this account after repeated copyright notices.");
    }
    const u = await usage(a);
    if (u.songs >= lim.maxSongs) throw err("quota_exhausted", `Your library is full (${lim.maxSongs} songs). Remove a song to add another.`);
    if (bytes && u.bytes + bytes > lim.maxBytes) throw err("quota_exhausted", "Your library is out of space. Remove a song to add another.");
    if (lim.dailyNewSongs <= 0 || (await picks.countedToday(a)) >= lim.dailyNewSongs) throw err("quota_exhausted", `You have added ${lim.dailyNewSongs} new songs today. Try again tomorrow.`);
    return lim;
  }

  /** Queue chart generation for a stored file and record the state. @param {string} a @param {any} e @param {number} priority */
  async function generate(a, e, priority) {
    const song = `upload:${e.sha}`;
    if (!(await picks.has(a, song))) await picks.add(a, song, "pick");
    let next;
    try {
      const s = await pipeline.submit({ provider: "upload", mapId: e.sha }, {}, { priority });
      next = s.state === "done" ? { state: "ready" } : s.state === "failed" ? { state: "failed", error: "generation failed" } : { state: "generating", jobId: s.jobId };
      if (s.state === "queued" && onQueued) await onQueued().catch(() => {});
    } catch (x) { next = { state: "failed", error: /** @type {Error} */ (x).message }; }
    const out = { ...e, ...next, ...(next.state !== "failed" ? { error: undefined } : {}) };
    if (out.state !== "generating") delete out.jobId;
    if (out.error === undefined) delete out.error;
    if (!out.songId) out.songId = await scoreId(a, out);
    await putEntry(a, out);
    return out;
  }

  /** Write the generator's pointer to a copy of this file. @param {any} e */
  const writeMeta = (e) => blobs.put(`upload-meta/${e.sha}.json`, new TextEncoder().encode(JSON.stringify({ title: e.title, artist: e.artist, ext: e.ext, objectKey: e.objectKey, bytes: e.bytes })));

  /** Bring states up to date: finished jobs, stale uploads, relayed YouTube links. @param {string} a @param {string} tier @param {number} priority */
  async function refresh(a, tier, priority) {
    let checks = 0;
    for (const s of await songs(a)) {
      if (s.removed || s.retainedObjectKey) continue;
      if (s.state === "uploading" && !s.removed && now() - Date.parse(s.addedAt) > UPLOAD_WINDOW_MS) {
        await blobs.delete(s.objectKey).catch(() => {});
        await social.del(P(a), `music#${s.sha}`); await social.del(`music#${s.sha}`, `own#${a}`);
      } else if (s.state === "generating" && s.jobId && checks++ < 20) {
        const st = await pipeline.jobStatus(s.jobId).catch(() => null);
        if (st?.state === "done") await putEntry(a, { ...s, state: "ready", jobId: undefined });
        else if (st?.state === "failed") await putEntry(a, { ...s, state: "failed", error: String(st.error ?? "generation failed").slice(0, 200) });
      }
    }
    for (const r of await social.query(P(a), "ytreq#")) if (r.state !== "failed") await finishYouTube(a, tier, r, priority);
  }

  /** A relayed YouTube link becomes a library song. @param {string} a @param {string} tier @param {any} r @param {number} priority */
  async function finishYouTube(a, tier, r, priority) {
    const raw = await blobs.get(`relay-audio/${r.videoId}/meta.json`);
    if (!raw) {
      if (!(await blobs.has(`relay-requests/${r.videoId}.json`))) await blobs.put(`relay-requests/${r.videoId}.json`, new TextEncoder().encode(JSON.stringify({ id: r.videoId, requestedAt: iso() })));
      return null;
    }
    const m = JSON.parse(new TextDecoder().decode(raw));
    const fail = async (/** @type {string} */ why) => { const { sk: _s, ...d } = r; await social.put(P(a), `ytreq#${r.videoId}`, { ...d, state: "failed", error: why }); return null; };
    if (m.error) return fail(String(m.error.message ?? "This YouTube video can't be used.").slice(0, 200));
    const bytes = await blobs.get(`relay-audio/${r.videoId}/${m.file}`);
    if (!bytes) return fail("The fetched audio expired; add the link again.");
    const sha = sha256(bytes);
    const ext = AUDIO_EXTS.includes(String(m.file).split(".").pop() ?? "") ? String(m.file).split(".").pop() : sniffAudio(bytes) ?? "webm";
    if (await isTombstoned("upload", sha)) return fail("Removed after a copyright notice.");
    const have = await entry(a, sha);
    if (have?.removed || have?.retainedObjectKey) return fail("Removed after a copyright notice.");
    if (have && !have.removed && have.state !== "missing") { await social.del(P(a), `ytreq#${r.videoId}`); return have; }
    // The size is known only now (the link was admitted with 0 bytes): check it before keeping a copy.
    const lim = await limitsFor(tier);
    if (bytes.byteLength > lim.maxFileBytes) return fail(`This song is too big (over ${Math.floor(lim.maxFileBytes / 1024 / 1024)} MB).`);
    if ((await usage(a)).bytes + bytes.byteLength > lim.maxBytes) return fail("Your library is out of space. Remove a song to add another.");
    await social.del(P(a), `ytreq#${r.videoId}`);
    const e = { sha, song: `upload:${sha}`, title: clean(r.title || m.title) || "YouTube song", artist: clean(r.artist || m.uploader), ext, bytes: bytes.byteLength,
      objectKey: `library-audio/${a}/${sha}.${ext}`, source: "youtube", youtubeId: r.videoId, attestedAt: r.attestedAt, addedAt: iso(), state: "generating" };
    await blobs.put(e.objectKey, bytes);
    await writeMeta(e);
    await social.put(`music#${sha}`, `own#${a}`, { addedAt: e.addedAt });
    return generate(a, e, priority);
  }

  /** The athlete's own playlists. @param {string} a */
  const playlists = async (a) => (await social.query(P(a), "mpl#")).map(({ sk: _s, ...p }) => p);
  const getPlaylist = async (/** @type {string} */ a, /** @type {string} */ id) => social.get(P(a), `mpl#${id}`);
  const friends = async (/** @type {string} */ a, /** @type {string} */ b) => Boolean(await social.get(P(a), `friend#${b}`));
  // Legacy entries also need a stable ID without rewriting their current job or removal state.
  const scoreClaim = (/** @type {string} */ owner, /** @type {any} */ e) => `upload-id#${owner}#${e.sha}#${e.addedAt}`;
  /** @param {string} owner @param {any} e */
  async function scoreId(owner, e) {
    if (e.songId) return e.songId;
    const key = scoreClaim(owner, e);
    const proposed = `upload-${randomUUID()}`;
    const id = await social.claim(key, proposed) ? proposed : await social.owner(key);
    if (!id) throw err('input_stale', 'Song was removed.');
    await social.put(`score#${id}`, 'upload', { owner, sha: e.sha, addedAt: e.addedAt });
    return id;
  }
  const includesUpload = (/** @type {any} */ p, /** @type {string} */ sha) => p.songs.some((/** @type {any} */ s) => s.provider === 'upload' && s.mapId === sha);
  /** @param {string} id @param {string|null} viewer */
  async function uploadAccess(id, viewer) {
    const ref = await social.get(`score#${id}`, 'upload');
    if (!ref) return null;
    const { owner, sha } = ref;
    const e = await entry(owner, sha);
    if (!e || e.state !== 'ready' || e.removed || e.retainedObjectKey || e.addedAt !== ref.addedAt ||
        (e.songId ?? await social.owner(scoreClaim(owner, e))) !== id || await isTombstoned('upload', sha) ||
        (e.youtubeId && await isTombstoned('youtube', e.youtubeId))) return null;
    // Normal score consent applies only after the viewer has access to the song.
    if (viewer === owner) return 'public';
    const containing = (await playlists(owner)).filter(p => includesUpload(p, sha));
    if (containing.some(p => p.visibility === 'public')) return 'public';
    if (!viewer) return null;
    for (const p of containing) {
      if (p.shares?.includes(viewer) && await friends(viewer, owner) && await social.get(P(viewer), `mshare#${owner}#${p.id}`)) return 'public';
      if (p.visibility === 'unlisted') {
        const link = await social.get(P(viewer), `mlink#${owner}#${p.id}`);
        if (link?.visibility === 'unlisted' && link.updatedAt === p.updatedAt) return 'public';
      }
    }
    return null;
  }
  // Filter read views, not stored membership: put-back keeps the original order.
  const visiblePlaylist = async (/** @type {any} */ p) => {
    const visible = [];
    for (const s of p.songs ?? []) {
      if (await isTombstoned(s.provider, s.mapId)) continue;
      if (s.provider === "upload") {
        const e = await entry(p.owner, s.mapId);
        if (!e || e.removed || e.retainedObjectKey || ["uploading", "missing"].includes(e.state)) continue;
        visible.push({ ...s, songId: await scoreId(p.owner, e), title: e.title, artist: e.artist, visibility: p.visibility ?? 'private' });
      } else visible.push(s);
    }
    return { ...p, visibility: p.visibility ?? "private", songs: visible };
  };

  const linked = (/** @type {any} */ p) => p?.visibility === "public" || p?.visibility === "unlisted";
  const directory = "music#public";
  /** @param {any} p @param {any} lim @param {any} [previous] */
  async function savePlaylist(p, lim, previous) {
    if (!linked(p) && p.visibility !== "private") bad("visibility must be private, unlisted or public");
    if (linked(p)) {
      if (lim.maxShareFriends <= 0 || (await getFriendsModeration(social, p.owner)).restricted) throw err("forbidden_tier", "Playlist sharing is unavailable.");
      if (p.songs.some((/** @type {any} */ s) => !["upload", "beatsaver"].includes(s.provider))) bad("Only uploads and BeatSaver songs can be linked.");
    }
    const key = `mpl#${p.owner}#${p.id}`;
    // Index only pointers. Every read rechecks the owner's current record.
    if (p.visibility === "public") await social.put(directory, key, { owner: p.owner, id: p.id });
    await social.put(P(p.owner), `mpl#${p.id}`, p);
    if (previous?.visibility === "public" && p.visibility !== "public") await social.del(directory, key);
    return visiblePlaylist(p);
  }

  /** @param {string} a @param {string} song */
  async function playbackOwner(a, song) {
    for (const p of await sharedWith(a)) if (p.songs.some((/** @type {any} */ s) => songKeyOf(s) === song)) return p.owner;
    for (const link of await social.query(P(a), "mlink#")) {
      const p = await getPlaylist(link.owner, link.id);
      if (!linked(p) || p.visibility !== link.visibility || p.updatedAt !== link.updatedAt) continue;
      if (p.songs.some((/** @type {any} */ s) => songKeyOf(s) === song) &&
          (await visiblePlaylist(p)).songs.some(s => songKeyOf(s) === song)) return p.owner;
    }
    return null;
  }

  /** Playlists shared with this athlete, still valid (the owner is still a friend). @param {string} a */
  async function sharedWith(a) {
    const out = [];
    for (const s of await social.query(P(a), "mshare#")) {
      const [, owner, id] = String(s.sk).split("#");
      const p = await getPlaylist(owner, id);
      if (!p || !(p.shares ?? []).includes(a) || !(await friends(a, owner))) continue;
      out.push({ ...await visiblePlaylist(p), shares: undefined, ownerHandle: s.ownerHandle ?? null });
    }
    return out;
  }

  /** Own uploads, existing picks, or validated known-public BeatSaver references. @param {string} a @param {any[]} list @param {number} max */
  async function checkSongs(a, list, max) {
    if (!Array.isArray(list)) bad("songs must be a list of {provider, mapId}");
    if (list.length > max) throw err("quota_exhausted", `A playlist holds up to ${max} songs.`);
    const out = [];
    for (const s of list) {
      const ref = { provider: String(s?.provider ?? ""), mapId: String(s?.mapId ?? "") };
      if (!ref.provider || !ref.mapId) bad("each song needs provider and mapId");
      if (ref.provider === "beatsaver") ref.mapId = ref.mapId.toLowerCase();
      if (await isTombstoned(ref.provider, ref.mapId)) throw err("taken_down", "Removed after a copyright notice.");
      if (ref.provider === "upload") {
        const e = await entry(a, ref.mapId);
        if (!e || e.removed || e.retainedObjectKey) bad(`song ${ref.mapId.slice(0, 12)} is not in your library`);
      } else if (!(await picks.has(a, songKeyOf(ref)))) {
        // This callback reads existing public catalog/cache state only. It must not
        // fetch, pick, charge or generate; private/shared identities never enter it.
        const knownPublic = ref.provider === "beatsaver" && /^[0-9a-f]+$/.test(ref.mapId)
          && isKnownPublicSong && await isKnownPublicSong(ref) === true;
        if (!knownPublic) bad(`add ${songKeyOf(ref)} to your library first`);
      }
      checkSongVideo(s.video);
      out.push(s.video === undefined ? ref : { ...ref, video: s.video });
    }
    return out;
  }

  /** Drop a song from every playlist of this athlete. @param {string} a @param {string} song */
  async function dropFromPlaylists(a, song) {
    const touched = [];
    for (const p of await playlists(a)) {
      const songsLeft = (p.songs ?? []).filter((/** @type {any} */ s) => songKeyOf(s) !== song);
      if (songsLeft.length === (p.songs ?? []).length) continue;
      await social.put(P(a), `mpl#${p.id}`, { ...p, songs: songsLeft, updatedAt: iso() });
      touched.push(p);
    }
    return touched;
  }

  /** @param {string} a @param {any} s @param {any[]} [owned] */
  async function publicSong(a, s, owned) {
    const matches = (owned ?? await playlists(a)).filter(p => includesUpload(p, s.sha));
    const visibility = matches.some(p => p.visibility === 'public') ? 'public' : matches.some(linked) ? 'unlisted' : 'private';
    return { songId: await scoreId(a, s), visibility, sha: s.sha, song: s.song, provider: "upload", mapId: s.sha, title: s.title, artist: s.artist, bytes: s.bytes, source: s.source,
    ...(s.youtubeId ? { youtubeId: s.youtubeId } : {}), state: s.removed || s.retainedObjectKey ? "removed" : s.state, ...(s.error ? { error: s.error } : {}), addedAt: s.addedAt, attestedAt: s.attestedAt, ...(s.removed ? { removed: s.removed } : {}) };
  }

  return {
    limitsFor, uploadAccess,

    /** PUT /v1/me/rights. @param {string} a */
    async acceptRights(a) { const at = iso(); await social.put(P(a), "rights", { at }); return { rightsAcceptedAt: at }; },
    /** @param {string} a */
    async rightsAcceptedAt(a) { return (await social.get(P(a), "rights"))?.at ?? null; },

    /** GET /v1/music. @param {string} a @param {string} tier @param {number} priority */
    async view(a, tier, priority) {
      if (tier !== "free") await refresh(a, tier, priority);
      const lim = await limitsFor(tier);
      const list = (await songs(a)).filter((s) => s.state !== "uploading" || s.removed);
      const pending = (await social.query(P(a), "ytreq#")).map((r) => ({ youtubeId: r.videoId, title: r.title || null, state: r.state === "failed" ? "failed" : "fetching", ...(r.error ? { error: r.error } : {}), addedAt: r.requestedAt }));
      const owned = await playlists(a);
      const library = await Promise.all(list.map(s => publicSong(a, s, owned)));
      return { tier, limits: lim, usage: await usage(a), rightsAcceptedAt: await this.rightsAcceptedAt(a), canEditSongDetails: true,
        songs: [...library, ...pending].sort((x, y) => String(y.addedAt).localeCompare(String(x.addedAt))),
        playlists: await Promise.all(owned.map(visiblePlaylist)), sharedWithMe: await sharedWith(a) };
    },

    /** POST /v1/music/uploads {sha256, bytes, ext, title, artist, attest}. @param {string} a @param {string} tier @param {any} body @param {any} [dmca] */
    async startUpload(a, tier, body, dmca) {
      const sha = String(body?.sha256 ?? "").toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(sha)) bad("sha256 must be the file's SHA-256 (64 hex characters)");
      const ext = String(body?.ext ?? "").toLowerCase().replace(/^\./, "");
      if (!AUDIO_EXTS.includes(ext)) bad(`the file must be one of ${AUDIO_EXTS.join(", ")}`);
      const bytes = Number(body?.bytes);
      const max = (await limitsFor(tier)).maxFileBytes;
      if (!Number.isInteger(bytes) || bytes <= 0 || bytes > max) bad(`bytes (the exact file size) is required, up to ${max / 1024 / 1024} MB`);
      if (await isTombstoned("upload", sha)) throw err("taken_down", "This song was removed after a copyright notice and can't be uploaded.");
      const have = await entry(a, sha);
      if (have?.removed || have?.retainedObjectKey) throw err("taken_down", "Removed after a copyright notice.");
      if (have && !have.removed && have.state !== "missing" && have.state !== "uploading") throw err("input_stale", "This song is already in your library.");
      await admit(a, tier, body, bytes, dmca);
      const e = { sha, song: `upload:${sha}`, title: clean(body.title) || "Uploaded song", artist: clean(body.artist), ext, bytes, objectKey: `library-audio/${a}/${sha}.${ext}`,
        source: "file", attestedAt: iso(), addedAt: iso(), state: "uploading" };
      await putEntry(a, e);
      await social.put(`music#${sha}`, `own#${a}`, { addedAt: e.addedAt });
      return { sha, uploadUrl: await files.presignPut(e.objectKey, bytes), method: "PUT", headers: { "content-type": "application/octet-stream" }, expiresIn: UPLOAD_WINDOW_MS / 1000, bytes };
    },

    /** POST /v1/music/uploads/:sha/complete: check the stored file, then make its maps. @param {string} a @param {string} sha @param {number} priority */
    async completeUpload(a, sha, priority) {
      const e = await entry(a, String(sha).toLowerCase());
      if (!e) throw err("provider_not_found", "no upload in progress for that file");
      if (e.removed || e.retainedObjectKey || await isTombstoned("upload", e.sha)) throw err("taken_down", "Removed after a copyright notice.");
      if (e.state !== "uploading") return publicSong(a, e);
      const bytes = await blobs.get(e.objectKey);
      if (!bytes) throw err("provider_not_found", "the file has not arrived yet; upload it to uploadUrl first");
      const fail = async (/** @type {string} */ m) => { await blobs.delete(e.objectKey).catch(() => {}); await social.del(P(a), `music#${e.sha}`); await social.del(`music#${e.sha}`, `own#${a}`); return bad(m); };
      if (bytes.byteLength !== e.bytes || sha256(bytes) !== e.sha) return fail("the uploaded file does not match its SHA-256; try again");
      if (!sniffAudio(bytes)) return fail("that file is not a recognised audio file");
      await writeMeta(e);
      return publicSong(a, await generate(a, { ...e, state: "generating" }, priority));
    },

    /** POST /v1/music/youtube {url, title?, artist?, attest}. @param {string} a @param {string} tier @param {any} body @param {number} priority @param {any} [dmca] */
    async addYouTube(a, tier, body, priority, dmca) {
      const videoId = ytId(String(body?.url ?? ""));
      if (!videoId) bad("paste a YouTube video link");
      if (await isTombstoned("youtube", videoId)) throw err("taken_down", "This song was removed after a copyright notice.");
      for (const s of await songs(a)) if (s.youtubeId === videoId && !s.removed) throw err("input_stale", "This song is already in your library.");
      if (await social.get(P(a), `ytreq#${videoId}`)) throw err("input_stale", "This link is already being fetched.");
      await admit(a, tier, body, 0, dmca);
      const r = { videoId, title: clean(body.title), artist: clean(body.artist), attestedAt: iso(), requestedAt: iso(), state: "fetching" };
      await social.put(P(a), `ytreq#${videoId}`, r);
      const done = await finishYouTube(a, tier, r, priority);
      return done ? publicSong(a, done) : { youtubeId: videoId, state: "fetching" };
    },

    /** POST /v1/music/:sha/retry: make the maps again after a failure (no new daily slot). @param {string} a @param {string} sha @param {number} priority */
    async retry(a, sha, priority) {
      const e = await entry(a, String(sha).toLowerCase());
      if (!e || e.removed || e.retainedObjectKey) throw err("provider_not_found", "that song is not in your library");
      if (await isTombstoned("upload", e.sha)) throw err("taken_down", "Removed after a copyright notice.");
      if (e.state !== "failed") return publicSong(a, e);
      if (!(await blobs.has(e.objectKey))) throw err("audio_unavailable", "The file is missing; remove the song and add it again.");
      await writeMeta(e);
      return publicSong(a, await generate(a, { ...e, state: "generating", error: undefined }, priority));
    },

    /** PUT /v1/music/:sha {title, artist}: rename this athlete's own copy. No quota; charts are unchanged. @param {string} a @param {string} sha @param {any} body */
    async editSong(a, sha, body) {
      const e = await entry(a, String(sha).toLowerCase());
      if (!e || e.removed || e.retainedObjectKey || e.state === "uploading" || e.state === "missing") throw err("provider_not_found", "that song is not in your library");
      if (typeof body?.title !== "string") bad("title is required");
      if (body.artist !== undefined && typeof body.artist !== "string") bad("artist must be text");
      const tidy = (/** @type {string} */ v) => v.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
      const title = tidy(body.title), artist = body.artist === undefined ? String(e.artist ?? "") : tidy(body.artist);
      if (!title || title.length > 128) bad("title must be 1 to 128 characters");
      if (artist.length > 128) bad("artist must be at most 128 characters");
      await putEntry(a, { ...e, title, artist });
      return { sha: e.sha, title, artist };
    },

    /** DELETE /v1/music/:sha (or a pending YouTube id). @param {string} a @param {string} id */
    async remove(a, id) {
      if (await social.get(P(a), `ytreq#${id}`)) { await social.del(P(a), `ytreq#${id}`); return { removed: id }; }
      const e = await entry(a, String(id).toLowerCase());
      if (!e) throw err("provider_not_found", "that song is not in your library");
      await blobs.delete(e.objectKey).catch(() => {});
      await social.del(P(a), `music#${e.sha}`);
      await social.del(`music#${e.sha}`, `own#${a}`);
      const idKey = scoreClaim(a, e);
      const songId = e.songId ?? await social.owner(idKey);
      if (songId) {
        await social.del(`score#${songId}`, 'upload');
        await social.release(idKey);
      }
      await dropFromPlaylists(a, `upload:${e.sha}`);
      // Keep the generator's pointer on a copy that still exists (charts stay resolvable).
      for (const o of await social.query(`music#${e.sha}`, "own#")) {
        const other = await entry(String(o.sk).slice(4), e.sha);
        if (other && !other.removed && other.state !== "uploading" && other.state !== "missing") { await writeMeta(other); break; }
      }
      return { removed: e.sha };
    },

    /** POST /v1/music/playlists {title, songs}. @param {string} a @param {string} tier @param {any} body */
    async createPlaylist(a, tier, body) {
      const lim = await limitsFor(tier);
      if (lim.maxPlaylists !== null && (await playlists(a)).length >= lim.maxPlaylists) throw err("quota_exhausted", `You can keep up to ${lim.maxPlaylists} playlists.`);
      const title = clean(body?.title, 60);
      if (!title) bad("a playlist needs a title");
      const p = { id: randomBytes(16).toString("hex"), owner: a, title, visibility: body.visibility === undefined ? "private" : body.visibility, songs: await checkSongs(a, body?.songs ?? [], lim.maxPlaylistSongs), shares: [], createdAt: iso(), updatedAt: iso() };
      return savePlaylist(p, lim);
    },

    /** PUT /v1/music/playlists/:id {title?, songs?}. @param {string} a @param {string} tier @param {string} id @param {any} body */
    async updatePlaylist(a, tier, id, body) {
      const lim = await limitsFor(tier);
      const p = await getPlaylist(a, id);
      if (!p) throw err("provider_not_found", "no such playlist");
      const next = { ...p, updatedAt: iso() };
      if (body?.title !== undefined) { next.title = clean(body.title, 60); if (!next.title) bad("a playlist needs a title"); }
      if (body?.songs !== undefined) next.songs = await checkSongs(a, body.songs, lim.maxPlaylistSongs);
      next.visibility = body?.visibility === undefined ? p.visibility ?? "private" : body.visibility;
      return savePlaylist(next, lim, p);
    },

    /** DELETE /v1/music/playlists/:id. @param {string} a @param {string} id */
    async deletePlaylist(a, id) {
      const p = await getPlaylist(a, id);
      if (!p) throw err("provider_not_found", "no such playlist");
      for (const f of p.shares ?? []) await social.del(P(f), `mshare#${a}#${id}`);
      await social.del(P(a), `mpl#${id}`);
      if (p.visibility === "public") await social.del(directory, `mpl#${a}#${id}`);
      return { deleted: id };
    },

    /** PUT /v1/music/playlists/:id/shares {friends}. Friends only; at most maxShareFriends. @param {string} a @param {string} tier @param {string} id @param {any} body @param {string | null} [ownerHandle] */
    async setShares(a, tier, id, body, ownerHandle = null) {
      const lim = await limitsFor(tier);
      if (lim.maxShareFriends <= 0) throw err("forbidden_tier", "Sharing playlists is part of AeroBeat Premium.");
      const p = await getPlaylist(a, id);
      if (!p) throw err("provider_not_found", "no such playlist");
      if (!Array.isArray(body?.friends)) bad("friends must be a list of athlete ids");
      const want = [...new Set(body.friends.map(String))];
      if (want.length > lim.maxShareFriends) throw err("quota_exhausted", `A playlist can be shared with up to ${lim.maxShareFriends} friends.`);
      for (const f of want) if (!(await friends(a, f))) bad("you can only share with friends");
      const before = new Set(p.shares ?? []);
      const added = want.filter((f) => !before.has(f));
      if (added.length && (await getFriendsModeration(social, a)).restricted) throw err("forbidden_tier", "New Friends shares are restricted after three confirmed moderation strikes.");
      for (const f of before) if (!want.includes(f)) await social.del(P(f), `mshare#${a}#${id}`);
      for (const f of added) await social.put(P(f), `mshare#${a}#${id}`, { at: iso(), ownerHandle });
      const next = { ...p, shares: want, updatedAt: iso() };
      await social.put(P(a), `mpl#${id}`, next);
      return { playlist: await visiblePlaylist(next), added };
    },

    async discover() {
      const out = [];
      for (const { owner, id } of await social.query(directory, "mpl#")) {
        const p = await getPlaylist(owner, id);
        if (p?.visibility === "public") out.push({ ...await visiblePlaylist(p), shares: undefined });
      }
      return { playlists: out };
    },

    /** GET /v1/music/shared/:owner/:id. @param {string} a @param {string} owner @param {string} id */
    async shared(a, owner, id) {
      const p = await getPlaylist(owner, id);
      if (linked(p)) {
        await social.put(P(a), `mlink#${owner}#${id}`, { owner, id, visibility: p.visibility, updatedAt: p.updatedAt }, Math.floor(now() / 1000) + 3600);
      } else if (!p || !(p.shares ?? []).includes(a) || !(await friends(a, owner)) || !(await social.get(P(a), `mshare#${owner}#${id}`))) {
        throw err("provider_not_found", "no such shared playlist");
      }
      return { ...await visiblePlaylist(p), shares: undefined };
    },

    /** @param {string} a @param {string} song */
    async sharedHas(a, song) {
      return Boolean(await playbackOwner(a, song));
    },

    /** A short-lived URL for this athlete's copy, or a sharing friend's copy. @param {string} a @param {string} sha */
    async audioUrl(a, sha) {
      if (await isTombstoned("upload", sha)) throw err("taken_down", "Removed after a copyright notice.");
      const own = await entry(a, sha);
      if (own && !own.removed && !own.retainedObjectKey && own.state !== "uploading" && own.state !== "missing") return files.presignGet(own.objectKey);
      const owner = await playbackOwner(a, `upload:${sha}`);
      if (owner) {
        const o = await entry(owner, sha);
        if (o && !o.removed && !o.retainedObjectKey && o.state !== "uploading" && o.state !== "missing") return files.presignGet(o.objectKey);
      }
      if (own?.removed || own?.retainedObjectKey) throw err("taken_down", "Removed after a copyright notice.");
      throw err("forbidden_tier", "Only athletes with this song in their library, or in a playlist a friend shared with them, can play it.");
    },

    /** The DMCA module's view (agreed with the DMCA Lead, 2026-12-02). */
    forDmca: {
      /** @param {string} sha */
      async ownersOf(sha) {
        const out = [];
        for (const o of await social.query(`music#${sha}`, "own#")) {
          const athlete = String(o.sk).slice(4);
          const e = await entry(athlete, sha);
          if (e) out.push({ athlete, objectKey: e.objectKey, bytes: e.bytes, title: e.title, addedAt: e.addedAt });
        }
        return out;
      },
      /** Retain private bytes and playlist membership, but deny access until all notice holds clear. @param {string} sha @param {{noticeId: string, at?: string}} n */
      async markRemoved(sha, n) {
        if (!n.noticeId) bad("a noticeId is required");
        const removed = { reason: "copyright", noticeId: n.noticeId, at: n.at ?? iso() };
        /** @type {{key: string, bytes: number}[]} */ const retained = [];
        /** @type {string[]} */ const athletes = [];
        /** @type {{owner: string, id: string}[]} */ const lists = [];
        const sharedWithSet = new Set();
        for (const o of await social.query(`music#${sha}`, "own#")) {
          const athlete = String(o.sk).slice(4);
          const e = await entry(athlete, sha);
          if (!e) continue;
          const holds = e.removalNotices ?? (e.removed ? { [e.removed.noticeId]: e.removed } : {});
          if (!holds[n.noticeId]) holds[n.noticeId] = removed;
          const retainedObjectKey = e.retainedObjectKey ?? `dmca-retained/${athlete}/${sha}.${e.ext}`;
          if (!e.retainedObjectKey) {
            const bytes = await blobs.get(e.objectKey);
            if (bytes) await blobs.put(retainedObjectKey, bytes);
            else if (!(await blobs.has(retainedObjectKey))) throw err("audio_unavailable", "Cannot retain missing library audio.");
          }
          // Persist custody before deleting the formerly presigned key. A retry can
          // finish deletion without overwriting the sole retained copy.
          await putEntry(athlete, { ...e, removed: e.removed ?? removed, removalNotices: holds, retainedObjectKey });
          await blobs.delete(e.objectKey);
          retained.push({ key: retainedObjectKey, bytes: e.bytes });
          athletes.push(athlete);
          for (const p of await playlists(athlete)) if ((p.songs ?? []).some((/** @type {any} */ s) => songKeyOf(s) === `upload:${sha}`)) {
            lists.push({ owner: athlete, id: p.id });
            for (const f of p.shares ?? []) sharedWithSet.add(f);
          }
        }
        return { deleted: [], retained, athletes, playlists: lists, sharedWith: [...sharedWithSet].filter((f) => !athletes.includes(f)) };
      },
      /** Clear only this notice's hold; original state, bytes and metadata stay intact. @param {string} sha @param {string} noticeId */
      async clearRemoved(sha, noticeId) {
        if (!noticeId) bad("a noticeId is required");
        const athletes = [];
        for (const o of await social.query(`music#${sha}`, "own#")) {
          const athlete = String(o.sk).slice(4);
          const e = await entry(athlete, sha);
          if (!e || (!e.removed && !e.retainedObjectKey)) continue;
          const holds = { ...(e.removalNotices ?? (e.removed ? { [e.removed.noticeId]: e.removed } : {})) };
          const matching = Boolean(holds[noticeId]);
          if (!matching && Object.keys(holds).length) continue;
          delete holds[noticeId];
          const { removed: _r, removalNotices: _n, ...rest } = e;
          const remaining = Object.values(holds);
          if (remaining.length) {
            await putEntry(athlete, { ...rest, removed: remaining[0], removalNotices: holds });
            continue;
          }
          // Releasing a notice is independent of global holds. Do not reactivate
          // old URLs while another tombstone remains. A repeat call after its lift
          // finalizes restoration even if this notice's hold was already released.
          if (await isTombstoned("upload", sha)) { await putEntry(athlete, rest); continue; }
          if (e.retainedObjectKey) {
            const bytes = await blobs.get(e.retainedObjectKey);
            if (!bytes) throw err("audio_unavailable", "Retained library audio is missing.");
            await blobs.put(e.objectKey, bytes);
            const { retainedObjectKey: _key, ...restored } = rest;
            await putEntry(athlete, restored);
            await blobs.delete(e.retainedObjectKey);
          } else await putEntry(athlete, rest);
          athletes.push(athlete);
        }
        return { athletes };
      },
    },
  };
}
