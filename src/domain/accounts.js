// @ts-check
// Accounts: composes an IdentityProvider, the AthleteStore and an optional
// BillingProvider into what the API needs. No vendor names here.
//
// - A verified sign-in maps to an AeroBeat athlete (created free on first sign-in).
// - The tier comes from the athlete record, so changes apply on the next request.
// - Payment events set paid/free on the athlete, never demoting an admin.
// - Payment events also record subscription facts (status, period end, cancel flag)
//   that only the athlete reads back; provider ids never leave the server.

import { timingSafeEqual } from "node:crypto";
import { effectiveTier, publicAppearance } from "./profile-appearance.js";

/**
 * @param {{identity: import("../seams/accounts.js").IdentityProvider, athletes: import("../seams/accounts.js").AthleteStore, billing?: import("../seams/accounts.js").BillingProvider, adminToken?: string}} o
 */
/** @param {{identity: any, athletes: any, billing?: any, adminToken?: string, sessionTokens?: {verify: (t: string, typ: "id", now: number) => string | null}}} o */
export function createAccounts({ identity, athletes, billing, adminToken, sessionTokens }) {
  const admin = adminToken ? Buffer.from(adminToken) : null;

  /** @param {string | undefined} token */
  async function resolveIdentity(token, { readOnly = false } = {}) {
    if (!token) return null;
    if (admin) {
      const t = Buffer.from(token);
      if (t.length === admin.length && timingSafeEqual(t, admin)) return { subject: "admin-token", tier: "admin", roles: ["admin"], verified: true };
    }
    // AeroBeat session tokens (device-code sign-in) resolve straight to an athlete.
    if (sessionTokens && token.startsWith("abs1.")) {
      const id = sessionTokens.verify(token, "id", Date.now());
      const s = id ? await athletes.get(id) : null;
      if (!s || s.deleting) return null;
      const r = [...new Set([...(s.roles ?? []), ...(s.tier === "admin" ? ["admin"] : [])])];
      return { subject: s.athleteId, tier: effectiveTier(s), ...(s.testAccount === true ? { testAccount: true } : {}), roles: r, prefs: s.prefs ?? {}, verified: true, ...(s.email ? { email: s.email } : {}) };
    }
    const who = await identity(token);
    if (!who) return null;
    const a = readOnly ? await athletes.findByIdentity(who.identity) : await athletes.findOrCreateByIdentity(who.identity, who.email);
    // A pending removal keeps only identity bindings for the existing nightly retry.
    // Never authenticate it or bootstrap a replacement while cleanup is unfinished.
    if (!a || a.deleting) return null;
    // Roles are capability flags; the admin tier implies the admin role (existing admins).
    const roles = [...new Set([...(a.roles ?? []), ...(a.tier === "admin" ? ["admin"] : [])])];
    return { subject: a.athleteId, tier: effectiveTier(a), ...(a.testAccount === true ? { testAccount: true } : {}), roles, prefs: a.prefs ?? {}, verified: who.emailVerified, ...(a.email ? { email: a.email } : {}) };
  }

  const tiers = {
    /** @param {string} athleteId @param {"free" | "paid" | "admin"} tier */
    async setTier(athleteId, tier) {
      const target = (await athletes.get(athleteId)) ?? (athleteId.includes("@") ? await athletes.findByEmail(athleteId) : null);
      if (!target) throw Object.assign(new Error("no athlete with that id or email"), { code: "provider_not_found" });
      await athletes.setTier(target.athleteId, tier);
    },
    /** @param {string} athleteIdOrEmail @param {string[]} roles */
    async setRoles(athleteIdOrEmail, roles) {
      const target = (await athletes.get(athleteIdOrEmail)) ?? (athleteIdOrEmail.includes("@") ? await athletes.findByEmail(athleteIdOrEmail) : null);
      if (!target) throw Object.assign(new Error("no athlete with that id or email"), { code: "provider_not_found" });
      await athletes.setRoles(target.athleteId, roles);
    },
    /** @param {string} athleteId @param {Record<string, unknown>} prefs */
    async setPrefs(athleteId, prefs) { await athletes.setPrefs(athleteId, prefs); },
    /** @param {string} athleteId */
    async getAppearance(athleteId) { return publicAppearance(await athletes.get(athleteId)); },
    /** @param {string} athleteId */
    async getTier(athleteId) { return (await athletes.get(athleteId))?.tier ?? null; },
  };

  const api = billing ? {
    /** @param {{subject: string, trialDays?: number, returnPath?: string}} p  trialDays: a referred friend's free month.
     *  returnPath: same-site page to return to; the billing provider allowlists it (else the site root). */
    async checkout(p) {
      const a = await athletes.get(p.subject);
      if (!a) throw Object.assign(new Error("sign in again"), { code: "unauthenticated" });
      const { url, billingRef } = await billing.checkout(a, { ...(p.trialDays ? { trialDays: p.trialDays } : {}), ...(typeof p.returnPath === "string" ? { returnPath: p.returnPath } : {}) });
      if (billingRef !== a.billingRef) await athletes.setBillingRef(a.athleteId, billingRef);
      return { url };
    },
    /** @param {{subject: string, returnPath?: string}} p */
    async portal(p) {
      const a = await athletes.get(p.subject);
      if (!a) throw Object.assign(new Error("sign in again"), { code: "unauthenticated" });
      return billing.portal(a, typeof p.returnPath === "string" ? { returnPath: p.returnPath } : {});
    },
    /** @param {Uint8Array | string} raw @param {string | undefined} sig */
    webhook(raw, sig) {
      const r = billing.interpret(raw, sig);
      // entitled null (subscription created): facts only, the tier is left unchanged.
      return r ? { subject: r.athleteId, tier: r.entitled == null ? null : /** @type {"paid" | "free"} */ (r.entitled ? "paid" : "free"), event: r.event,
        ...(r.subscription ? { subscription: r.subscription } : {}) } : null;
    },
    /** Store webhook subscription facts; unknown or deleting athletes are skipped.
     * @param {string} athleteId @param {any} facts */
    async recordSubscription(athleteId, facts) {
      // A store without the method (unpaired deploy) keeps tier-only webhooks working.
      if (typeof athletes.setSubscription !== "function") return false;
      const a = await athletes.get(athleteId);
      if (!a || a.deleting) return false;
      const next = mergeSubscription(a.subscription, facts);
      if (next === a.subscription) return false;
      try { await athletes.setSubscription(a.athleteId, next); }
      catch (e) { if (/** @type {any} */ (e)?.code === "provider_not_found") return false; throw e; }
      return true;
    },
    /** The athlete's own plan state, without provider ids. @param {{subject: string}} p */
    async status(p) {
      const a = await athletes.get(p.subject);
      if (!a || a.deleting) throw Object.assign(new Error("sign in again"), { code: "unauthenticated" });
      return billingView(a.subscription);
    },
  } : undefined;

  return { resolveIdentity, tiers, billing: api };
}

const TERMINAL = new Set(["canceled", "incomplete_expired"]);
const FACTS = /** @type {const} */ (["status", "currentPeriodEnd", "cancelAtPeriodEnd", "priceId"]);

/**
 * Webhooks can arrive out of order or be retried. For the same subscription, an older
 * event never replaces newer facts. Checkout carries only the id: it carries no event
 * time for ordering, so it never blocks the subscription's own (often earlier-stamped)
 * created/updated facts and never erases known ones. A different subscription replaces
 * the stored one unless it is already over while the stored one is live (a late
 * deletion of an old plan must not hide a new one). Same-second ties: a cancellation
 * stays, and an `incomplete` (subscription.created) never replaces a known status.
 * @param {any} current @param {any} incoming
 */
export function mergeSubscription(current, incoming) {
  if (!incoming?.subscriptionId) return current;
  const idOnly = FACTS.every(k => incoming[k] === undefined);
  const at = !idOnly && typeof incoming.eventAt === "number" ? incoming.eventAt : null;
  const clean = { subscriptionId: incoming.subscriptionId, eventAt: at };
  for (const k of FACTS) if (incoming[k] !== undefined) clean[k] = incoming[k];
  if (!current?.subscriptionId) return clean;
  if (current.subscriptionId === incoming.subscriptionId) {
    if (current.eventAt != null && at != null) {
      if (at < current.eventAt) return current;
      if (at === current.eventAt && (TERMINAL.has(current.status) || (incoming.status === "incomplete" && current.status != null))) return current;
    }
    const merged = { ...current, ...clean, eventAt: at ?? current.eventAt ?? null };
    return FACTS.every(k => merged[k] === current[k]) && merged.eventAt === current.eventAt ? current : merged;
  }
  const incomingOver = TERMINAL.has(incoming.status);
  const currentLive = current.status == null || !TERMINAL.has(current.status);
  if (incomingOver && currentLive) return current;
  if (current.eventAt != null && at != null && at < current.eventAt && currentLive) return current;
  return clean;
}

/** Public shape: no subscription, customer or price ids. Unknown stays null. @param {any} s */
export function billingView(s) {
  return {
    status: typeof s?.status === "string" ? s.status : null,
    currentPeriodEnd: typeof s?.currentPeriodEnd === "string" ? s.currentPeriodEnd : null,
    cancelAtPeriodEnd: typeof s?.cancelAtPeriodEnd === "boolean" ? s.cancelAtPeriodEnd : null,
  };
}
