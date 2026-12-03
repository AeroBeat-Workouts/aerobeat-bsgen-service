// @ts-check
// DMCA notices: intake, tombstone, playlist removal with calendar auto-replace, strikes
// (repeat-infringer policy), counter-notice restore, and the in-game inbox.
// Plan: aerobeat-web-assembly/.plans/2026-12-02-dmca-tombstone.md (design in
// .plans/2026-12-02-music-sourcing-research.md, "DMCA tombstone mechanism").
//
// Records live in the generic social item store (no new table):
//   dmca / notice#<id>           the notice, its status and what was done
//   dmca / swap#<date>           a calendar day re-pointed away from a removed playlist
//   ath#<a> / strike#<noticeId>  one strike per notice per uploader
//   ath#<a> / inbox#<id>         in-game messages
// Tombstones deny access while the original content is retained for legal put-back.
// Allegations, human-confirmed strikes and reviewed account termination are separate.

import { randomInt } from "node:crypto";
import { songKey } from "./playlists.js";

const DAY = 86_400_000;
export const STATUS = ["received", "actioned", "counter_received", "restored", "closed"];
export const DEFAULTS = Object.freeze({ "dmca.strikeLimit": 3, "dmca.strikeWindowDays": 365, "dmca.counterBusinessDays": 10, "dmca.counterBusinessDaysMax": 14, "dmca.replacementGapDays": 14 });
export const TEXT = Object.freeze({
  playlistRemoved: "This playlist was removed after a copyright notice.",
  dailySwapped: "Today's original playlist was removed after a copyright notice, so here's another favourite.",
  songRemoved: "Removed after a copyright notice.",
  helpLink: "/help/copyright/",
});

const err = (/** @type {string} */ code, /** @type {string} */ m) => Object.assign(new Error(m), { code });
const bad = (/** @type {string} */ m) => { throw err("invalid_request", m); };

/** "provider:mapId" → ref, normalised like every other song key. @param {string} key */
export function parseSongKey(key) {
  const i = String(key).indexOf(":");
  if (i < 1 || i === key.length - 1) bad(`song key must be provider:mapId, got ${key}`);
  const provider = key.slice(0, i);
  let mapId = key.slice(i + 1);
  if (!["beatsaver", "youtube", "upload"].includes(provider)) bad(`unknown provider in ${key}`);
  if (provider === "upload") { mapId = mapId.toLowerCase(); if (!/^[0-9a-f]{64}$/.test(mapId)) bad(`upload keys are upload:<sha256>, got ${key}`); }
  const norm = songKey({ provider, mapId });
  return { provider, mapId: norm.slice(provider.length + 1), key: norm };
}

/** U.S. federal holidays, including Friday/Monday observance, on a UTC calendar.
 * This is the service's operational calendar convention, not legal certification.
 * @param {number} year */
function federalHolidays(year) {
  const holidays = new Set();
  // Adjacent years cover New Year's Day observed on the preceding December31.
  for (const y of [year - 1, year, year + 1]) {
    for (const [month, day] of [[0, 1], [5, 19], [6, 4], [10, 11], [11, 25]]) {
      let t = Date.UTC(y, month, day);
      const weekday = new Date(t).getUTCDay();
      if (weekday === 6) t -= DAY;
      if (weekday === 0) t += DAY;
      holidays.add(t);
    }
  }
  /** @param {number} month @param {number} weekday @param {number} ordinal */
  const nth = (month, weekday, ordinal) => Date.UTC(year, month, 1 + (7 + weekday - new Date(Date.UTC(year, month, 1)).getUTCDay()) % 7 + 7 * (ordinal - 1));
  holidays.add(nth(0, 1, 3)); // Martin Luther King Jr. Day
  holidays.add(nth(1, 1, 3)); // Washington's Birthday
  const may31 = Date.UTC(year, 4, 31);
  holidays.add(may31 - ((new Date(may31).getUTCDay() + 6) % 7) * DAY); // Memorial Day
  holidays.add(nth(8, 1, 1)); // Labor Day
  holidays.add(nth(9, 1, 2)); // Columbus Day
  holidays.add(nth(10, 4, 4)); // Thanksgiving Day
  return holidays;
}

/** Add business days: Mon–Fri excluding U.S. federal observed holidays, UTC.
 * Preserve the receipt's UTC time of day; no request-supplied clock is used.
 * @param {number} t @param {number} n */
export function addBusinessDays(t, n) {
  if (!Number.isFinite(t) || !Number.isInteger(n) || n < 0) bad("Business-day arithmetic requires a valid time and nonnegative whole days");
  let x = t, left = n;
  const calendars = new Map();
  while (left > 0) {
    x += DAY;
    const d = new Date(x), year = d.getUTCFullYear(), weekday = d.getUTCDay();
    if (!calendars.has(year)) calendars.set(year, federalHolidays(year));
    const date = Date.UTC(year, d.getUTCMonth(), d.getUTCDate());
    if (weekday !== 0 && weekday !== 6 && !calendars.get(year).has(date)) left--;
  }
  return x;
}

/**
 * @typedef {{ownersOf: (sha: string) => Promise<{athlete: string, objectKey?: string, bytes?: number, title?: string}[]>,
 *   markRemoved: (sha: string, o: {noticeId: string, at: string}) => Promise<{deleted?: {key: string, bytes?: number}[], athletes?: string[], playlists?: {owner: string, id: string}[], sharedWith?: string[]}>,
 *   clearRemoved: (sha: string, noticeId: string) => Promise<unknown>}} Library
 */

/**
 * @param {{social: import("./friend-graph.js").SocialItems,
 *   settings?: {all: () => Promise<Record<string, unknown>>},
 *   playlists: any,
 *   takedowns: {get: (provider: string, mapId: string) => Promise<any>},
 *   pipeline: {takedown: (ref: any, by: any) => Promise<any>, restore: (ref: any, by: any) => Promise<any>},
 *   chartsFor?: (provider: string, mapId: string) => Promise<any[]>,
 *   library?: Library,
 *   notify?: {transactional: (m: {athleteId?: string, to?: string, subject: string, text: string, copyright?: {noticeId: string, kind: "notice" | "counter_notice"}}) => Promise<any>},
 *   now?: () => number}} o
 */
export function createDmca({ social, settings, playlists, takedowns, pipeline, chartsFor, library, notify, now = Date.now }) {
  const conf = async () => ({ ...DEFAULTS, ...(settings ? await settings.all() : {}) });
  const iso = () => new Date(now()).toISOString();
  const P = (/** @type {string} */ a) => `ath#${a}`;
  const getNotice = async (/** @type {string} */ id) => social.get("dmca", `notice#${id}`);
  const putNotice = async (/** @type {any} */ n) => social.put("dmca", `notice#${n.id}`, n);
  const dayOf = (/** @type {number} */ t) => new Date(t).toISOString().slice(0, 10);
  const blocked = async (/** @type {string} */ key) => { const r = parseSongKey(key); return Boolean(await takedowns.get(r.provider, r.mapId)); };

  async function mustNotice(/** @type {string} */ id) {
    const n = await getNotice(id);
    if (!n) throw err("provider_not_found", `no notice ${id}`);
    return n;
  }

  // ---------- inbox ----------
  /** @param {string} a @param {{kind: string, title: string, body: string, link?: string}} m */
  async function notifyInbox(a, m) {
    const id = `${iso().replace(/[:.]/g, "")}-${randomInt(1e6)}`;
    await social.put(P(a), `inbox#${id}`, { kind: m.kind, title: m.title, body: m.body, ...(m.link ? { link: m.link } : {}), at: iso(), read: false });
    return id;
  }

  // ---------- strikes ----------
  /** @param {string} a */
  async function strikes(a) { return social.query(P(a), "strike#"); }
  /** @param {string} a */
  async function uploadsAllowed(a) {
    const limit = 3, since = now() - 365 * DAY;
    // Historical allegations are not evidence of a human confirmation.
    const active = (await strikes(a)).filter((s) => s.status === "confirmed" && s.review?.decision === "confirmed" && Date.parse(s.at) >= since && Date.parse(s.at) <= now()).length;
    return { allowed: active < limit, strikes: active, limit };
  }

  /** Human review of one uploader's allegation; never inferred from takedown or lawsuit. */
  async function reviewStrike(/** @type {string} */ a, /** @type {any} */ b, /** @type {string} */ by) {
    if (!b || !["confirmed", "reversed"].includes(b.decision) || typeof b.reason !== "string" || !b.reason.trim()) bad("decision (confirmed or reversed) and review reason are required");
    const n = await mustNotice(String(b.noticeId ?? ""));
    if ((!["actioned", "closed"].includes(n.status) && !(n.status === "counter_received" && b.decision === "reversed")) || !n.result?.uploaders?.includes(a)) bad("Only reviewed actioned material belonging to this uploader can receive a strike decision; disputed material cannot be confirmed");
    const s = await social.get(P(a), `strike#${n.id}`);
    if (!s) bad("No allegation record exists; historical confirmation must not be invented");
    if (s.status === b.decision) return s;
    if (s.status === "reversed") bad("A reversed strike cannot be reconfirmed");
    const review = { at: iso(), by, decision: b.decision, reason: b.reason.trim() };
    const next = { ...s, status: b.decision, review };
    await social.put(P(a), `strike#${n.id}`, next);
    n.log.push({ ...review, action: "strike_review", athlete: a });
    await putNotice(n);
    return next;
  }

  /** Separate human termination decision; account data and billing are untouched. */
  async function reviewAccount(/** @type {string} */ a, /** @type {any} */ b, /** @type {string} */ by) {
    if (!b || !["terminate", "reinstate"].includes(b.decision) || typeof b.reason !== "string" || !b.reason.trim()) bad("decision (terminate or reinstate) and review reason are required");
    const standing = await uploadsAllowed(a);
    if (b.decision === "terminate" && standing.strikes < 3) bad("Termination requires three active confirmed infringements in365 days");
    if (b.decision === "reinstate" && standing.strikes >= 3) bad("Resolve disputed or reversed strikes before reinstatement");
    const old = await social.get(P(a), "dmca-account");
    const terminated = b.decision === "terminate";
    if (Boolean(old?.terminated) === terminated) return old ?? { terminated: false };
    const event = { at: iso(), by, decision: b.decision, reason: b.reason.trim(), strikes: standing.strikes };
    const next = { terminated, ...event, log: [...(old?.log ?? []), event] };
    await social.put(P(a), "dmca-account", next);
    if (notify) await notify.transactional({ athleteId: a, subject: terminated ? "[AeroBeat-DMCA] account terminated after copyright review" : "[AeroBeat-DMCA] account reinstated after copyright review", text: terminated ? "After human review of three confirmed infringements within365 days, your AeroBeat account and service access have been terminated. Your account data has not been deleted. Billing management remains available. Contact copyright support to dispute the decision." : "After human review of your copyright standing, your AeroBeat account access has been reinstated." });
    await notifyInbox(a, { kind: "dmca_account", title: terminated ? "AeroBeat account terminated" : "AeroBeat account reinstated", body: terminated ? "After human review of three confirmed infringements within365 days, your AeroBeat account and service access have been terminated. Contact copyright support to dispute this decision. Your account data has not been deleted." : "After human review, your AeroBeat account access has been reinstated.", link: TEXT.helpLink });
    return next;
  }

  // ---------- planning ----------
  /** The archive candidates a removed playlist can be replaced with, best first. @param {Set<string>} removing @param {Set<string>} newlyBlocked */
  async function replacementCandidates(removing, newlyBlocked) {
    const c = await conf();
    const today = await playlists.today();
    const gap = Number(c["dmca.replacementGapDays"]);
    const recent = new Set();
    const start = Date.parse(`${today}T00:00:00Z`);
    for (let i = -gap; i <= gap; i++) { const id = await playlists.store.getDay(dayOf(start + i * DAY)); if (id) recent.add(id); }
    /** @type {any[]} */ const out = [], recentOk = [];
    for (const p of await playlists.archive()) {
      if (removing.has(p.id)) continue;
      let ok = true;
      for (const s of p.songs) { const k = songKey(s); if (newlyBlocked.has(k) || await blocked(k)) { ok = false; break; } }
      if (ok) (recent.has(p.id) ? recentOk : out).push(p);
    }
    // Least recently released first (the same rule as the daily fallback). Playlists on the
    // calendar within the gap are a last resort: a repeat beats an empty day.
    const byDate = (/** @type {any} */ a, /** @type {any} */ b) => String(a.date).localeCompare(String(b.date));
    return [...out.sort(byDate), ...recentOk.sort(byDate)];
  }

  /** Work out everything an action would do; writes nothing. @param {any} n */
  async function plan(n) {
    if (!n.items?.length) bad("An operator must resolve the reported material before planning or taking action");
    const songKeys = [...new Set((n.items ?? []).filter((/** @type {any} */ i) => i.kind === "song").map((/** @type {any} */ i) => parseSongKey(i.key).key))];
    const songSet = new Set(songKeys);
    const today = await playlists.today();
    /** @type {any[]} */ const songs = [];
    const uploaders = new Map();
    for (const key of songKeys) {
      const ref = parseSongKey(key);
      const charts = chartsFor ? await chartsFor(ref.provider, ref.mapId) : [];
      const owners = ref.provider === "upload" && library ? await library.ownersOf(ref.mapId) : [];
      for (const o of owners) uploaders.set(o.athlete, [...(uploaders.get(o.athlete) ?? []), { key, title: o.title }]);
      songs.push({ key, alreadyTombstoned: await blocked(key), charts: charts.length,
        objects: [...charts.flatMap((r) => [r.packageBlobKey, r.audioBlobKey, r.rawChartsKey].filter(Boolean).map((k) => ({ key: k }))),
          ...owners.filter((o) => o.objectKey).map((o) => ({ key: /** @type {string} */ (o.objectKey), bytes: o.bytes ?? null }))],
        uploaders: owners.length });
    }
    const explicit = new Set((n.items ?? []).filter((/** @type {any} */ i) => i.kind === "playlist").map((/** @type {any} */ i) => String(i.id)));
    const all = await playlists.store.all();
    for (const id of explicit) if (!all.some((/** @type {any} */ p) => p.id === id)) bad(`no playlist ${id}`);
    const affected = all.filter((/** @type {any} */ p) => p.status !== "removed" && p.status !== "rejected" && (explicit.has(p.id) || p.songs.some((/** @type {any} */ s) => songSet.has(songKey(s)))));
    const removing = new Set(affected.map((/** @type {any} */ p) => p.id));
    const candidates = await replacementCandidates(removing, songSet);
    const used = new Set();
    const pick = () => { const c = candidates.find((p) => !used.has(p.id)); if (c) used.add(c.id); return c ?? null; };
    /** @type {any[]} */ const days = [];
    /** @type {any[]} */ const plRows = [];
    for (const p of affected) {
      const ownDay = p.date && p.date >= today && (await playlists.store.getDay(p.date)) === p.id ? p.date : null;
      const repl = ownDay ? pick() : (candidates.find((c) => !used.has(c.id)) ?? candidates[0] ?? null);
      if (ownDay) days.push({ date: ownDay, from: p.id, to: repl?.id ?? null, toTitle: repl?.title ?? null });
      plRows.push({ id: p.id, title: p.title, status: p.status, date: p.date ?? null, replacement: repl ? { id: repl.id, title: repl.title } : null,
        songs: p.songs.filter((/** @type {any} */ s) => songSet.has(songKey(s))).map((/** @type {any} */ s) => songKey(s)) });
    }
    // Today's daily served by the fallback rule from a playlist we are removing: the fallback
    // skips removed playlists by itself; it is listed so the operator sees it.
    const d = await playlists.daily();
    const dailyFallbackHit = Boolean(d?.fallback && removing.has(d.id));
    const sample = songs[0];
    return {
      notice: { id: n.id, status: n.status, claimant: n.claimant?.name ?? null, work: n.work ?? null },
      songs, playlists: plRows, days, dailyFallbackHit,
      unreplacedDays: days.filter((x) => !x.to).map((x) => x.date),
      notify: {
        uploaders: uploaders.size,
        uploaderText: sample && uploaders.size ? uploaderMessage(sample.key, n.claimant?.name) : null,
        holderText: TEXT.songRemoved,
      },
      strikes: { athletes: uploaders.size, pendingAllegations: uploaders.size, uploadsTurnedOff: 0, requiresHumanConfirmation: true },
    };
  }

  /** @param {string} title @param {string | undefined} claimant */
  function uploaderMessage(title, claimant) {
    return `We removed '${title}' from your library after a copyright notice from ${claimant ?? "a rights holder"}. If you believe this was a mistake, you can send a counter-notice: https://www.aerobeat-workouts.com${TEXT.helpLink}#counter-notice. A notice is an allegation, not a confirmed infringement. Three active human-confirmed infringements within365 days lead to account and service termination following human review.`;
  }

  // ---------- actions ----------
  /** Validate a notice body into a notice record (not stored). @param {any} b @param {string} by @param {boolean} [unresolved] */
  async function parseNotice(b, by, unresolved = false) {
    if (!b || typeof b !== "object") bad("body must be an object");
    const name = String(b.claimant?.name ?? "").trim();
    if (!name) bad("claimant.name is required");
    if (!Array.isArray(b.items) || (!unresolved && b.items.length === 0)) bad("items must list at least one song or playlist");
    const items = b.items.map((/** @type {any} */ i) => {
      if (i?.kind === "song") return { kind: "song", key: parseSongKey(String(i.key)).key };
      if (i?.kind === "playlist" && typeof i.id === "string" && i.id) return { kind: "playlist", id: i.id };
      return bad("each item is {kind: 'song', key} or {kind: 'playlist', id}");
    });
    const id = b.id ?? `n-${iso().slice(0, 10).replace(/-/g, "")}-${randomInt(1e6).toString().padStart(6, "0")}`;
    if (!/^[a-z0-9][a-z0-9-]{2,63}$/.test(id)) bad("id must be lowercase letters, digits and dashes");
    const n = { id, receivedAt: b.receivedAt ?? iso(), claimant: { name, ...(b.claimant?.contact ? { contact: String(b.claimant.contact) } : {}) },
      work: b.work ? String(b.work) : null, urls: Array.isArray(b.urls) ? b.urls.map(String) : [], items, status: "received", log: [{ at: iso(), by, action: "received" }] };
    return n;
  }
  /** @param {any} b @param {string} by */
  async function receive(b, by) {
    const n = await parseNotice(b, by);
    if (await getNotice(n.id)) bad(`notice ${n.id} already exists`);
    await putNotice(n);
    return n;
  }

  /** Public legal locator: released metadata only, never playback/private data. @param {string} id */
  async function locatePlaylist(id) {
    // Reuse the shared counter seam; a global60/minute cap avoids collecting IPs.
    if (await social.bump(`dmca-locator#${Math.floor(now() / 60_000)}`, 120) > 60) throw err("rate_limited", "Too many copyright playlist lookups; wait a minute or enter the material location manually");
    const p = (await playlists.archive()).find((/** @type {any} */ row) => row.id === id);
    if (!p) throw err("provider_not_found", "No released playlist with that ID");
    const songs = p.songs.map((/** @type {any} */ s) => {
      if (!["beatsaver", "youtube", "upload"].includes(s.provider)) return null;
      const mapId = songKey(s).slice(s.provider.length + 1);
      if (!/^[A-Za-z0-9_-]+$/.test(mapId)) return null; // Never project a stored URL as a song ID.
      return { provider: s.provider, mapId, title: typeof s.title === "string" ? s.title : "", artist: typeof s.artist === "string" ? s.artist : "" };
    }).filter(Boolean);
    return { id, title: typeof p.title === "string" ? p.title : id, songs };
  }

  /** A public notice is received for review, never actioned on submission. @param {any} b */
  async function receivePublic(b) {
    if (!b || typeof b !== "object" || Array.isArray(b)) bad("body must be an object");
    if (new TextEncoder().encode(JSON.stringify(b)).byteLength > 65_536) bad("Notice is too large; keep the total submission below64KiB.");
    /** @param {unknown} value @param {string} field @param {number} max */
    const text = (value, field, max) => {
      if (typeof value !== "string" || !value.trim() || value.length > max) bad(`${field} is required and must be at most ${max} characters`);
      return /** @type {string} */ (value).trim();
    };
    const name = text(b.claimant?.name, "claimant.name", 200);
    const email = text(b.claimant?.email, "claimant.email", 320);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad("claimant.email must be a valid email address");
    const address = text(b.claimant?.address, "claimant.address", 2000);
    const phone = text(b.claimant?.phone, "claimant.phone", 80);
    const work = text(b.work, "work", 8000);
    const locations = text(b.locations, "locations", 12000);
    const signature = text(b.signature, "signature", 200);
    if (b.statements?.goodFaith !== true || b.statements?.accuracyAuthority !== true) bad("Both copyright-notice statements must be affirmed");
    /** @type {{playlistId?: string, playlistSource?: "aerobeat" | "beatsaver", songKeys?: string[]}} */
    const context = {};
    if (b.context !== undefined) {
      if (!b.context || typeof b.context !== "object" || Array.isArray(b.context)) bad("context must be an object");
      if (b.context.playlistSource !== undefined) {
        if (!["aerobeat", "beatsaver"].includes(b.context.playlistSource)) bad("context.playlistSource must be aerobeat or beatsaver");
        context.playlistSource = b.context.playlistSource;
      }
      if (b.context.playlistId !== undefined) context.playlistId = text(b.context.playlistId, "context.playlistId", 256);
      if (b.context.songKeys !== undefined) {
        if (!Array.isArray(b.context.songKeys) || b.context.songKeys.length > 100) bad("context.songKeys must contain at most100 songs");
        context.songKeys = [...new Set(/** @type {unknown[]} */ (b.context.songKeys).map((key) => text(key, "context.songKeys entry", 256)))];
      }
    }
    // Public hints are not resolved removal targets. Only an operator may map items.
    const n = await parseNotice({ claimant: { name, contact: email }, work, items: [] }, "public-web", true);
    Object.assign(n, { source: "public-web", claimant: { name, contact: email, email, address, phone }, locations, signature, context,
      statements: {
        goodFaith: "I have a good-faith belief that use of the material in the manner complained of is not authorized by the copyright owner, its agent, or the law.",
        accuracyAuthority: "The information in this notice is accurate and, under penalty of perjury, I am the owner, or am authorized to act on behalf of the owner, of an exclusive right that is allegedly infringed.",
      } });
    if (await getNotice(n.id)) bad(`notice ${n.id} already exists`);
    await putNotice(n);
    return { id: n.id, status: n.status };
  }

  /** Map a received notice to material after operator review. @param {string} id @param {any} items @param {string} by */
  async function resolveItems(id, items, by) {
    const n = await mustNotice(id);
    if (n.status !== "received") bad(`notice ${id} is ${n.status}`);
    const parsed = await parseNotice({ ...n, items }, by);
    n.items = parsed.items;
    n.log.push({ at: iso(), by, action: "items_resolved", count: n.items.length });
    await putNotice(n);
    return n;
  }

  /** @param {string} id @param {string} by */
  async function action(id, by) {
    const n = await mustNotice(id);
    if (n.status !== "received") bad(`notice ${id} is ${n.status}`);
    const p = await plan(n);
    const at = iso();
    // 1. Tombstone before retaining inaccessible charts and private library audio.
    /** @type {Map<string, {key: string, title: string}[]>} */ const uploaders = new Map();
    const holders = new Set();
    /** @type {any[]} */ const deleted = [];
    for (const s of p.songs) {
      const ref = parseSongKey(s.key);
      if (!s.alreadyTombstoned) await pipeline.takedown(ref, { actor: by, reason: `dmca ${id}`, retain: true });
      if (ref.provider === "upload" && library) {
        const owners = await library.ownersOf(ref.mapId);
        const r = await library.markRemoved(ref.mapId, { noticeId: id, at });
        deleted.push(...(r.deleted ?? []));
        for (const o of owners) uploaders.set(o.athlete, [...(uploaders.get(o.athlete) ?? []), { key: s.key, title: o.title ?? s.key }]);
        for (const a of r.athletes ?? []) if (!uploaders.has(a)) uploaders.set(a, [{ key: s.key, title: s.key }]);
        for (const a of r.sharedWith ?? []) holders.add(a);
      }
    }
    // 2–3. Remove affected AeroBeat playlists; re-point their calendar days.
    for (const row of p.playlists) {
      const pl = await playlists.store.get(row.id);
      pl.removed = { reason: "copyright", noticeId: id, at, previousStatus: pl.status, replacementId: row.replacement?.id ?? null };
      pl.log.push({ at, by, from: pl.status, to: "removed", reason: `dmca ${id}` });
      pl.status = "removed";
      await playlists.store.put(pl);
    }
    for (const d of p.days) {
      await playlists.store.setDay(d.date, d.to);
      await social.put("dmca", `swap#${d.date}`, { from: d.from, to: d.to, noticeId: id, at });
    }
    // 4. Record pending allegations. 5. Tell uploaders and other holders.
    const notificationIds = [];
    for (const [a, songs] of uploaders) {
      await social.put(P(a), `strike#${id}`, { noticeId: id, songs: songs.map((s) => s.key), at, status: "pending" });
      for (const s of songs) {
        const body = uploaderMessage(s.title, n.claimant.name);
        await notifyInbox(a, { kind: "dmca_removed", title: "A song was removed after a copyright notice", body, link: TEXT.helpLink });
        if (notify) {
          const queued = await notify.transactional({ athleteId: a, subject: "[AeroBeat-DMCA] a song was removed after a copyright notice", text: body, copyright: { noticeId: id, kind: "notice" } });
          if (queued?.notificationId) notificationIds.push(queued.notificationId);
        }
      }
    }
    for (const a of holders) if (!uploaders.has(a)) await notifyInbox(a, { kind: "dmca_removed", title: "A song in a shared playlist was removed", body: `A song in a playlist shared with you was ${TEXT.songRemoved.toLowerCase()}`, link: TEXT.helpLink });
    n.status = "actioned";
    n.actionedAt = at;
    n.result = { songs: p.songs.map((s) => s.key), playlists: p.playlists.map((x) => ({ id: x.id, replacement: x.replacement?.id ?? null })), days: p.days,
      unreplacedDays: p.unreplacedDays, deletedObjects: deleted.length, retainedObjects: p.songs.reduce((m, s) => m + s.objects.length, 0), uploaders: [...uploaders.keys()], holders: holders.size, notificationIds };
    n.log.push({ at, by, action: "actioned", notificationIds });
    await putNotice(n);
    // The summary for the coordinator/operator is the response body.
    return { notice: n, plan: p };
  }

  /** @param {string} id @param {string} by @param {string} reason */
  async function reject(id, by, reason) {
    const n = await mustNotice(id);
    if (n.status !== "received") bad(`notice ${id} is ${n.status}`);
    if (!reason) bad("a reason is required (which §512(c)(3) element is missing)");
    Object.assign(n, { status: "closed", rejectedReason: reason });
    n.log.push({ at: iso(), by, action: "rejected", reason });
    await putNotice(n);
    return n;
  }

  /** @param {string} id @param {any} b @param {string} by */
  async function counter(id, b, by) {
    const n = await mustNotice(id);
    if (n.status !== "actioned") bad(`notice ${id} is ${n.status}; counter-notices apply to actioned notices`);
    if (!b || typeof b !== "object" || Array.isArray(b) || b.testClockBusinessDays !== undefined) bad("A full counter-notice is required; test clocks are not accepted");
    /** @param {any} value @param {string} field @param {number} max */
    const text = (value, field, max) => { if (typeof value !== "string" || !value.trim() || value.length > max) bad(`${field} is required (maximum ${max} characters)`); return value.trim(); };
    const from = { name: text(b.from?.name, "from.name", 200), email: text(b.from?.email, "from.email", 320), address: text(b.from?.address, "from.address", 2000), phone: text(b.from?.phone, "from.phone", 80) };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from.email)) bad("from.email must be valid");
    const material = text(b.material, "material (removed material and its former location)", 12000);
    const signature = text(b.signature, "signature", 200);
    const jurisdiction = text(b.jurisdiction, "jurisdiction (applicable federal district court)", 2000);
    if (b.statements?.mistakePerjury !== true || b.statements?.jurisdictionConsent !== true || b.statements?.serviceConsent !== true) bad("Affirm mistake under penalty of perjury, federal jurisdiction consent and acceptance of service");
    const after = addBusinessDays(now(), 10), by14 = addBusinessDays(now(), 14);
    n.counter = { receivedAt: iso(), validationVersion: 1, from, material, signature, jurisdiction,
      statements: { mistakePerjury: "I swear, under penalty of perjury, that I have a good-faith belief that the material was removed or disabled as a result of mistake or misidentification.", jurisdictionConsent: "I consent to the jurisdiction of the Federal District Court for the judicial district in which my address is located, or, if my address is outside the United States, any judicial district in which the service provider may be found.", serviceConsent: "I will accept service of process from the person who provided the copyright notification or an agent of that person." },
      restoreAfter: new Date(after).toISOString(), restoreBy: new Date(by14).toISOString() };
    n.status = "counter_received";
    for (const a of n.result?.uploaders ?? []) {
      const s = await social.get(P(a), `strike#${id}`);
      if (s) await social.put(P(a), `strike#${id}`, { ...s, status: s.status === "reversed" ? "reversed" : "disputed", beforeDispute: s.status });
    }
    // §512(g)(2)(B): send the claimant a copy. Queued until email sending is on.
    if (notify && n.claimant.contact && /@/.test(n.claimant.contact)) {
      const queued = await notify.transactional({ to: n.claimant.contact, subject: `[AeroBeat-DMCA] Counter-notice for your copyright notice ${id}`, copyright: { noticeId: id, kind: "counter_notice" },
        text: `We received a counter-notice for the material you asked us to remove (notice ${id}). Unless you tell us you have filed a court action, we will restore it after ${n.counter.restoreAfter.slice(0, 10)}.\n\nComplete counter-notice copy:\n${JSON.stringify(n.counter, null, 2)}` });
      n.counter.claimantCopy = "queued";
      if (queued?.notificationId) n.counter.notificationId = queued.notificationId;
    }
    n.log.push({ at: iso(), by, action: "counter_received", ...(n.counter.notificationId ? { notificationId: n.counter.notificationId } : {}) });
    await putNotice(n);
    return n;
  }

  /** @param {string} id @param {any} b @param {string} by */
  async function lawsuit(id, b, by) {
    const n = await mustNotice(id);
    if (n.status !== "counter_received" && n.status !== "actioned") bad(`notice ${id} is ${n.status}`);
    if (typeof b?.note !== "string" || !b.note.trim()) bad("Court action details are required");
    n.lawsuit = { at: iso(), by, note: b.note.trim() };
    n.status = "closed";
    for (const a of n.result?.uploaders ?? []) { const s = await social.get(P(a), `strike#${id}`); if (s) await social.put(P(a), `strike#${id}`, { ...s, status: s.status === "disputed" ? "pending" : s.status }); }
    n.log.push({ at: iso(), by, action: "lawsuit" });
    await putNotice(n);
    return n;
  }

  /** Restore everything a notice removed. @param {any} n @param {string} by */
  async function restore(n, by) {
    const at = iso();
    const otherNotices = (await social.query("dmca", "notice#")).filter((x) => x.id !== n.id && x.status !== "restored" && x.result);
    const restoredSongs = [], heldSongs = [];
    for (const key of n.result?.songs ?? []) {
      const ref = parseSongKey(key);
      const tombstone = await takedowns.get(ref.provider, ref.mapId);
      const otherHold = otherNotices.some((x) => x.result.songs?.includes(key));
      const independentHold = tombstone && !String(tombstone.reason).startsWith("dmca ");
      // Only lift global removal after every legal hold clears. Private quarantine
      // is finalized afterward, so a still-live old URL never bypasses another hold.
      if (!otherHold && !independentHold) await pipeline.restore(ref, { actor: by, reason: `dmca ${n.id} counter-notice restore` });
      if (ref.provider === "upload" && library) await library.clearRemoved(ref.mapId, n.id);
      if (otherHold || independentHold) { heldSongs.push(key); continue; }
      restoredSongs.push(key);
    }
    for (const r of n.result?.playlists ?? []) {
      const pl = await playlists.store.get(r.id);
      if (!pl || pl.status !== "removed" || pl.removed?.noticeId !== n.id) continue;
      const prev = pl.removed.previousStatus;
      pl.log.push({ at, by, from: "removed", to: prev, reason: `dmca ${n.id} restored` });
      pl.status = prev;
      pl.restored = { noticeId: n.id, at };
      delete pl.removed;
      await playlists.store.put(pl);
    }
    const accountReviewRequired = [];
    for (const a of n.result?.uploaders ?? []) {
      const s = await social.get(P(a), `strike#${n.id}`);
      if (s) await social.put(P(a), `strike#${n.id}`, { ...s, status: "reversed", reversal: { at, by, reason: "counter-notice put-back", restoredSongs, heldSongs } });
      if ((await social.get(P(a), "dmca-account"))?.terminated) {
        const standing = await uploadsAllowed(a);
        accountReviewRequired.push({ athlete: a, terminated: true, confirmedStrikes: standing.strikes, belowTerminationThreshold: standing.strikes < 3, reason: "Content put-back does not reinstate account/service access; separate human account review is required" });
      }
      await notifyInbox(a, { kind: "dmca_restored", title: "Counter-notice reviewed", body: heldSongs.length ? "This notice's hold has ended. Other copyright holds still prevent access to some material. The strike for this notice was reversed." : "The original content is back in your library without reupload. The strike for this notice was reversed. Any account termination requires separate human reinstatement review.", link: TEXT.helpLink });
    }
    n.status = "restored";
    n.restoredAt = at;
    n.restoration = { restoredSongs, heldSongs, accountReviewRequired };
    n.log.push({ at, by, action: "restored", restoredSongs, heldSongs, accountReviewRequired });
    await putNotice(n);
    return n;
  }

  /** Eligibility is shared by exact operator put-back and the unchanged nightly scope. @param {any} n */
  function eligibleForRestore(n) {
    return n.status === "counter_received" && n.counter?.validationVersion === 1 && !n.lawsuit
      && Number.isFinite(Date.parse(n.counter.receivedAt)) && Date.parse(n.counter.restoreAfter) <= now()
      && addBusinessDays(Date.parse(n.counter.receivedAt), 10) <= now();
  }

  /** Restore only the named notice; never dispatch the global runner.
   * @param {string} id @param {string} by */
  async function restoreNotice(id, by) {
    const n = await mustNotice(id);
    if (!eligibleForRestore(n)) bad("Put-back requires an actioned notice with a full validated counter-notice, at least10 business days elapsed, and no court action");
    return restore(n, by);
  }

  /** Nightly: restore notices whose counter-notice clock has run out without a lawsuit. @param {string} [by] */
  async function run(by = "dmca-nightly") {
    /** @type {string[]} */ const restored = [];
    const accountReviewRequired = [];
    for (const n of await social.query("dmca", "notice#")) {
      if (eligibleForRestore(n)) {
        await restore(n, by); restored.push(n.id);
        accountReviewRequired.push(...n.restoration.accountReviewRequired.map((r) => ({ noticeId: n.id, ...r })));
      }
    }
    return { restored, ...(accountReviewRequired.length ? { accountReviewRequired } : {}) };
  }

  return {
    TEXT, notifyInbox, uploadsAllowed, strikes, plan: async (/** @type {string} */ id) => plan(await mustNotice(id)),
    /** Dry run for a notice that has not been recorded. Writes nothing. @param {any} b */
    planBody: async (b) => plan(await parseNotice(b, "dry-run")),
    receive, receivePublic, locatePlaylist, resolveItems, action, reject, counter, lawsuit, run, restoreNotice, reviewStrike, reviewAccount,
    accountStatus: async (/** @type {string} */ a) => (await social.get(P(a), "dmca-account")) ?? { terminated: false },
    get: getNotice,
    async list() { return (await social.query("dmca", "notice#")).map(({ sk: _sk, ...n }) => n).sort((a, b) => String(b.receivedAt).localeCompare(String(a.receivedAt))); },
    /** The swap record for a calendar day, if a removal re-pointed it. @param {string} date */
    async swapped(date) { return social.get("dmca", `swap#${date}`); },
    /** Delete a notice and its swap rows (rehearsal cleanup only). @param {string} id */
    async purge(id) {
      const n = await getNotice(id);
      for (const d of n?.result?.days ?? []) await social.del("dmca", `swap#${d.date}`);
      await social.del("dmca", `notice#${id}`);
      return { purged: Boolean(n) };
    },
    /** @param {string} a */
    async inbox(a) {
      const items = (await social.query(P(a), "inbox#")).map(({ sk, ...m }) => ({ id: String(sk).slice(6), ...m })).sort((x, y) => String(y.at).localeCompare(String(x.at)));
      return { items, unread: items.filter((m) => !m.read).length };
    },
    /** @param {string} a @param {string} id */
    async markRead(a, id) {
      const m = await social.get(P(a), `inbox#${id}`);
      if (!m) throw err("provider_not_found", "no such message");
      await social.put(P(a), `inbox#${id}`, { ...m, read: true });
      return { id, read: true };
    },
  };
}
