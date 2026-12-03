// @ts-check
// My Music: a paid athlete's private song library, personal playlists and sharing with friends.
// Plan: aerobeat-web-assembly/.plans/2026-12-02-my-music.md.
//
// - Songs are files the athlete uploads (browser -> S3 through a size-locked presigned PUT) or
//   YouTube links fetched by the home-network relay. Audio is per athlete by default:
//   `library-audio/<athlete>/<sha256>.<ext>`. Browser PUTs only reach isolated staging keys.
// - Charts are shared by hash. With explicit sharedSongAudio clearance, audio is also shared
//   at `song-audio/<sha256>` and old per-athlete keys promote on use. `upload-meta/<sha>.json`
//   tells the generator where the validated audio is.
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

import { createHash, randomBytes } from "node:crypto";
import { getFriendsModeration } from "./friends-moderation.js";

export const MUSIC_DEFAULTS = Object.freeze({
  "music.free.maxSongs": 0,
  "music.paid.maxSongs": 500,
  "music.admin.maxSongs": 100_000,
  "music.free.maxBytes": 0,
  "music.paid.maxBytes": 3 * 1024 ** 3,
  "music.admin.maxBytes": 1024 ** 4,
  "music.free.maxPlaylists": 0,
  "music.paid.maxPlaylists": 50,
  "music.admin.maxPlaylists": 1000,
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
 *   onQueued?: () => Promise<unknown>,
 *   sharedSongAudio?: boolean,
 *   now?: () => number,
 * }} o
 */
export function createMusic({ social, blobs, files, pipeline, picks, settings, takedowns, onQueued, sharedSongAudio = false, now = Date.now }) {
  // A stored null (or other non-number) falls back to the default rather than meaning 0.
  const conf = async () => { const c = /** @type {Record<string, any>} */ ({ ...MUSIC_DEFAULTS, ...(settings ? await settings.all() : {}) }); for (const k of Object.keys(MUSIC_DEFAULTS)) if (typeof c[k] !== "number") c[k] = /** @type {any} */ (MUSIC_DEFAULTS)[k]; return c; };
  const limitsFor = async (/** @type {string} */ tier) => {
    const c = await conf();
    const t = ["free", "paid", "admin"].includes(tier) ? tier : "free";
    return { maxSongs: Number(c[`music.${t}.maxSongs`]), maxBytes: Number(c[`music.${t}.maxBytes`]), maxPlaylists: Number(c[`music.${t}.maxPlaylists`]),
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
    const list = (await songs(a)).filter((s) => !s.removed && s.state !== "missing" && !(s.state === "uploading" && now() - Date.parse(s.addedAt) > UPLOAD_WINDOW_MS));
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
    await putEntry(a, out);
    return out;
  }

  /** Write the generator's pointer to a copy of this file. @param {any} e */
  const writeMeta = (e) => blobs.put(`upload-meta/${e.sha}.json`, new TextEncoder().encode(JSON.stringify({ title: e.title, artist: e.artist, ext: e.ext, objectKey: e.objectKey, bytes: e.bytes })));

  /** @param {any} e */
  async function assertAvailable(e) {
    if (e.removed || await isTombstoned("upload", e.sha) || (e.youtubeId && await isTombstoned("youtube", e.youtubeId))) {
      throw err("taken_down", "Removed after a copyright notice.");
    }
  }

  /** Validate before durable storage; shared storage requires explicit legal clearance.
   * @param {string} a @param {any} e @param {Uint8Array} bytes */
  async function promote(a, e, bytes) {
    await assertAvailable(e);
    const ext = sniffAudio(bytes);
    if (sha256(bytes) !== e.sha || bytes.byteLength !== e.bytes || !ext) throw err("audio_mismatch", "The file does not match its audio identity.");
    const objectKey = sharedSongAudio ? `song-audio/${e.sha}` : `library-audio/${a}/${e.sha}.${ext}`;
    if (!sharedSongAudio || !(await blobs.has(objectKey))) await blobs.put(objectKey, bytes);
    return { ...e, objectKey, ext };
  }

  /** Gradually promote validated legacy entries, without a bulk migration. Update pointers
   * before discarding the old copy; on failure the old entry remains readable.
   * @param {string} a @param {any} e */
  async function storedEntry(a, e) {
    await assertAvailable(e);
    if (!sharedSongAudio) {
      if (e.objectKey === `song-audio/${e.sha}`) throw err("audio_unavailable", "Shared song audio is not enabled.");
      return e;
    }
    if (e.objectKey === `song-audio/${e.sha}`) return e;
    const bytes = await blobs.get(e.objectKey);
    if (!bytes) {
      // Another authorized reader may have promoted and deleted this legacy copy.
      const current = await entry(a, e.sha);
      await assertAvailable(current ?? e);
      if (current && current.state !== "uploading" && current.state !== "missing" && current.objectKey === `song-audio/${e.sha}` && await blobs.has(current.objectKey)) return current;
      throw err("audio_unavailable", "The file is missing; remove the song and add it again.");
    }
    const next = await promote(a, e, bytes);
    await putEntry(a, next);
    await writeMeta(next);
    await blobs.delete(e.objectKey);
    return next;
  }

  /** Bring states up to date: finished jobs, stale uploads, relayed YouTube links. @param {string} a @param {string} tier @param {number} priority */
  async function refresh(a, tier, priority) {
    let checks = 0;
    for (const s of await songs(a)) {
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
    const ext = sniffAudio(bytes);
    if (!ext) return fail("That file is not a recognised audio file.");
    if (await isTombstoned("upload", sha) || await isTombstoned("youtube", r.videoId)) return fail("Removed after a copyright notice.");
    const have = await entry(a, sha);
    if (have && !have.removed && have.state !== "missing") { await social.del(P(a), `ytreq#${r.videoId}`); return have; }
    // The size is known only now (the link was admitted with 0 bytes): check it before keeping a copy.
    const lim = await limitsFor(tier);
    if (bytes.byteLength > lim.maxFileBytes) return fail(`This song is too big (over ${Math.floor(lim.maxFileBytes / 1024 / 1024)} MB).`);
    if ((await usage(a)).bytes + bytes.byteLength > lim.maxBytes) return fail("Your library is out of space. Remove a song to add another.");
    const e = await promote(a, { sha, song: `upload:${sha}`, title: clean(r.title || m.title) || "YouTube song", artist: clean(r.artist || m.uploader), ext, bytes: bytes.byteLength,
      source: "youtube", youtubeId: r.videoId, attestedAt: r.attestedAt, addedAt: iso(), state: "generating" }, bytes);
    await writeMeta(e);
    await putEntry(a, e);
    await social.put(`music#${sha}`, `own#${a}`, { addedAt: e.addedAt });
    await social.del(P(a), `ytreq#${r.videoId}`);
    return generate(a, e, priority);
  }

  /** The athlete's own playlists. @param {string} a */
  const playlists = async (a) => (await social.query(P(a), "mpl#")).map(({ sk: _s, ...p }) => p);
  const getPlaylist = async (/** @type {string} */ a, /** @type {string} */ id) => social.get(P(a), `mpl#${id}`);
  const friends = async (/** @type {string} */ a, /** @type {string} */ b) => Boolean(await social.get(P(a), `friend#${b}`));

  /** Playlists shared with this athlete, still valid (the owner is still a friend). @param {string} a */
  async function sharedWith(a) {
    const out = [];
    for (const s of await social.query(P(a), "mshare#")) {
      const [, owner, id] = String(s.sk).split("#");
      const p = await getPlaylist(owner, id);
      if (!p || !(p.shares ?? []).includes(a) || !(await friends(a, owner))) continue;
      out.push({ ...p, shares: undefined, ownerHandle: s.ownerHandle ?? null });
    }
    return out;
  }

  /** Each song in a playlist must be the owner's own (uploads) or picked (other providers). @param {string} a @param {any[]} list @param {number} max */
  async function checkSongs(a, list, max) {
    if (!Array.isArray(list)) bad("songs must be a list of {provider, mapId}");
    if (list.length > max) throw err("quota_exhausted", `A playlist holds up to ${max} songs.`);
    const out = [];
    for (const s of list) {
      const ref = { provider: String(s?.provider ?? ""), mapId: String(s?.mapId ?? "") };
      if (!ref.provider || !ref.mapId) bad("each song needs provider and mapId");
      if (ref.provider === "upload") {
        const e = await entry(a, ref.mapId);
        if (!e || e.removed) bad(`song ${ref.mapId.slice(0, 12)} is not in your library`);
      } else if (!(await picks.has(a, songKeyOf(ref)))) bad(`add ${songKeyOf(ref)} to your library first`);
      out.push(ref);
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

  const publicSong = (/** @type {any} */ s) => ({ sha: s.sha, song: s.song, provider: "upload", mapId: s.sha, title: s.title, artist: s.artist, bytes: s.bytes, source: s.source,
    ...(s.youtubeId ? { youtubeId: s.youtubeId } : {}), state: s.removed ? "removed" : s.state, ...(s.error ? { error: s.error } : {}), addedAt: s.addedAt, attestedAt: s.attestedAt, ...(s.removed ? { removed: s.removed } : {}) });

  return {
    limitsFor,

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
      return { tier, limits: lim, usage: await usage(a), rightsAcceptedAt: await this.rightsAcceptedAt(a),
        songs: [...list.map(publicSong), ...pending].sort((x, y) => String(y.addedAt).localeCompare(String(x.addedAt))),
        playlists: await playlists(a), sharedWithMe: await sharedWith(a) };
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
      if (have && !have.removed && have.state !== "missing" && have.state !== "uploading") throw err("input_stale", "This song is already in your library.");
      await admit(a, tier, body, bytes, dmca);
      const e = { sha, song: `upload:${sha}`, title: clean(body.title) || "Uploaded song", artist: clean(body.artist), ext, bytes, objectKey: `library-staging/${a}/${sha}/${randomBytes(16).toString("hex")}`,
        source: "file", attestedAt: iso(), addedAt: iso(), state: "uploading" };
      await putEntry(a, e);
      await social.put(`music#${sha}`, `own#${a}`, { addedAt: e.addedAt });
      return { sha, uploadUrl: await files.presignPut(e.objectKey, bytes), method: "PUT", headers: { "content-type": "application/octet-stream" }, expiresIn: UPLOAD_WINDOW_MS / 1000, bytes };
    },

    /** POST /v1/music/uploads/:sha/complete: check the stored file, then make its maps. @param {string} a @param {string} sha @param {number} priority */
    async completeUpload(a, sha, priority) {
      const e = await entry(a, String(sha).toLowerCase());
      if (!e) throw err("provider_not_found", "no upload in progress for that file");
      await assertAvailable(e);
      if (e.state !== "uploading") return publicSong(e);
      const bytes = await blobs.get(e.objectKey);
      if (!bytes) throw err("provider_not_found", "the file has not arrived yet; upload it to uploadUrl first");
      const fail = async (/** @type {string} */ m) => { await blobs.delete(e.objectKey).catch(() => {}); await social.del(P(a), `music#${e.sha}`); await social.del(`music#${e.sha}`, `own#${a}`); return bad(m); };
      if (bytes.byteLength !== e.bytes || sha256(bytes) !== e.sha) return fail("the uploaded file does not match its SHA-256; try again");
      if (!sniffAudio(bytes)) return fail("that file is not a recognised audio file");
      const next = { ...await promote(a, e, bytes), state: "generating" };
      await writeMeta(next);
      await putEntry(a, next);
      if (e.objectKey !== next.objectKey) await blobs.delete(e.objectKey);
      return publicSong(await generate(a, next, priority));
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
      return done ? publicSong(done) : { youtubeId: videoId, state: "fetching" };
    },

    /** POST /v1/music/:sha/retry: make the maps again after a failure (no new daily slot). @param {string} a @param {string} sha @param {number} priority */
    async retry(a, sha, priority) {
      const e = await entry(a, String(sha).toLowerCase());
      if (!e || e.removed) throw err("provider_not_found", "that song is not in your library");
      await assertAvailable(e);
      if (e.state !== "failed") return publicSong(e);
      const next = await storedEntry(a, e);
      if (!(await blobs.has(next.objectKey))) throw err("audio_unavailable", "The file is missing; remove the song and add it again.");
      await writeMeta(next);
      return publicSong(await generate(a, { ...next, state: "generating", error: undefined }, priority));
    },

    /** DELETE /v1/music/:sha (or a pending YouTube id). @param {string} a @param {string} id */
    async remove(a, id) {
      if (await social.get(P(a), `ytreq#${id}`)) { await social.del(P(a), `ytreq#${id}`); return { removed: id }; }
      const e = await entry(a, String(id).toLowerCase());
      if (!e) throw err("provider_not_found", "that song is not in your library");
      await social.del(P(a), `music#${e.sha}`);
      await social.del(`music#${e.sha}`, `own#${a}`);
      await dropFromPlaylists(a, `upload:${e.sha}`);
      // Repoint before deleting any legacy copy. Pending uploads are not playable references.
      let remaining = null;
      for (const o of await social.query(`music#${e.sha}`, "own#")) {
        const other = await entry(String(o.sk).slice(4), e.sha);
        if (other && !other.removed && other.state !== "uploading" && other.state !== "missing" && await blobs.has(other.objectKey)) { remaining = other; break; }
      }
      if (remaining) await writeMeta(remaining);
      else await blobs.delete(`upload-meta/${e.sha}.json`);
      // Shared bytes can also back other providers or a concurrent new owner. Retain them;
      // a library removal is not global garbage collection. DMCA explicitly deletes them.
      if (e.objectKey !== `song-audio/${e.sha}` && remaining?.objectKey !== e.objectKey) await blobs.delete(e.objectKey);
      return { removed: e.sha };
    },

    /** POST /v1/music/playlists {title, songs}. @param {string} a @param {string} tier @param {any} body */
    async createPlaylist(a, tier, body) {
      const lim = await limitsFor(tier);
      if (lim.maxPlaylists <= 0) throw err("forbidden_tier", "Personal playlists are part of AeroBeat Premium.");
      if ((await playlists(a)).length >= lim.maxPlaylists) throw err("quota_exhausted", `You can keep up to ${lim.maxPlaylists} playlists.`);
      const title = clean(body?.title, 60);
      if (!title) bad("a playlist needs a title");
      const p = { id: randomBytes(6).toString("hex"), owner: a, title, songs: await checkSongs(a, body?.songs ?? [], lim.maxPlaylistSongs), shares: [], createdAt: iso(), updatedAt: iso() };
      await social.put(P(a), `mpl#${p.id}`, p);
      return p;
    },

    /** PUT /v1/music/playlists/:id {title?, songs?}. @param {string} a @param {string} tier @param {string} id @param {any} body */
    async updatePlaylist(a, tier, id, body) {
      const lim = await limitsFor(tier);
      if (lim.maxPlaylists <= 0) throw err("forbidden_tier", "Personal playlists are part of AeroBeat Premium.");
      const p = await getPlaylist(a, id);
      if (!p) throw err("provider_not_found", "no such playlist");
      const next = { ...p, updatedAt: iso() };
      if (body?.title !== undefined) { next.title = clean(body.title, 60); if (!next.title) bad("a playlist needs a title"); }
      if (body?.songs !== undefined) next.songs = await checkSongs(a, body.songs, lim.maxPlaylistSongs);
      await social.put(P(a), `mpl#${id}`, next);
      return next;
    },

    /** DELETE /v1/music/playlists/:id. @param {string} a @param {string} id */
    async deletePlaylist(a, id) {
      const p = await getPlaylist(a, id);
      if (!p) throw err("provider_not_found", "no such playlist");
      for (const f of p.shares ?? []) await social.del(P(f), `mshare#${a}#${id}`);
      await social.del(P(a), `mpl#${id}`);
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
      return { playlist: next, added };
    },

    /** GET /v1/music/shared/:owner/:id. @param {string} a @param {string} owner @param {string} id */
    async shared(a, owner, id) {
      const p = await getPlaylist(owner, id);
      if (!p || !(p.shares ?? []).includes(a) || !(await friends(a, owner)) || !(await social.get(P(a), `mshare#${owner}#${id}`))) throw err("provider_not_found", "no such shared playlist");
      return { ...p, shares: undefined };
    },

    /** Is this song in a playlist a friend shared with this athlete? (Free play of shared songs.) @param {string} a @param {string} song */
    async sharedHas(a, song) {
      for (const p of await sharedWith(a)) if ((p.songs ?? []).some((/** @type {any} */ s) => songKeyOf(s) === song)) return true;
      return false;
    },

    /** A short-lived URL for this athlete's copy, or a sharing friend's copy. @param {string} a @param {string} sha */
    async audioUrl(a, sha) {
      sha = String(sha).toLowerCase();
      await assertAvailable({ sha });
      const own = await entry(a, sha);
      if (own && !own.removed && own.state !== "uploading" && own.state !== "missing") return files.presignGet((await storedEntry(a, own)).objectKey);
      for (const p of await sharedWith(a)) {
        if (!(p.songs ?? []).some((/** @type {any} */ s) => s.provider === "upload" && s.mapId === sha)) continue;
        const o = await entry(p.owner, sha);
        if (o && !o.removed && o.state !== "uploading" && o.state !== "missing") return files.presignGet((await storedEntry(p.owner, o)).objectKey);
      }
      if (own?.removed) throw err("taken_down", "Removed after a copyright notice.");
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
      /** Delete every copy, keep the entries flagged, drop the song from playlists (playlists stay). @param {string} sha @param {{noticeId: string, at?: string}} n */
      async markRemoved(sha, n) {
        const removed = { reason: "copyright", noticeId: n.noticeId, at: n.at ?? iso() };
        /** @type {{key: string, bytes: number}[]} */ const deleted = [];
        /** @type {string[]} */ const athletes = [];
        /** @type {{owner: string, id: string}[]} */ const lists = [];
        const sharedWithSet = new Set();
        const objects = new Map();
        if (await blobs.has(`song-audio/${sha}`)) objects.set(`song-audio/${sha}`, 0);
        for (const o of await social.query(`music#${sha}`, "own#")) {
          const athlete = String(o.sk).slice(4);
          const e = await entry(athlete, sha);
          if (!e) continue;
          objects.set(e.objectKey, e.bytes);
          athletes.push(athlete);
          await putEntry(athlete, { ...e, removed, jobId: undefined });
          for (const p of await dropFromPlaylists(athlete, `upload:${sha}`)) { lists.push({ owner: athlete, id: p.id }); for (const f of p.shares ?? []) sharedWithSet.add(f); }
        }
        await blobs.delete(`upload-meta/${sha}.json`);
        for (const [key, bytes] of objects) {
          await blobs.delete(key);
          deleted.push({ key, bytes });
        }
        return { deleted, athletes, playlists: lists, sharedWith: [...sharedWithSet].filter((f) => !athletes.includes(f)) };
      },
      /** Counter-notice restore: the flag goes; the file is gone, so the athlete adds it again. @param {string} sha */
      async clearRemoved(sha) {
        const athletes = [];
        for (const o of await social.query(`music#${sha}`, "own#")) {
          const athlete = String(o.sk).slice(4);
          const e = await entry(athlete, sha);
          if (!e?.removed) continue;
          const { removed: _r, ...rest } = e;
          await putEntry(athlete, { ...rest, state: "missing" });
          athletes.push(athlete);
        }
        return { athletes };
      },
    },
  };
}
