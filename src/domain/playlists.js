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
});

/**
 * @typedef {{id: string, title: string, theme?: string, songs: {provider: string, mapId: string, title?: string, bpm?: number, seconds?: number}[],
 *   status: keyof typeof STATUS_FLOW, date?: string, log: {at: string, by: string, from: string, to: string, reason?: string, evidence?: string}[]}} Playlist
 * @typedef {{put: (p: Playlist) => Promise<void>, get: (id: string) => Promise<Playlist | null>, all: () => Promise<Playlist[]>,
 *   setDay: (date: string, id: string | null) => Promise<void>, getDay: (date: string) => Promise<string | null>}} PlaylistStore
 */

/** @param {{provider: string, mapId: string}} s */
export const songKey = (s) => `${s.provider}:${s.provider === "beatsaver" ? s.mapId.toLowerCase() : s.mapId}`;

/**
 * @param {{store: PlaylistStore, settings: {all: () => Promise<Record<string, unknown>>}, now?: () => number}} o
 */
export function createPlaylists({ store, settings, now = Date.now }) {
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
    const arch = await archive();
    const fb = arch.at(-1) ?? null;
    return fb ? { ...fb, date: day, fallback: true } : null;
  }

  return {
    store, today, daily, archive,
    /** @param {string} id */
    async get(id) { return store.get(id); },

    /** Is this song served to this athlete through an AeroBeat playlist?
     *  Daily: everyone. Archive: paid and admin only.
     *  @param {string} song @param {string | null} _athlete @param {string} via @param {string} [tier] */
    async isServed(song, _athlete, via, tier) {
      const d = await daily();
      if (d && d.songs.some((s) => songKey(s) === song)) return true;
      if (via === "daily") return false;
      if (tier !== "paid" && tier !== "admin") return false;
      return (await archive()).some((p) => p.songs.some((s) => songKey(s) === song));
    },

    /** Curation: create or replace a draft. @param {Omit<Playlist, "status" | "log">} p @param {string} by */
    async createDraft(p, by) {
      if (!p.id || !p.title || !Array.isArray(p.songs) || p.songs.length === 0) throw Object.assign(new Error("id, title and songs are required"), { code: "invalid_request" });
      const existing = await store.get(p.id);
      if (existing && existing.status !== "draft" && existing.status !== "changes_requested") throw Object.assign(new Error(`playlist ${p.id} is ${existing.status}`), { code: "invalid_request" });
      const log = [...(existing?.log ?? []), { at: new Date(now()).toISOString(), by, from: existing?.status ?? "none", to: existing?.status ?? "draft", reason: "draft saved" }];
      await store.put({ ...p, status: existing?.status ?? "draft", log });
    },

    /** @param {string} id @param {keyof typeof STATUS_FLOW} to @param {{by: string, reason?: string, evidence?: string, date?: string}} meta */
    async transition(id, to, meta) {
      const p = await store.get(id);
      if (!p) throw Object.assign(new Error("no such playlist"), { code: "provider_not_found" });
      if (!(STATUS_FLOW[p.status] ?? []).includes(to)) throw Object.assign(new Error(`cannot move ${p.status} → ${to}`), { code: "invalid_request" });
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
