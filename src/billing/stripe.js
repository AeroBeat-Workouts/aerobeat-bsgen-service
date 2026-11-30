// @ts-check
// Paid tier through Stripe (Gambit Games LLC; product "AeroBeat Premium", $5/month).
//
// - checkout: a Stripe-hosted payment page for the signed-in athlete. The athlete's id
//   rides on the subscription as metadata, so webhooks know whom to upgrade.
// - portal: Stripe's hosted page to cancel or change card.
// - webhook: Stripe tells us when a subscription starts, changes or ends; we set the
//   tier to paid or free. Signatures are verified, and an admin is never downgraded.
//
// Plain fetch, no SDK: the service needs four calls.

import { createHmac, timingSafeEqual } from "node:crypto";

const API = "https://api.stripe.com/v1";
const PAID_STATUSES = new Set(["active", "trialing", "past_due"]); // past_due: Stripe is retrying the card

/**
 * @param {{secretKey: string, webhookSecret: string, priceId: string, siteUrl?: string, fetch?: typeof globalThis.fetch, now?: () => number}} o
 */
export function createStripeBilling({ secretKey, webhookSecret, priceId, siteUrl = "https://www.aerobeat-workouts.com", fetch = globalThis.fetch, now = Date.now }) {
  /** @param {string} path @param {Record<string, string>} [form] */
  async function call(path, form) {
    const res = await fetch(`${API}${path}`, {
      method: form ? "POST" : "GET",
      headers: { authorization: `Bearer ${secretKey}`, ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
      body: form ? new URLSearchParams(form).toString() : undefined,
    });
    const body = /** @type {any} */ (await res.json());
    if (!res.ok) throw Object.assign(new Error(`payments: ${body?.error?.message ?? res.status}`), { code: "internal" });
    return body;
  }

  /** @param {string} subject */
  async function customerFor(subject) {
    const q = encodeURIComponent(`metadata['sub']:'${subject.replace(/'/g, "")}'`);
    const found = await call(`/customers/search?query=${q}&limit=1`);
    return found.data?.[0]?.id ?? null;
  }

  return {
    /** @param {{subject: string, email?: string}} athlete */
    async checkout(athlete) {
      const existing = await customerFor(athlete.subject);
      const customer = existing ?? (await call("/customers", {
        ...(athlete.email ? { email: athlete.email } : {}),
        "metadata[sub]": athlete.subject,
      })).id;
      const session = await call("/checkout/sessions", {
        mode: "subscription",
        customer,
        client_reference_id: athlete.subject,
        "line_items[0][price]": priceId,
        "line_items[0][quantity]": "1",
        "subscription_data[metadata][sub]": athlete.subject,
        allow_promotion_codes: "true",
        success_url: `${siteUrl}/?billing=success`,
        cancel_url: `${siteUrl}/?billing=cancelled`,
      });
      return { url: session.url };
    },

    /** @param {{subject: string}} athlete */
    async portal(athlete) {
      const customer = await customerFor(athlete.subject);
      if (!customer) throw Object.assign(new Error("no subscription to manage"), { code: "provider_not_found" });
      const session = await call("/billing_portal/sessions", { customer, return_url: `${siteUrl}/` });
      return { url: session.url };
    },

    /**
     * Verify and interpret a webhook. Returns the tier change to apply, or null.
     * @param {Uint8Array | string} rawBody exact bytes Stripe sent
     * @param {string | undefined} signature `Stripe-Signature` header
     * @returns {{subject: string, tier: "paid" | "free", event: string} | null}
     */
    webhook(rawBody, signature) {
      const raw = typeof rawBody === "string" ? rawBody : Buffer.from(rawBody).toString("utf8");
      const parts = Object.fromEntries(String(signature ?? "").split(",").map((p) => p.split("=", 2)));
      const t = Number(parts.t);
      const sigs = String(signature ?? "").split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
      if (!t || !sigs.length) throw Object.assign(new Error("missing payment signature"), { code: "unauthenticated" });
      if (Math.abs(now() / 1000 - t) > 300) throw Object.assign(new Error("stale payment event"), { code: "unauthenticated" });
      const expected = createHmac("sha256", webhookSecret).update(`${t}.${raw}`).digest();
      const ok = sigs.some((s) => { const b = Buffer.from(s, "hex"); return b.length === expected.length && timingSafeEqual(b, expected); });
      if (!ok) throw Object.assign(new Error("bad payment signature"), { code: "unauthenticated" });

      const event = JSON.parse(raw);
      const obj = event.data?.object ?? {};
      if (event.type === "checkout.session.completed") {
        const subject = obj.client_reference_id;
        return subject && obj.mode === "subscription" ? { subject, tier: "paid", event: event.type } : null;
      }
      if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
        const subject = obj.metadata?.sub;
        if (!subject) return null;
        const paid = event.type === "customer.subscription.updated" && PAID_STATUSES.has(obj.status);
        return { subject, tier: paid ? "paid" : "free", event: event.type };
      }
      return null;
    },
  };
}
