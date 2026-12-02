// @ts-check
// Friends, slice 7: two-sided referral. Plan: aerobeat-web-assembly/.plans/2026-12-01-friends-design.md §6.
//
// - A NEW account (created ≤ 7 days ago, never subscribed) that sends a friend request by
//   invite link or friend code is "referred" by that athlete. Set once, never changed.
// - The referred friend's first subscription gets a 30-day trial (their free month).
// - The inviter is credited one month ($5, a Stripe customer-balance credit) once the
//   friend's FIRST PAID invoice is 30 days old and the subscription is still active, with
//   no refund or dispute. Free inviters bank it on a Stripe customer for when they subscribe.
// - Abuse rules: same card fingerprint or same normalized email → no credit; teen inviters
//   earn nothing; caps 12 a year and 3 a calendar month (settings). A refund or dispute
//   within 60 days of the credit reverses it.
//
// Records (social store): `ref#<invitee>`/`ref` is the referral; the inviter's partition
// keeps a mirror `ath#<inviter>`/`ref#<invitee>` for "free month waiting" in the game.

export const REFERRAL_DEFAULTS = Object.freeze({
  "referral.newAccountDays": 7,
  "referral.trialDays": 30,
  "referral.creditCents": 500,
  "referral.holdDays": 30,
  "referral.reverseDays": 60,
  "referral.capYear": 12,
  "referral.capMonth": 3,
});
const DAY = 86_400_000;

/** Lower-case; drop +tags; Gmail ignores dots. @param {string | undefined} e */
export function normalizeEmail(e) {
  if (!e) return "";
  const [u, d] = e.toLowerCase().trim().split("@");
  const dom = d === "googlemail.com" ? "gmail.com" : d;
  let user = u.split("+")[0];
  if (dom === "gmail.com") user = user.replace(/\./g, "");
  return `${user}@${dom}`;
}

/**
 * @param {{social: import("./friend-graph.js").SocialItems & {getProfile: (a: string) => Promise<any>},
 *   athletes: {get: (a: string) => Promise<any>, setBillingRef?: (a: string, ref: string) => Promise<void>},
 *   billing?: {referralFacts: (c: string) => Promise<any>, adjustBalance: (c: string, cents: number, key: string, d: string) => Promise<any>, ensureCustomer: (a: any) => Promise<string>},
 *   settings?: {all: () => Promise<Record<string, unknown>>}, onCredited?: (inviter: string) => Promise<unknown>, now?: () => number}} o
 */
export function createReferrals({ social, athletes, billing, settings, onCredited, now = Date.now }) {
  const conf = async () => ({ ...REFERRAL_DEFAULTS, ...(settings ? await settings.all() : {}) });
  const iso = () => new Date(now()).toISOString();
  /** @param {string} invitee @param {any} r */
  async function save(invitee, r) {
    await social.put(`ref#${invitee}`, "ref", r);
    await social.put(`ath#${r.inviter}`, `ref#${invitee}`, { state: r.state, at: r.updatedAt ?? r.at });
  }
  /** @param {any} r @param {string} state @param {Record<string, unknown>} [extra] */
  const move = (r, state, extra = {}) => ({ ...r, ...extra, state, updatedAt: iso(), log: [...(r.log ?? []), { at: iso(), state, ...extra }] });

  return {
    /**
     * Called after a friend request by invite or code. Records the referral when the sender
     * is a brand-new account. Silent no-op otherwise.
     * @param {string} invitee @param {string} inviter @param {"invite" | "code"} via
     */
    async claim(invitee, inviter, via) {
      if (invitee === inviter) return false;
      const c = await conf();
      if (await social.get(`ref#${invitee}`, "ref")) return false;
      const a = await athletes.get(invitee);
      if (!a || now() - Date.parse(a.createdAt) > Number(c["referral.newAccountDays"]) * DAY) return false;
      if (a.tier === "paid" || a.tier === "admin") return false;
      await save(invitee, { invitee, inviter, via, state: "joined", at: iso(), log: [{ at: iso(), state: "joined" }] });
      return true;
    },

    /** Trial days for this athlete's checkout: the referred friend's free month, once. @param {string} a */
    async trialDays(a) {
      const r = await social.get(`ref#${a}`, "ref");
      if (!r || r.state !== "joined") return 0;
      const ath = await athletes.get(a);
      if (ath?.billingRef && billing) { const f = await billing.referralFacts(ath.billingRef); if (f.everSubscribed) return 0; }
      return Number((await conf())["referral.trialDays"]);
    },

    /** The inviter's referrals (for "free month waiting"). @param {string} a */
    async mine(a) {
      const rows = await social.query(`ath#${a}`, "ref#");
      return { referrals: rows.map((x) => ({ state: x.state, at: x.at })), freeMonths: rows.filter((x) => x.state === "credited").length };
    },

    /**
     * Nightly: advance every open referral using Stripe's own facts. Idempotent.
     * @returns {Promise<{checked: number, credited: number, reversed: number, voided: number}>}
     */
    async run() {
      const out = { checked: 0, credited: 0, reversed: 0, voided: 0 };
      if (!billing) return out;
      const c = await conf();
      const all = (await social.scan("ref#")).filter((x) => x.sk === "ref");
      for (const raw of all) {
        const { pk: _p, sk: _s, ...r } = raw;
        if (["void", "no_reward", "capped"].includes(r.state)) continue;
        if (r.state === "credited" && now() - Date.parse(r.creditedAt) > Number(c["referral.reverseDays"]) * DAY) continue;
        out.checked++;
        const inv = await athletes.get(r.invitee);
        if (!inv) { await save(r.invitee, move(r, "void", { reason: "invitee account deleted" })); out.voided++; continue; }
        if (!inv.billingRef) continue;
        const f = await billing.referralFacts(inv.billingRef);
        if (r.state === "credited") {
          if (f.refundedOrDisputed) {
            const inviter = await athletes.get(r.inviter);
            if (inviter?.billingRef) await billing.adjustBalance(inviter.billingRef, Number(c["referral.creditCents"]), `referral-reverse-${r.invitee}`, "Referral free month reversed (refund or dispute)");
            await save(r.invitee, move(r, "void", { reason: "refund or dispute" })); out.reversed++;
          }
          continue;
        }
        if (f.refundedOrDisputed) { await save(r.invitee, move(r, "void", { reason: "refund or dispute" })); out.voided++; continue; }
        if (!f.firstPaidAt) continue; // still in the free month, or never subscribed
        if (r.state === "joined") { r.state = "paid"; r.firstPaidAt = new Date(f.firstPaidAt).toISOString(); await save(r.invitee, move(r, "paid", { firstPaidAt: r.firstPaidAt })); }
        if (now() - f.firstPaidAt < Number(c["referral.holdDays"]) * DAY) continue;
        if (f.subscriptionStatus !== "active") { await save(r.invitee, move(r, "void", { reason: `subscription ${f.subscriptionStatus}` })); out.voided++; continue; }
        const inviter = await athletes.get(r.inviter);
        if (!inviter) { await save(r.invitee, move(r, "void", { reason: "inviter account deleted" })); out.voided++; continue; }
        const ip = await social.getProfile(r.inviter);
        if (ip?.ageBand === "teen" && !(ip.adultFrom && iso().slice(0, 7) >= ip.adultFrom)) { await save(r.invitee, move(r, "no_reward", { reason: "inviter under 18" })); continue; }
        if (normalizeEmail(inviter.email) && normalizeEmail(inviter.email) === normalizeEmail(inv.email)) { await save(r.invitee, move(r, "void", { reason: "same email" })); out.voided++; continue; }
        if (inviter.billingRef) {
          const fi = await billing.referralFacts(inviter.billingRef);
          if (fi.cardFingerprints.some((/** @type {string} */ x) => f.cardFingerprints.includes(x))) { await save(r.invitee, move(r, "void", { reason: "same card" })); out.voided++; continue; }
        }
        const mine = (await social.query(`ath#${r.inviter}`, "ref#")).filter((x) => x.state === "credited");
        const credited = await Promise.all(mine.map(async (x) => (await social.get(String(x.sk), "ref"))?.creditedAt ?? x.at));
        const yearN = credited.filter((t) => now() - Date.parse(t) < 365 * DAY).length;
        const monthN = credited.filter((t) => String(t).slice(0, 7) === iso().slice(0, 7)).length;
        if (yearN >= Number(c["referral.capYear"]) || monthN >= Number(c["referral.capMonth"])) {
          // Monthly cap: try again next month; yearly cap: no reward.
          if (yearN >= Number(c["referral.capYear"])) { await save(r.invitee, move(r, "capped", { reason: "12 a year" })); }
          continue;
        }
        const customer = inviter.billingRef ?? await billing.ensureCustomer(inviter);
        if (!inviter.billingRef && athletes.setBillingRef) await athletes.setBillingRef(inviter.athleteId, customer);
        await billing.adjustBalance(customer, -Number(c["referral.creditCents"]), `referral-${r.invitee}`, "Referral: one free month (a friend you invited subscribed)");
        await save(r.invitee, move(r, "credited", { creditedAt: iso() }));
        out.credited++;
        if (onCredited) await onCredited(r.inviter).catch(() => {});
      }
      return out;
    },

    /** Admin: void a referral. @param {string} invitee @param {string} reason */
    async void(invitee, reason) {
      const r = await social.get(`ref#${invitee}`, "ref");
      if (!r) throw Object.assign(new Error("no such referral"), { code: "provider_not_found" });
      const next = move(r, "void", { reason });
      await save(invitee, next);
      return next;
    },
  };
}
