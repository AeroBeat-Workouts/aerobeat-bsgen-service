// @ts-check
// Friends, slice 2: age band and the social profile (handle, friend code, share switches).
// Plan: aerobeat-web-assembly/.plans/2026-12-01-friends-design.md (sections 1–4).
//
// - Age is asked at account setup and can be corrected later. Keep the age band and
//   optional birthday month/day, never the submitted year. Teens also keep adultFrom.
//   Under 13: no account.
// - Friends are on by default and every category is shared. Teens get locked defaults:
//   no handle search and no athlete score, until they turn 18.
// - Handles are "name#1234": 3–16 letters, digits or underscores, word-filtered, chosen
//   by the athlete (never pre-filled), changeable once every 30 days.
// - Friend codes are 6 characters with no look-alikes (no 0/O, 1/I/L), shown "K7QM-2P".

import { createHash, randomInt, randomUUID } from "node:crypto";
import { ServiceError } from "./errors.js";
import { stopSms, teenNotifyPreferences } from "./notify.js";
import { isOffensiveHandle } from "./handle-filter.js";
import { getFriendsModeration } from "./friends-moderation.js";

export const SHARE_KEYS = ["workouts", "streak", "week", "bests", "score"];
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // 31 characters
const HANDLE_RE = /^[A-Za-z0-9_]{3,16}$/;
const HANDLE_CHANGE_DAYS = 30;
// Reserved service identities retain their existing normalization/substrings;
// profanity is a separate pinned, exact-candidate policy (not substring matching).
const RESERVED = ["admin", "aerobeat", "moderator", "official"];
// Match short role names only in full so names like Devon and Modern stay usable.
const RESERVED_EXACT = new Set([
  "athlete", "gambitgames", "gambitgamesllc", "beatsaver",
  "system", "root", "superuser", "bot", "noreply", "security",
  "staff", "support", "helpdesk", "supportteam", "customersupport",
  "mod", "moderation", "owner", "dev", "developer", "devteam", "team",
]);

const bad = (/** @type {string} */ m) => { throw Object.assign(new Error(m), { code: "invalid_request" }); };

/**
 * Age band from a birth month and year, validating an optional Gregorian day.
 * Even with a known day, retain the conservative age boundary: the first day of the
 * month after their birth month.
 * @param {{month: unknown, year: unknown, day?: unknown}} b @param {number} now
 * @returns {{band: "adult" | "teen" | "under13", adultFrom?: string}}
 */
export function ageBand(b, now) {
  const month = Number(b?.month), year = Number(b?.year);
  const today = new Date(now), thisYear = today.getUTCFullYear();
  if (!Number.isInteger(month) || month < 1 || month > 12) bad("month must be 1–12");
  if (!Number.isInteger(year) || year < thisYear - 120 || year > thisYear) bad("year is out of range");
  if (Object.hasOwn(b, "day")) {
    const day = b.day;
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > daysInMonth) bad("day must be valid for that month and year");
  }
  // Whole months lived, counting the birth month as not yet complete.
  const months = (thisYear - year) * 12 + (today.getUTCMonth() + 1 - month) - 1;
  if (months < 0) bad("that date is in the future");
  const years = Math.floor(months / 12);
  if (years < 13) return { band: "under13" };
  if (years < 18) {
    // First month in which the athlete is certainly 18.
    const m = month % 12 + 1, y = year + 18 + (month === 12 ? 1 : 0);
    return { band: "teen", adultFrom: `${y}-${String(m).padStart(2, "0")}` };
  }
  return { band: "adult" };
}

/** A teen whose adultFrom month has arrived is an adult. @param {any} p @param {number} now */
export function currentBand(p, now) {
  if (p?.ageBand === "teen" && p.adultFrom && new Date(now).toISOString().slice(0, 7) >= p.adultFrom) return "adult";
  return p?.ageBand ?? null;
}

/** @param {string} name */
export function checkHandleName(name) {
  if (typeof name !== "string" || !HANDLE_RE.test(name)) bad("handle must be 3–16 letters, digits or underscores");
  const flat = name.toLowerCase().replace(/_/g, "").replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t");
  if (RESERVED_EXACT.has(flat) || RESERVED.some((w) => flat.includes(w)) || isOffensiveHandle(name)) bad("that handle isn't allowed; please choose another");
  return name;
}

export function newFriendCode() { let s = ""; for (let i = 0; i < 6; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]; return s; }
export const showCode = (/** @type {string} */ c) => `${c.slice(0, 4)}-${c.slice(4)}`;
export function handleNumber() { return String(randomInt(10000)).padStart(4, "0"); }

/** Defaults for a new profile: Friends on, everything shared; teens locked down. @param {"adult" | "teen"} band */
export function defaultProfile(band, adultFrom) {
  const teen = band === "teen";
  return {
    enabled: true,
    searchable: !teen,
    share: { workouts: true, streak: true, week: true, bests: true, score: !teen },
    ageBand: band, ...(adultFrom ? { adultFrom } : {}),
    // cylm5: each new profile gets its own Global epoch, so a rebuilt profile never matches
    // scores published under an earlier one (or the legacy "default" epoch).
    globalEpoch: randomUUID(),
  };
}

/**
 * Apply an athlete's changes to their profile. Teen locks hold: handle search and score
 * sharing can't be turned on. Unknown keys are refused.
 * @param {any} cur @param {any} body @param {number} now
 */
export function applyProfileChanges(cur, body, now) {
  if (!body || typeof body !== "object") bad("body must be an object");
  const teen = currentBand(cur, now) === "teen";
  const next = { ...cur, share: { ...cur.share } };
  for (const k of Object.keys(body)) if (!["enabled", "searchable", "share", "handle"].includes(k)) bad(`unknown field ${k}`);
  if (body.enabled !== undefined) { if (typeof body.enabled !== "boolean") bad("enabled must be true or false"); next.enabled = body.enabled; }
  if (body.searchable !== undefined) {
    if (typeof body.searchable !== "boolean") bad("searchable must be true or false");
    if (teen && body.searchable) bad("handle search is off for athletes under 18");
    next.searchable = body.searchable;
  }
  if (body.share !== undefined) {
    if (!body.share || typeof body.share !== "object") bad("share must be an object");
    for (const [k, v] of Object.entries(body.share)) {
      if (!SHARE_KEYS.includes(k)) bad(`unknown share category ${k}`);
      if (typeof v !== "boolean") bad(`share.${k} must be true or false`);
      if (teen && k === "score" && v) bad("athlete score sharing is off for athletes under 18");
      next.share[k] = v;
    }
  }
  return next;
}

// Weight is private health data (Washington MHMDA): own-account only, like birthday.
// Stored as canonical kg (1 decimal) plus the athlete's display unit. Setting it when
// none is saved needs explicit consent; each consent is kept on the profile.
export const WEIGHT_CONSENT_VERSION = "2026-12-28";
export const WEIGHT_CONSENT_TEXT = "I agree AeroBeat may store my weight privately to improve calorie estimates.";
export const WEIGHT_KG = Object.freeze({ min: 25, max: 300 });
const LB_KG = 0.45359237;

/** Validate {value, unit} and return canonical {kg, unit}. Messages never echo the value. @param {any} body */
export function checkWeight(body) {
  if (!body || typeof body !== "object") bad("body must be an object");
  for (const k of Object.keys(body)) if (!["value", "unit", "consent"].includes(k)) bad(`unknown field ${k}`);
  if (body.unit !== "kg" && body.unit !== "lb") bad("unit must be kg or lb");
  if (typeof body.value !== "number" || !Number.isFinite(body.value)) bad("value must be a number");
  const kg = Math.round((body.unit === "lb" ? body.value * LB_KG : body.value) * 10) / 10;
  if (kg < WEIGHT_KG.min || kg > WEIGHT_KG.max) bad(`weight must be ${WEIGHT_KG.min}–${WEIGHT_KG.max} kg (56–661 lb)`);
  return { kg, unit: body.unit };
}

/** May the handle change now? @param {any} p @param {number} now */
export function handleChangeAllowed(p, now) {
  if (!p.handle || !p.handleChangedAt) return true;
  return now - Date.parse(p.handleChangedAt) >= HANDLE_CHANGE_DAYS * 86_400_000;
}

/** What the athlete sees about their own profile. @param {any} p @param {number} now */
export function profileView(p, now) {
  const band = currentBand(p, now);
  return {
    enabled: p.enabled, handle: p.handle ? `${p.handle}#${p.number}` : null, code: p.code ? showCode(p.code) : null,
    searchable: p.searchable, share: p.share, ageBand: band,
    locks: band === "teen" ? ["searchable", "share.score"] : [],
    ...(p.moderation ? { moderation: p.moderation } : {}),
    ...(p.handleChangedAt ? { handleChangeableAt: new Date(Date.parse(p.handleChangedAt) + HANDLE_CHANGE_DAYS * 86_400_000).toISOString() } : {}),
  };
}

/**
 * Friends service, slice 2. Stores are vendor-neutral seams.
 * @param {{social: import("./friend-graph.js").SocialItems & {getProfile: (a: string) => Promise<any>, putProfile: (a: string, p: any, expected: any) => Promise<boolean>, deleteProfile: (a: string) => Promise<void>,
 *   saveHandle: (a: string, cur: any, next: any) => Promise<string>,
 *   claim: (key: string, athleteId: string) => Promise<boolean>, release: (key: string) => Promise<void>},
 *   removeAccount?: (athleteId: string) => Promise<void>, now?: () => number}} o
 */
export function createFriends({ social, removeAccount, now = Date.now }) {
  /** Claim a fresh unique key built by make(); retries on collision. @param {() => string} make @param {string} who */
  async function claimFresh(make, who) {
    for (let i = 0; i < 20; i++) { const k = make(); if (await social.claim(k, who)) return k; }
    throw Object.assign(new Error("could not allocate a unique value; try again"), { code: "internal" });
  }
  const stale = () => new ServiceError("input_stale", "Your profile changed. Reload and try again.");
  /** Standing is returned only in the athlete's own profile, never persisted in it.
   * @param {string} a @param {any} p */
  const ownView = async (a, p) => profileView({ ...p, moderation: await getFriendsModeration(social, a) }, now());
  return {
    /** @param {string} a */
    async get(a) { const p = await social.getProfile(a); return p ? { ...p, moderation: await getFriendsModeration(social, a) } : null; },

    /**
     * Set or correct age and optional birthday month/day. Never retain the submitted year.
     * Under 13 removes the account; band changes use the existing social item log.
     * @param {string} a @param {any} body
     */
    async setAge(a, body) {
      const t = now(), r = ageBand(body, t);
      if (r.band !== "adult") await stopSms(social, a, "age_change", t);
      const cur = await social.getProfile(a);
      const previous = currentBand(cur, t);
      if (r.band === "under13") {
        if (removeAccount) await removeAccount(a);
        await this.forget(a);
        if (previous) await social.put(`ath#${a}`, `audit#${new Date(t).toISOString()}#${randomUUID()}`, { action: "age_band_changed", from: previous, to: r.band, at: new Date(t).toISOString() });
        return { band: "under13", removed: Boolean(removeAccount) };
      }
      // Existing profiles retain identity and all choices. Becoming adult never opts in to Friends sharing;
      // Global is on by default for adults (cylm5) unless the athlete opted out.
      const p = cur ? { ...cur, ageBand: r.band } : {
        ...defaultProfile(r.band), code: (await claimFresh(() => `code#${newFriendCode()}`, a)).slice(5), createdAt: new Date(t).toISOString(),
      };
      if (Object.hasOwn(body, "day")) p.birthday = { month: Number(body.month), day: body.day };
      else if (p.birthday?.month !== Number(body.month)) delete p.birthday;
      if (r.adultFrom) p.adultFrom = r.adultFrom;
      else delete p.adultFrom;
      if (r.band === "teen") {
        p.searchable = false;
        p.share = { ...p.share, score: false };
        p.notify = teenNotifyPreferences(p);
      }
      if (!await social.putProfile(a, p, cur)) {
        if (!cur) await social.release(`code#${p.code}`);
        throw stale();
      }
      if (previous && previous !== r.band) await social.put(`ath#${a}`, `audit#${new Date(t).toISOString()}#${randomUUID()}`, { action: "age_band_changed", from: previous, to: r.band, at: new Date(t).toISOString() });
      return { band: r.band, profile: await ownView(a, p) };
    },

    /**
     * Set weight. Consent is required whenever no weight is saved (first set, or after
     * clearing) and is recorded with time and text version.
     * @param {string} a @param {any} body
     */
    async setWeight(a, body) {
      const w = checkWeight(body);
      const cur = await social.getProfile(a);
      if (!cur?.ageBand) throw Object.assign(new Error("age is required first"), { code: "age_required" });
      if (body.consent !== undefined && typeof body.consent !== "boolean") bad("consent must be true or false");
      if (!cur.weight && body.consent !== true) bad("tick the box to agree to storing your weight");
      const at = new Date(now()).toISOString();
      const next = { ...cur, weight: { ...w, updatedAt: at } };
      if (!cur.weight) next.weightConsents = [...(cur.weightConsents ?? []), { version: WEIGHT_CONSENT_VERSION, text: WEIGHT_CONSENT_TEXT, at }];
      if (!await social.putProfile(a, next, cur)) throw stale();
      return { weight: { kg: w.kg, unit: w.unit } };
    },

    /** Clear weight. Like SMS opt-out, consent records stay as proof; a new value needs new consent. @param {string} a */
    async clearWeight(a) {
      const cur = await social.getProfile(a);
      if (!cur?.ageBand) throw Object.assign(new Error("age is required first"), { code: "age_required" });
      if (cur.weight) {
        const { weight: _w, ...next } = cur;
        if (!await social.putProfile(a, next, cur)) throw stale();
      }
      return { weight: null };
    },

    /** @param {string} a @param {any} body */
    async update(a, body) {
      const cur = await social.getProfile(a);
      if (!cur?.ageBand) throw Object.assign(new Error("age is required first"), { code: "age_required" });
      let next = applyProfileChanges(cur, body, now());
      if (body.handle !== undefined) {
        const name = checkHandleName(body.handle);
        if (cur.handle !== name) {
          if (!handleChangeAllowed(cur, now())) bad("handles can be changed once every 30 days");
          const number = cur.handle?.toLowerCase() === name.toLowerCase() ? cur.number : handleNumber();
          next = { ...next, handle: name, number, handleChangedAt: new Date(now()).toISOString() };
        }
        const result = await social.saveHandle(a, cur, next);
        if (result === "taken") throw new ServiceError("handle_taken", "That handle is taken. Choose another.");
        if (result !== "saved") throw stale();
        return ownView(a, next);
      }
      if (!await social.putProfile(a, next, cur)) throw stale();
      return ownView(a, next);
    },

    /** New friend code; the old one stops working. @param {string} a */
    async rotateCode(a) {
      const cur = await social.getProfile(a);
      if (!cur?.ageBand) throw Object.assign(new Error("age is required first"), { code: "age_required" });
      const key = await claimFresh(() => `code#${newFriendCode()}`, a);
      const next = { ...cur, code: key.slice(5) };
      if (!await social.putProfile(a, next, cur)) {
        await social.release(key);
        throw stale();
      }
      if (cur.code) await social.release(`code#${cur.code}`);
      return ownView(a, next);
    },

    /** Admin: reset an offensive handle to athlete#nnnn. The old name stays claimed so it can't be reused. @param {string} a */
    async resetHandle(a) {
      const cur = await social.getProfile(a);
      if (!cur) throw Object.assign(new Error("no friends profile"), { code: "provider_not_found" });
      const key = await claimFresh(() => `handle#athlete#${handleNumber()}`, a);
      const next = { ...cur, handle: "athlete", number: key.split("#")[2], handleChangedAt: null, handleResetAt: new Date(now()).toISOString() };
      if (!await social.putProfile(a, next, cur)) throw stale();
      return ownView(a, next);
    },

    /** Reset only the handle that was actually reported. Stable allocation makes concurrent
     * decisions/retries for that conduct choose the same safe name; a later safe rename wins.
     * @param {string} a @param {{handle: string, changedAt: string | null}} snapshot */
    async resetReportedHandle(a, snapshot) {
      const matches = (p) => p && `${p.handle}#${p.number}` === snapshot.handle && (p.handleChangedAt ?? null) === snapshot.changedAt;
      if (!matches(await social.getProfile(a))) return { reset: false };
      const seed = createHash("sha256").update(JSON.stringify([a, snapshot.handle, snapshot.changedAt])).digest().readUInt32BE(0);
      let key;
      for (let i = 0; i < 20; i++) {
        const candidate = `handle#athlete#${String((seed + i) % 10000).padStart(4, "0")}`;
        if (await social.claim(candidate, a) || await social.owner(candidate) === a) { key = candidate; break; }
      }
      if (!key) throw Object.assign(new Error("could not allocate a safe handle; try again"), { code: "internal" });
      const cur = await social.getProfile(a);
      if (!matches(cur)) return { reset: false };
      const next = { ...cur, handle: "athlete", number: key.split("#")[2], handleChangedAt: null, handleResetAt: new Date(now()).toISOString() };
      if (!await social.putProfile(a, next, cur)) throw stale();
      return { reset: true, profile: await ownView(a, next) };
    },

    /**
     * Delete friends data: profile, handle and code. Self-service deletion keeps only the age
     * band with Friends off; account deletion keeps no profile.
     * @param {string} a @param {{keepAge?: boolean}} [o]
     */
    async forget(a, o = {}) {
      const cur = await social.getProfile(a);
      if (!cur) return;
      const next = o.keepAge && cur.ageBand ? { ...defaultProfile(cur.ageBand, cur.adultFrom), enabled: false, createdAt: new Date(now()).toISOString() } : null;
      // A stored Global opt-out survives a Friends reset.
      if (next && cur.globalOptOut === true) { delete next.globalEpoch; next.globalOptOut = true; }
      if (await social.saveHandle(a, cur, next) !== "saved") throw stale();
      if (cur.code) await social.release(`code#${cur.code}`);
    },
    view: (/** @type {any} */ p) => profileView(p, now()),
  };
}
