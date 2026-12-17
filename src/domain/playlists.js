// @ts-check
// AeroBeat-made playlists: the daily calendar and the archive.
//
// A playlist moves through review states (see STATUS_FLOW). It is *released* when its
// status is `scheduled` and its calendar date has arrived; released playlists form the
// archive. Days roll over at `daily.releaseHourUtc` (default 05:00 UTC = midnight ET).

/** Allowed status changes. Curator submits; reviewer approves or requests changes;
 *  Derrick approves early batches; then scheduled. */
export const STATUS_FLOW = Object.freeze({
  draft: ["submitted"],
  submitted: ["approved", "changes_requested"],
  changes_requested: ["submitted"],
  approved: ["derrick_pending", "scheduled", "rejected"],
  derrick_pending: ["scheduled", "rejected"],
  scheduled: ["rejected"],
  rejected: [],
  archived: [], // Replaced future original; retained for admin audit, never released.
  // Set only by a DMCA action (dmca.js), never by a curator transition; a restore returns
  // the playlist to its previous status.
  removed: [],
});

/**
 * @typedef {{id: string, title: string, description?: string, cover?: string, coverLarge?: {webp: string, ktx2: string}, theme?: string, themeId?: string, songs: {provider: string, mapId: string, title?: string, artist?: string, bpm?: number, seconds?: number, video?: string}[],
 *   status: keyof typeof STATUS_FLOW, date?: string, celebration?: boolean, revises?: string, replacedBy?: string, log: {at: string, by: string, from: string, to: string, reason?: string, evidence?: string, songKey?: string, oldTitle?: string | null, newTitle?: string, oldArtist?: string | null, newArtist?: string, oldCelebration?: boolean, newCelebration?: boolean, oldDate?: string, newDate?: string, oldRevises?: string | null, newRevises?: string, replacedBy?: string}[]}} Playlist
 * @typedef {{put: (p: Playlist) => Promise<void>, get: (id: string) => Promise<Playlist | null>, all: () => Promise<Playlist[]>,
 *   setDay: (date: string, id: string | null) => Promise<void>, getDay: (date: string) => Promise<string | null>,
 *   atomicReplace: (change: {candidate: Playlist, original: Playlist, scheduled: Playlist, archived: Playlist, date: string}) => Promise<void>}} PlaylistStore
 */

/** @param {Pick<Playlist, 'title' | 'songs'>} p */
function dailyDescription(p) {
  const songs = p.songs.filter(s => typeof s?.title === 'string' && s.title.trim());
  const first = songs[0];
  if (!first) return `Find your rhythm with ${p.title}.`;
  const name = (/** @type {typeof first} */ s) => {
    const title = String(s.title).trim();
    const parts = title.split(' - ');
    return parts.length === 2 ? parts[1].trim() : title;
  };
  const start = `${p.title} opens with ${name(first)}.`;
  if (songs.length === 1) return start;
  const last = songs[songs.length - 1];
  const previousBpm = Number(songs[songs.length - 2].bpm);
  const lastBpm = Number(last.bpm);
  const change = previousBpm > 0 && lastBpm > 0 ? lastBpm - previousBpm : NaN;
  const finish = change > 10 ? 'Pick up the pace' : change < -10 ? 'Ease back' : 'Finish';
  return `${start} ${finish} with ${name(last)}.`;
}

/** @param {{provider: string, mapId: string}} s */
export const songKey = (s) => `${s.provider}:${normalizeMapId(s)}`;
/** @param {unknown} video */
export function checkSongVideo(video) {
  if (video === undefined) return;
  const url = typeof video === 'string' && video.length <= 2048 ? URL.parse(video) : null;
  if (!url || url.protocol !== 'https:' || url.username || url.password || !/\.(mp4|webm)$/i.test(url.pathname)) {
    throw Object.assign(new Error('video must be a direct HTTPS MP4 or WebM URL'), { code: 'invalid_request' });
  }
}

/** One song, one key: BeatSaver ids lowercase; YouTube URLs reduced to the 11-char video id. @param {{provider: string, mapId: string}} r */
function normalizeMapId(r) {
  const id = String(r.mapId);
  if (r.provider === "beatsaver") return id.toLowerCase();
  if (r.provider === "youtube") { const m = id.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/) ?? id.match(/^([A-Za-z0-9_-]{11})$/); return m ? m[1] : id; }
  return id;
}

/** Mechanical-check reuse identity: providers stay distinct; BeatSaver ids ignore case.
 * @param {{provider: string, mapId: string}} s */
export const reuseSongKey = (s) => `${s.provider}:${s.provider === "beatsaver" ? String(s.mapId).toLowerCase() : s.mapId}`;

/** All other scheduled songs within 12 weeks on either side of the target.
 * @param {Playlist[]} all @param {string} id @param {number} target */
export function scheduledSongsNear(all, id, target) {
  return new Set(all.filter((p) => p.id !== id && p.date && p.status === "scheduled" && Math.abs(Date.parse(`${p.date}T00:00:00Z`) - target) < 84 * 86_400_000)
    .flatMap((p) => p.songs.map(reuseSongKey)));
}

/** @param {unknown} date @returns {date is string} */
function isCalendarDate(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith("0000-")) return false;
  const time = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date;
}

/**
 * @param {{store: PlaylistStore, settings: {all: () => Promise<Record<string, unknown>>}, now?: () => number,
 *   isBlocked?: (songKey: string) => Promise<boolean>}} o  isBlocked: a tombstone exists (DMCA); the daily fallback skips such playlists.
 */
export function createPlaylists({ store, settings, now = Date.now, isBlocked = async () => false }) {
  async function today() {
    const hour = Number((await settings.all())["daily.releaseHourUtc"] ?? 5);
    return new Date(now() - hour * 3_600_000).toISOString().slice(0, 10);
  }
  const isReleased = (/** @type {Playlist} */ p, /** @type {string} */ day) => p.status === "scheduled" && Boolean(p.date) && /** @type {string} */ (p.date) <= day;

  async function archive() {
    const day = await today();
    return (await store.all()).filter((p) => isReleased(p, day)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  /** Today's daily; if the slot is empty or not releasable, the least recently released archive playlist. */
  async function daily() {
    const cfg = await settings.all();
    if (cfg["daily.enabled"] === false) return null;
    const day = await today();
    const id = await store.getDay(day);
    const p = id ? await store.get(id) : null;
    if (p && p.status === "scheduled") return { ...p, date: day, fallback: false };
    // Fallback: the least recently released archive playlist with no tombstoned song.
    const arch = await archive();
    let fb = null;
    for (const c of [...arch].reverse()) { let ok = true; for (const s of c.songs) if (await isBlocked(songKey(s))) { ok = false; break; } if (ok) { fb = c; break; } }
    return fb ? { ...fb, date: day, fallback: true } : null;
  }

  /** Released playlists removed after a copyright notice (shown as the removed card). */
  async function removedReleased() {
    const day = await today();
    return (await store.all()).filter((p) => p.status === "removed" && /** @type {any} */ (p).removed?.previousStatus === "scheduled" && Boolean(p.date) && /** @type {string} */ (p.date) <= day);
  }

  /** Revalidate the only allowed reuse exclusion, including current calendar ownership.
   * @param {Playlist} candidate */
  async function revisionOriginal(candidate) {
    const fail = () => { throw Object.assign(new Error("revision must replace a distinct future scheduled original owning the same calendar date"), { code: "invalid_request" }); };
    if (!candidate.revises || candidate.revises === candidate.id || candidate.status === "scheduled" || candidate.status === "archived" || !isCalendarDate(candidate.date)) fail();
    const original = await store.get(/** @type {string} */ (candidate.revises));
    if (!original || original.status !== "scheduled" || original.date !== candidate.date || /** @type {string} */ (candidate.date) <= await today() || await store.getDay(/** @type {string} */ (candidate.date)) !== original.id) fail();
    return /** @type {Playlist} */ (original);
  }

  return {
    store, today, daily, archive, removedReleased, revisionOriginal,
    /** @param {Playlist} p */
    async recentSongsForCheck(p) {
      // After replacement (or closure), revises is audit history, not an exclusion.
      const activeCandidate = ["draft", "changes_requested", "submitted", "approved", "derrick_pending"].includes(p.status);
      const original = p.revises && activeCandidate ? await revisionOriginal(p) : null;
      const all = await store.all();
      return scheduledSongsNear(original ? all.filter((other) => other.id !== original.id) : all, p.id, p.date ? Date.parse(`${p.date}T00:00:00Z`) : now());
    },
    /** @param {string} id @param {unknown} body @param {string} by */
    async setRevision(id, body, by) {
      const b = /** @type {{revises?: unknown, reason?: unknown} | null} */ (body);
      if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).length !== 2 || typeof b.revises !== "string" || !b.revises.trim() || typeof b.reason !== "string" || !b.reason.trim() || b.reason.trim().length > 2000) throw Object.assign(new Error("body must contain only revises and a 1–2000 character reason"), { code: "invalid_request" });
      const p = await store.get(id);
      if (!p) throw Object.assign(new Error("no such playlist"), { code: "provider_not_found" });
      if (!["draft", "changes_requested", "submitted", "approved", "derrick_pending"].includes(p.status)) throw Object.assign(new Error("revision candidate must be active and not scheduled"), { code: "invalid_request" });
      const updated = { ...p, revises: b.revises };
      await revisionOriginal(updated);
      if (p.revises === b.revises) return p;
      updated.log = [...p.log, { at: new Date(now()).toISOString(), by, from: p.status, to: p.status, reason: b.reason.trim(), oldRevises: p.revises ?? null, newRevises: b.revises }];
      await store.put(updated);
      return updated;
    },
    /** @param {string} id */
    async get(id) { return store.get(id); },

    /** Is this song served to this athlete through an AeroBeat playlist?
     *  Daily and released archive: everyone.
     *  @param {string} song @param {string | null} _athlete @param {string} via @param {string} [tier] */
    async isServed(song, _athlete, via, tier) {
      const d = await daily();
      if (d && d.songs.some((s) => songKey(s) === song)) return true;
      if (via === "daily") return false;
      return (await archive()).some((p) => p.songs.some((s) => songKey(s) === song));
    },

    /** Curation: create or replace a draft. @param {Omit<Playlist, "status" | "log">} p @param {string} by */
    async createDraft(p, by) {
      if (!p.id || !p.title || !Array.isArray(p.songs) || p.songs.length === 0) throw Object.assign(new Error("id, title and songs are required"), { code: "invalid_request" });
      if (Object.hasOwn(p, "celebration")) throw Object.assign(new Error("celebration may only be set through the admin celebration route with an approval reason"), { code: "invalid_request" });
      if (Object.hasOwn(p, "revises") || Object.hasOwn(p, "replacedBy")) throw Object.assign(new Error("revision association may only be set through the admin revision route"), { code: "invalid_request" });
      for (const song of p.songs) checkSongVideo(song?.video);
      const existing = await store.get(p.id);
      if (existing && existing.status !== "draft" && existing.status !== "changes_requested") throw Object.assign(new Error(`playlist ${p.id} is ${existing.status}`), { code: "invalid_request" });
      const log = [...(existing?.log ?? []), { at: new Date(now()).toISOString(), by, from: existing?.status ?? "none", to: existing?.status ?? "draft", reason: "draft saved" }];
      // themeNotes: the curator's "why" for this playlist (free text + tags), kept for
      // future per-playlist theme design. Admin-only; athletes don't see it.
      const tn = /** @type {any} */ (p).themeNotes;
      const themeNotes = tn && typeof tn === "object" ? { text: String(tn.text ?? "").slice(0, 2000), tags: Array.isArray(tn.tags) ? tn.tags.map((/** @type {any} */ t) => String(t).trim().toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 20) : [] }
        : typeof tn === "string" ? { text: tn.slice(0, 2000), tags: [] } : /** @type {any} */ (existing)?.themeNotes;
      // themeId: kebab-case theme catalog id (aerobeat-web-contracts playlistThemeFieldName).
      const themeId = typeof /** @type {any} */ (p).themeId === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(/** @type {any} */ (p).themeId) ? /** @type {any} */ (p).themeId : /** @type {any} */ (existing)?.themeId;
      if (/** @type {any} */ (p).themeId !== undefined && !themeId) throw Object.assign(new Error("themeId must be kebab-case, e.g. winter-holidays"), { code: "invalid_request" });
      const authored = typeof p.description === 'string' ? p.description.trim() : '';
      const previous = existing?.description;
      const description = authored || (previous && previous !== dailyDescription(existing) ? previous : dailyDescription(p));
      await store.put({ ...p, description, ...(themeNotes ? { themeNotes } : {}), ...(themeId ? { themeId } : {}), celebration: existing?.celebration === true, ...(existing?.revises ? { revises: existing.revises } : {}), status: existing?.status ?? "draft", log });
    },

    /** Operator-approved exception only; keep review history and status unchanged.
     * @param {string} id @param {unknown} body @param {string} by */
    async setCelebration(id, body, by) {
      const b = /** @type {{enabled?: unknown, reason?: unknown} | null} */ (body);
      if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).length !== 2 || !Object.hasOwn(b, "enabled") || !Object.hasOwn(b, "reason") || typeof b.enabled !== "boolean" || typeof b.reason !== "string") {
        throw Object.assign(new Error("body must contain only enabled (boolean) and reason (string)"), { code: "invalid_request" });
      }
      const reason = b.reason.trim();
      if (!reason || reason.length > 2000) throw Object.assign(new Error("approval reason must be 1–2000 characters after trimming"), { code: "invalid_request" });
      const p = await store.get(id);
      if (!p) throw Object.assign(new Error("no such playlist"), { code: "provider_not_found" });
      if (!["draft", "changes_requested", "submitted", "approved", "derrick_pending", "scheduled"].includes(p.status)) throw Object.assign(new Error(`cannot set celebration in ${p.status}`), { code: "invalid_request" });
      const oldCelebration = p.celebration === true;
      if (oldCelebration === b.enabled) return p;
      const updated = { ...p, celebration: b.enabled, log: [...p.log, { at: new Date(now()).toISOString(), by, from: p.status, to: p.status, reason, oldCelebration, newCelebration: b.enabled }] };
      await store.put(updated);
      return updated;
    },

    /** Rename a reviewed playlist without replacing content or reopening review.
     * @param {string} id @param {unknown} body @param {string} by */
    async renameTitle(id, body, by) {
      const b = /** @type {{title?: unknown} | null} */ (body);
      if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).length !== 1 || !Object.hasOwn(b, "title") || typeof b.title !== "string") {
        throw Object.assign(new Error("body must contain only title (a string)"), { code: "invalid_request" });
      }
      const title = b.title.trim();
      if (!title || title.length > 200) throw Object.assign(new Error("title must be 1–200 characters after trimming"), { code: "invalid_request" });
      const p = await store.get(id);
      if (!p) throw Object.assign(new Error("no such playlist"), { code: "provider_not_found" });
      if (!["approved", "derrick_pending", "scheduled"].includes(p.status)) throw Object.assign(new Error(`cannot rename playlist in ${p.status}`), { code: "invalid_request" });
      if (p.title === title) return p;
      const updated = { ...p, title, log: [...p.log, { at: new Date(now()).toISOString(), by, from: p.status, to: p.status, reason: "playlist title updated", oldTitle: p.title, newTitle: title }] };
      await store.put(updated);
      return updated;
    },

    /** Correct display fields on one reviewed song, not its source or position.
     * @param {string} id @param {{provider: string, mapId: string}} ref @param {unknown} body @param {string} by */
    async editSongMetadata(id, ref, body, by) {
      const fields = body && typeof body === "object" && !Array.isArray(body) ? Object.entries(body) : [];
      if (!fields.length || fields.some(([key, value]) => !["title", "artist"].includes(key) ||
          typeof value !== "string" || !value.trim() || value.trim().length > 200)) {
        throw Object.assign(new Error("supply only title and/or artist, 1–200 characters after trimming"), { code: "invalid_request" });
      }
      const p = await store.get(id);
      if (!p) throw Object.assign(new Error("no such playlist"), { code: "provider_not_found" });
      if (!["approved", "derrick_pending", "scheduled"].includes(p.status)) throw Object.assign(new Error(`cannot edit song in ${p.status}`), { code: "invalid_request" });
      const key = songKey(ref);
      const matches = p.songs.filter(s => songKey(s) === key);
      if (!matches.length) throw Object.assign(new Error("no such song in playlist"), { code: "provider_not_found" });
      if (matches.length !== 1) throw Object.assign(new Error("ambiguous song in playlist"), { code: "invalid_request" });
      const song = matches[0];
      const next = { ...song, ...Object.fromEntries(fields.map(([k, v]) => [k, v.trim()])) };
      if (next.title === song.title && next.artist === song.artist) return p;
      const entry = { at: new Date(now()).toISOString(), by, from: p.status, to: p.status,
        reason: "song metadata updated", songKey: key,
        ...(next.title !== song.title && { oldTitle: song.title ?? null, newTitle: next.title }),
        ...(next.artist !== song.artist && { oldArtist: song.artist ?? null, newArtist: next.artist }) };
      const updated = { ...p, songs: p.songs.map(s => s === song ? next : s), log: [...p.log, entry] };
      await store.put(updated);
      return updated;
    },

    /** Move an unreleased scheduled playlist intact, without reopening review.
     * @param {string} id @param {unknown} body @param {string} by */
    async moveDate(id, body, by) {
      const fail = (/** @type {string} */ message) => { throw Object.assign(new Error(message), { code: "invalid_request" }); };
      const b = /** @type {{date?: unknown, reason?: unknown} | null} */ (body);
      if (!b || typeof b !== "object" || Array.isArray(b) || Object.keys(b).length !== 2 || !Object.hasOwn(b, "date") || !Object.hasOwn(b, "reason") || !isCalendarDate(b.date) || typeof b.reason !== "string" || !b.reason.trim()) {
        fail("body must contain only a valid date (YYYY-MM-DD) and a nonblank string reason");
      }
      const date = /** @type {string} */ (b.date), reason = /** @type {string} */ (b.reason).trim();
      const p = await store.get(id);
      if (!p) throw Object.assign(new Error("no such playlist"), { code: "provider_not_found" });
      const day = await today();
      if (p.status !== "scheduled" || !isCalendarDate(p.date) || p.date <= day) fail("only future scheduled playlists can move");
      if (date < day) fail("destination date must not be in the past");
      const oldDate = /** @type {string} */ (p.date);
      if (await store.getDay(oldDate) !== id) fail("source calendar mapping does not match playlist");
      const taken = await store.getDay(date);
      if (taken && taken !== id) fail(`${date} already has ${taken}`);
      if (date === oldDate) return p;
      const recentSongs = scheduledSongsNear(await store.all(), id, Date.parse(`${date}T00:00:00Z`));
      if (p.songs.some((s) => recentSongs.has(reuseSongKey(s)))) fail("destination repeats a song within 84 days of another scheduled playlist");
      const updated = { ...p, date, log: [...p.log, { at: new Date(now()).toISOString(), by, from: p.status, to: p.status, reason, oldDate, newDate: date }] };
      // Existing seam has no conditional writes or transaction: preflight all checks,
      // then stop and surface any write failure. Do not blindly roll back over peers.
      await store.setDay(date, id);
      await store.put(updated);
      await store.setDay(oldDate, null);
      return updated;
    },

    /** Update only themeNotes (any status; it never changes what athletes play). @param {string} id @param {any} tn @param {string} by */
    async setThemeNotes(id, tn, by) {
      const p = await store.get(id);
      if (!p) throw Object.assign(new Error("no such playlist"), { code: "provider_not_found" });
      if (tn?.themeId !== undefined) { if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(tn.themeId))) throw Object.assign(new Error("themeId must be kebab-case"), { code: "invalid_request" }); /** @type {any} */ (p).themeId = tn.themeId; }
      /** @type {any} */ (p).themeNotes = { text: String(tn?.text ?? "").slice(0, 2000), tags: Array.isArray(tn?.tags) ? tn.tags.map((/** @type {any} */ t) => String(t).trim().toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 20) : [] };
      p.log.push({ at: new Date(now()).toISOString(), by, from: p.status, to: p.status, reason: "theme notes updated" });
      await store.put(p);
      return p;
    },

    /** Store a mechanical check report on the playlist. @param {string} id @param {any} report @param {string} by */
    async saveCheck(id, report, by) {
      const p = await store.get(id);
      if (!p) throw Object.assign(new Error("no such playlist"), { code: "provider_not_found" });
      /** @type {any} */ (p).checks = [...(/** @type {any} */ (p).checks ?? []), { ...report, by }].slice(-10);
      await store.put(p);
      return p;
    },

    /** @param {string} id @param {keyof typeof STATUS_FLOW} to @param {{by: string, reason?: string, evidence?: string, date?: string}} meta */
    async transition(id, to, meta) {
      const p = await store.get(id);
      if (!p) throw Object.assign(new Error("no such playlist"), { code: "provider_not_found" });
      if (!(STATUS_FLOW[p.status] ?? []).includes(to)) throw Object.assign(new Error(`cannot move ${p.status} → ${to}`), { code: "invalid_request" });
      // Hand-off rules: the curator submits with its own passing check; a *different* actor
      // (the reviewer) approves with its own passing check and E2E evidence; any rejection
      // or change request needs a reason.
      const fail = (/** @type {string} */ m) => { throw Object.assign(new Error(m), { code: "invalid_request" }); };
      const checks = /** @type {any[]} */ (/** @type {any} */ (p).checks ?? []);
      const lastBy = (/** @type {string} */ who) => checks.filter((c) => c.by === who).at(-1);
      const submitter = [...p.log].reverse().find((l) => l.to === "submitted")?.by;
      if (to === "submitted" && !lastBy(meta.by)?.passed) fail("submit needs a passing check run by the submitter");
      if (to === "approved") {
        if (meta.by === submitter) fail("the reviewer must be a different actor from the curator");
        if (!lastBy(meta.by)?.passed) fail("approve needs a passing check run by the reviewer");
        if (!meta.evidence) fail("approve needs evidence (game E2E result)");
      }
      if ((to === "changes_requested" || to === "rejected") && !meta.reason) fail("a reason is required");
      if (to === "scheduled" && p.revises) {
        if (p.status !== "derrick_pending" || typeof meta.reason !== "string" || !meta.reason.trim()) fail("revision scheduling requires Derrick-pending approval with a reason");
        const approved = [...p.log].reverse().find((l) => l.to === "approved");
        if (!submitter || !approved?.evidence || approved.by === submitter || !lastBy(submitter)?.passed || !lastBy(approved.by)?.passed) fail("revision requires its own curator and reviewer checks and E2E approval");
        if (meta.date !== undefined && meta.date !== p.date) fail("revision scheduling cannot change the original date");
        const original = await revisionOriginal(p);
        const recentSongs = await this.recentSongsForCheck(p);
        if (p.songs.some((s) => recentSongs.has(reuseSongKey(s)))) fail("revision repeats a song within 84 days of another scheduled playlist");
        const at = new Date(now()).toISOString();
        const scheduled = { ...p, status: /** @type {const} */ ("scheduled"), log: [...p.log, { at, by: meta.by, from: p.status, to, reason: meta.reason.trim() }] };
        const archived = { ...original, status: /** @type {const} */ ("archived"), replacedBy: p.id, log: [...original.log, { at, by: meta.by, from: original.status, to: "archived", reason: meta.reason.trim(), replacedBy: p.id }] };
        await store.atomicReplace({ candidate: p, original, scheduled, archived, date: /** @type {string} */ (p.date) });
        return scheduled;
      }
      if (to === "scheduled") {
        const date = meta.date ?? p.date;
        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Object.assign(new Error("scheduling needs a date (YYYY-MM-DD)"), { code: "invalid_request" });
        const taken = await store.getDay(date);
        if (taken && taken !== id) throw Object.assign(new Error(`${date} already has ${taken}`), { code: "invalid_request" });
        p.date = date;
        await store.setDay(date, id);
      }
      if (to === "rejected" && p.date) { if ((await store.getDay(p.date)) === id) await store.setDay(p.date, null); }
      p.log.push({ at: new Date(now()).toISOString(), by: meta.by, from: p.status, to, ...(meta.reason ? { reason: meta.reason } : {}), ...(meta.evidence ? { evidence: meta.evidence } : {}) });
      p.status = to;
      await store.put(p);
      return p;
    },

    /** Days from today (inclusive) that have a scheduled playlist, counted until the first gap. */
    async bufferDays() {
      let n = 0; const start = new Date(`${await today()}T00:00:00Z`).getTime();
      for (;;) {
        const day = new Date(start + n * 86_400_000).toISOString().slice(0, 10);
        const id = await store.getDay(day); const p = id ? await store.get(id) : null;
        if (!p || p.status !== "scheduled") return n;
        n += 1; if (n > 400) return n;
      }
    },
  };
}
