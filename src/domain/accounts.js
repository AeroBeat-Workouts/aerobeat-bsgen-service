// @ts-check
// Accounts: composes an IdentityProvider, the AthleteStore and an optional
// BillingProvider into what the API needs. No vendor names here.
//
// - A verified sign-in maps to an AeroBeat athlete (created free on first sign-in).
// - The tier comes from the athlete record, so changes apply on the next request.
// - Payment events set paid/free on the athlete, never demoting an admin.

import { timingSafeEqual } from "node:crypto";

/**
 * @param {{identity: import("../seams/accounts.js").IdentityProvider, athletes: import("../seams/accounts.js").AthleteStore, billing?: import("../seams/accounts.js").BillingProvider, adminToken?: string}} o
 */
/** @param {{identity: any, athletes: any, billing?: any, adminToken?: string, sessionTokens?: {verify: (t: string, typ: "id", now: number) => string | null}, authorizeChild?: (athlete: any) => Promise<boolean> | boolean}} o */
export function createAccounts({ identity, athletes, billing, adminToken, sessionTokens, authorizeChild }) {
  const admin = adminToken ? Buffer.from(adminToken) : null;

  /** @param {string | undefined} token */
  async function resolveIdentity(token) {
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
      const managedChild = Object.hasOwn(s.prefs ?? {}, "childEnrollmentId");
      if (managedChild && (!authorizeChild || await authorizeChild(s) !== true)) return null;
      const r = [...new Set([...(s.roles ?? []), ...(s.tier === "admin" ? ["admin"] : [])])];
      return { subject: s.athleteId, tier: s.tier, roles: r, prefs: s.prefs ?? {}, verified: true, ...(s.email ? { email: s.email } : {}), ...(managedChild ? { managedChild: true } : {}) };
    }
    const who = await identity(token);
    if (!who) return null;
    const a = await athletes.findOrCreateByIdentity(who.identity, who.email);
    // A pending removal keeps only identity bindings for the existing nightly retry.
    // Never authenticate it or bootstrap a replacement while cleanup is unfinished.
    if (!a || a.deleting) return null;
    const managedChild = Object.hasOwn(a.prefs ?? {}, "childEnrollmentId");
    if (managedChild && (!authorizeChild || await authorizeChild(a) !== true)) return null;
    // Roles are capability flags; the admin tier implies the admin role (existing admins).
    const roles = [...new Set([...(a.roles ?? []), ...(a.tier === "admin" ? ["admin"] : [])])];
    // Consent parent binding needs a current provider-attested mailbox, not the
    // historical account contact or a device token's athlete-only attestation.
    const verifiedEmail = who.emailVerified === true && typeof who.email === "string" && who.email.trim() ? who.email : undefined;
    return { subject: a.athleteId, tier: a.tier, roles, prefs: a.prefs ?? {}, verified: who.emailVerified, ...(a.email ? { email: a.email } : {}), ...(verifiedEmail ? { verifiedEmail } : {}), ...(managedChild ? { managedChild: true } : {}) };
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
    async getTier(athleteId) { return (await athletes.get(athleteId))?.tier ?? null; },
  };

  const api = billing ? {
    /** @param {{subject: string, trialDays?: number}} p  trialDays: a referred friend's free month. */
    async checkout(p) {
      const a = await athletes.get(p.subject);
      if (!a) throw Object.assign(new Error("sign in again"), { code: "unauthenticated" });
      const { url, billingRef } = await billing.checkout(a, p.trialDays ? { trialDays: p.trialDays } : {});
      if (billingRef !== a.billingRef) await athletes.setBillingRef(a.athleteId, billingRef);
      return { url };
    },
    /** @param {{subject: string}} p */
    async portal(p) {
      const a = await athletes.get(p.subject);
      if (!a) throw Object.assign(new Error("sign in again"), { code: "unauthenticated" });
      return billing.portal(a);
    },
    /** @param {Uint8Array | string} raw @param {string | undefined} sig */
    webhook(raw, sig) {
      const r = billing.interpret(raw, sig);
      return r ? { subject: r.athleteId, tier: /** @type {"paid" | "free"} */ (r.entitled ? "paid" : "free"), event: r.event } : null;
    },
  } : undefined;

  return { resolveIdentity, tiers, billing: api };
}
