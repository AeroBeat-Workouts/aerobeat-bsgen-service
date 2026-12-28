// @ts-check
// Friends, slice 3: the friend graph. Plan: aerobeat-web-assembly/.plans/2026-12-01-friends-design.md §1, §3.
//
// Every route ends in a request the other athlete accepts or ignores. Friendships and
// requests are written on both athletes' partitions (ath#<id>). Blocks live only on the
// blocker's side and are never revealed: a request to someone who blocked you, or who has
// Friends off, answers "sent" and is silently dropped. Unknown and blocked lookups look
// identical. All limits are server settings.

import { randomBytes } from "node:crypto";
import { currentBand, showCode } from "./friends.js";
import { createReports } from "./reports.js";
import { createFriendsModeration, getFriendsModeration } from "./friends-moderation.js";

export const GRAPH_DEFAULTS = Object.freeze({
  "friends.max": 100,
  "friends.pendingOut": 20,
  "friends.requestsPerDay": 30,
  "friends.lookupsPerMinute": 10,
  "friends.inviteDays": 7,
  "friends.inviteUses": 10,
});
const REQUEST_DAYS = 30;
export const REPORT_REASONS = ["offensive_handle", "harassment", "cheating"];

const err = (/** @type {string} */ code, /** @type {string} */ m) => Object.assign(new Error(m), { code });
const bad = (/** @type {string} */ m) => { throw err("invalid_request", m); };
const sec = (/** @type {number} */ ms) => Math.floor(ms / 1000);

/**
 * @typedef {{getProfile: (a: string) => Promise<any>, owner: (k: string) => Promise<string | null>,
 *   claim: (key: string, value: string) => Promise<boolean>,
 *   put: (pk: string, sk: string, d: any, exp?: number) => Promise<void>, get: (pk: string, sk: string) => Promise<any>,
 *   del: (pk: string, sk: string) => Promise<void>, query: (pk: string, prefix: string) => Promise<any[]>,
 *   scan: (prefix: string) => Promise<any[]>, bump: (k: string, ttlSec: number) => Promise<number>}} SocialItems
 */

/**
 * @param {{social: SocialItems, settings?: {all: () => Promise<Record<string, unknown>>}, now?: () => number}} o
 */
export function createFriendGraph({ social, settings, now = Date.now }) {
  const P = (/** @type {string} */ a) => `ath#${a}`;
  const conf = async () => ({ ...GRAPH_DEFAULTS, ...(settings ? await settings.all() : {}) });
  const day = () => new Date(now()).toISOString().slice(0, 10);
  const reports = createReports({ social, now });
  const restricted = async (a) => (await getFriendsModeration(social, a)).restricted;

  /** A discoverable participant; moderation does not rewrite privacy/profile choices. @param {string} a */
  async function active(a) { const p = await social.getProfile(a); return p?.ageBand && p.enabled && !await restricted(a) ? p : null; }
  /** Safety listing/actions remain available to restricted athletes. @param {string} a @param {boolean} [safety] */
  async function mustBeActive(a, safety = false) {
    const p = await social.getProfile(a);
    if (!p?.ageBand) throw err("age_required", "age is required first");
    if (!p.enabled) bad("turn Friends on first");
    if (!safety && await restricted(a)) throw err("forbidden_tier", "Friends are restricted after three confirmed moderation strikes. Safety actions and private fitness/music remain available.");
    return p;
  }
  /** @param {string} a @param {string} b */
  const blocked = async (a, b) => Boolean(await social.get(P(a), `block#${b}`));
  /** @param {string} a @param {string} b */
  const areFriends = async (a, b) => Boolean(await social.get(P(a), `friend#${b}`));

  /** Rate-limit code/handle lookups per minute. @param {string} a */
  async function lookupLimit(a) {
    const c = await conf();
    const n = await social.bump(`look#${a}#${Math.floor(now() / 60_000)}`, 120);
    if (n > Number(c["friends.lookupsPerMinute"])) throw err("rate_limited", "too many lookups; wait a minute");
  }

  /** Resolve a target from {code | handle | invite}. Returns null when unknown. @param {string} a @param {any} b */
  async function resolveTarget(a, b) {
    if (typeof b?.code === "string") {
      await lookupLimit(a);
      const who = await social.owner(`code#${b.code.toUpperCase().replace(/[^A-Z0-9]/g, "")}`);
      return who && !await restricted(who) ? who : null;
    }
    if (typeof b?.handle === "string") {
      const me = await social.getProfile(a);
      if (currentBand(me, now()) === "teen") bad("handle search is off for athletes under 18");
      await lookupLimit(a);
      const m = /^([A-Za-z0-9_]{3,16})#(\d{4})$/.exec(b.handle.trim());
      if (!m) return null;
      const who = await social.owner(`handle#${m[1].toLowerCase()}#${m[2]}`);
      if (!who) return null;
      const p = await social.getProfile(who);
      // Teens and athletes who turned search off can't be found by handle.
      return p && p.searchable && p.handle?.toLowerCase() === m[1].toLowerCase() && p.number === m[2] && currentBand(p, now()) !== "teen" && !await restricted(who) ? who : null;
    }
    if (typeof b?.invite === "string") {
      const inv = await social.get(`invite#${b.invite}`, "invite");
      // A dead link is the opener's own input, so say so (TTL deletion can lag ~48h, so check exp too).
      if (!inv || inv.exp <= sec(now()) || inv.usesLeft <= 0) throw err("expired_token", "This invite link has expired or been used up. Ask your friend for a new one.");
      // Spend the use first so a restricted inviter's link runs out exactly like any other (no moderation tell).
      if (inv.athleteId !== a) await social.put(`invite#${b.invite}`, "invite", { ...inv, usesLeft: inv.usesLeft - 1 }, inv.exp);
      if (await restricted(inv.athleteId)) return null;
      return inv.athleteId;
    }
    bad("send one of code, handle or invite");
    return null;
  }

  /** Write a friendship on both sides; clear requests both ways. @param {string} a @param {string} b */
  async function befriend(a, b) {
    const at = new Date(now()).toISOString();
    await social.put(P(a), `friend#${b}`, { since: at });
    await social.put(P(b), `friend#${a}`, { since: at });
    for (const [x, y] of [[a, b], [b, a]]) { await social.del(P(x), `in#${y}`); await social.del(P(x), `out#${y}`); }
  }
  /** @param {string} a @param {string} b */
  async function unlink(a, b) {
    for (const [x, y] of [[a, b], [b, a]]) for (const k of ["friend", "in", "out"]) await social.del(P(x), `${k}#${y}`);
  }

  return {
    /**
     * Send a request by code, handle or invite. Always answers {sent: true} unless the
     * caller's own input or limits are at fault (including an expired, used-up or unknown
     * invite link: expired_token), so blocks, Friends-off and moderation stay invisible.
     * @param {string} a @param {any} body
     */
    async request(a, body) {
      await mustBeActive(a);
      const c = await conf();
      const target = await resolveTarget(a, body);
      const sent = { sent: true };
      if (!target || target === a) return target === a ? bad("that's your own code") : sent;
      if (await areFriends(a, target)) return { sent: true, already: true, target };
      if (await blocked(a, target)) bad("you blocked this athlete; unblock them first");
      const via = body.code ? "code" : body.handle ? "handle" : "invite";
      // An invite or a crossing request becomes a friendship request the inviter accepts; a
      // request crossing one already sent to me is accepted straight away (both consented).
      if (await social.get(P(a), `in#${target}`)) { await this.accept(a, target); return { sent: true, friends: true, target }; }
      const outs = await social.query(P(a), "out#");
      if (outs.length >= Number(c["friends.pendingOut"])) throw err("rate_limited", "too many pending requests; wait for some answers");
      if ((await social.query(P(a), "friend#")).length >= Number(c["friends.max"])) bad("you have the most friends allowed");
      const n = await social.bump(`req#${a}#${day()}`, 2 * 86_400);
      if (n > Number(c["friends.requestsPerDay"])) throw err("rate_limited", "too many requests today");
      const exp = sec(now()) + REQUEST_DAYS * 86_400, at = new Date(now()).toISOString();
      await social.put(P(a), `out#${target}`, { at, via }, exp);
      // Silently dropped on the other side when they blocked us or have Friends off.
      const delivered = !(await blocked(target, a)) && Boolean(await active(target));
      if (delivered) await social.put(P(target), `in#${a}`, { at, via }, exp);
      return { ...sent, target, delivered };
    },

    /** @param {string} a @param {string} from */
    async accept(a, from) {
      await mustBeActive(a);
      if (await restricted(from)) throw err("provider_not_found", "no such request");
      const c = await conf();
      if (!(await social.get(P(a), `in#${from}`))) throw err("provider_not_found", "no such request");
      if ((await social.query(P(a), "friend#")).length >= Number(c["friends.max"])) bad("you have the most friends allowed");
      await befriend(a, from);
      return { friends: true };
    },
    /** @param {string} a @param {string} from */
    async decline(a, from) { await social.del(P(a), `in#${from}`); return { declined: true }; },
    /** Silent, both sides. @param {string} a @param {string} b */
    async remove(a, b) { await unlink(a, b); return { removed: true }; },
    /** Block: removes the friendship and requests; stored only on the blocker's side. @param {string} a @param {string} b */
    async block(a, b) {
      if (a === b) bad("you can't block yourself");
      await unlink(a, b);
      await social.put(P(a), `block#${b}`, { at: new Date(now()).toISOString() });
      return { blocked: true };
    },
    /** @param {string} a @param {string} b */
    async unblock(a, b) { await social.del(P(a), `block#${b}`); return { blocked: false }; },

    /** A new invite link token. @param {string} a */
    async invite(a) {
      await mustBeActive(a);
      const c = await conf();
      const token = randomBytes(12).toString("base64url");
      const exp = sec(now()) + Number(c["friends.inviteDays"]) * 86_400;
      await social.put(`invite#${token}`, "invite", { athleteId: a, usesLeft: Number(c["friends.inviteUses"]), exp }, exp);
      await social.put(P(a), `invite#${token}`, { at: new Date(now()).toISOString() }, exp); // so deletion can find them
      return { token, url: `https://www.aerobeat-workouts.com/f/${token}`, expiresAt: new Date(exp * 1000).toISOString() };
    },

    /** Friends and pending requests, with public profile fields only. @param {string} a */
    async list(a) {
      await mustBeActive(a, true);
      const card = async (/** @type {string} */ id) => {
        const p = await social.getProfile(id);
        const hidden = await restricted(id);
        return { athleteId: id, handle: !hidden && p?.handle ? `${p.handle}#${p.number}` : null, active: Boolean(p?.ageBand && p.enabled && !hidden) };
      };
      const ids = (/** @type {any[]} */ xs, /** @type {string} */ pre) => xs.map((x) => ({ id: String(x.sk).slice(pre.length), at: x.since ?? x.at }));
      const friends = ids(await social.query(P(a), "friend#"), "friend#");
      const incoming = ids(await social.query(P(a), "in#"), "in#");
      const outgoing = ids(await social.query(P(a), "out#"), "out#");
      return {
        friends: await Promise.all(friends.map(async (f) => ({ ...(await card(f.id)), since: f.at }))),
        incoming: await Promise.all(incoming.map(async (f) => ({ ...(await card(f.id)), at: f.at }))),
        outgoing: await Promise.all(outgoing.map(async (f) => ({ ...(await card(f.id)), at: f.at }))),
        blocked: (await social.query(P(a), "block#")).map((x) => String(x.sk).slice(6)),
      };
    },

    /** Legacy safety reports require identity; ordinary content reports may be anonymous.
     * @param {string | null} a @param {any} body */
    async report(a, body) { return reports.submit(a, body); },
    async reports() { return reports.list(); },
    /** The authenticated handler supplies the actual safe-reset operation.
     * @param {string} id @param {any} body @param {string} [actor]
     * @param {(a: string, snapshot: any) => Promise<{reset: boolean}>} [resetReportedHandle] */
    async closeReport(id, body, actor = "admin", resetReportedHandle) {
      const moderation = createFriendsModeration({ social, now, resetReportedHandle: resetReportedHandle ?? (async () => { throw err("invalid_request", "reported handle reset is not configured"); }) });
      return moderation.closeReport(id, typeof body === "string" ? { status: body } : body, actor);
    },

    /** Friend ids regardless of Friends on/off (deletion). @param {string} a */
    async friendIds(a) { return (await social.query(P(a), "friend#")).map((x) => String(x.sk).slice(7)); },
    /** Account deletion: both sides of every friendship and request, own blocks. @param {string} a */
    async forget(a) {
      for (const pre of ["friend#", "in#", "out#"]) for (const x of await social.query(P(a), pre)) await unlink(a, String(x.sk).slice(pre.length));
      for (const x of await social.query(P(a), "block#")) await social.del(P(a), x.sk);
      for (const x of await social.query(P(a), "invite#")) { await social.del(String(x.sk), "invite"); await social.del(P(a), x.sk); }
    },
    showCode,
  };
}
