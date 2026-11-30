// @ts-check
// Stripe billing: checkout, portal and signed webhooks that move tiers.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { createHmac } from "node:crypto";
import { createStripeBilling } from "../src/billing/stripe.js";
import { createApi } from "../src/api/handler.js";

const SECRET = "whsec_test";
/** @type {Array<{path: string, form: string}>} */ const calls = [];
const fakeFetch = async (/** @type {string} */ url, /** @type {any} */ init) => {
  const path = url.replace("https://api.stripe.com/v1", "");
  calls.push({ path, form: init?.body ?? "" });
  if (path.startsWith("/customers/search")) return new Response(JSON.stringify({ data: [] }));
  if (path === "/customers") return new Response(JSON.stringify({ id: "cus_1" }));
  if (path === "/checkout/sessions") return new Response(JSON.stringify({ url: "https://checkout.stripe.com/x" }));
  return new Response(JSON.stringify({ error: { message: "nope" } }), { status: 400 });
};
const billing = createStripeBilling({ secretKey: "sk", webhookSecret: SECRET, priceId: "price_1", fetch: /** @type {any} */ (fakeFetch) });
const signed = (/** @type {object} */ event, t = Math.floor(Date.now() / 1000)) => {
  const raw = JSON.stringify(event);
  return { raw, sig: `t=${t},v1=${createHmac("sha256", SECRET).update(`${t}.${raw}`).digest("hex")}` };
};

function harness(start = "free") {
  /** @type {Record<string, string>} */ const tiers = { athlete: start, boss: "admin" };
  const api = createApi({
    pipeline: /** @type {any} */ ({}), billing,
    resolveIdentity: async (t) => (t === "athlete" ? { subject: "athlete", tier: tiers.athlete, verified: true, email: "a@b.c" } : null),
    tiers: { async setTier(s, t) { tiers[s] = t; }, async getTier(s) { return tiers[s] ?? null; } },
  });
  const hook = (/** @type {object} */ ev) => { const { raw, sig } = signed(ev); return api.handle({ method: "POST", path: "/v1/billing/webhook", headers: { "stripe-signature": sig }, body: new TextEncoder().encode(raw) }); };
  return { api, tiers, hook };
}

suite("billing");

test("checkout needs sign-in and ties the subscription to the athlete", async () => {
  const { api } = harness();
  assert.equal((await api.handle({ method: "POST", path: "/v1/billing/checkout" })).status, 401);
  const res = await api.handle({ method: "POST", path: "/v1/billing/checkout", headers: { authorization: "Bearer athlete" } });
  assert.equal(/** @type {any} */ (res.body).url, "https://checkout.stripe.com/x");
  const session = calls.find((c) => c.path === "/checkout/sessions")?.form ?? "";
  assert.match(session, /client_reference_id=athlete/);
  assert.match(session, /subscription_data%5Bmetadata%5D%5Bsub%5D=athlete/);
});

test("subscribe makes paid; cancel and lapse make free; admin is never demoted", async () => {
  const h = harness();
  await h.hook({ type: "checkout.session.completed", data: { object: { mode: "subscription", client_reference_id: "athlete" } } });
  assert.equal(h.tiers.athlete, "paid");
  await h.hook({ type: "customer.subscription.updated", data: { object: { status: "past_due", metadata: { sub: "athlete" } } } });
  assert.equal(h.tiers.athlete, "paid", "a retrying card keeps paid");
  await h.hook({ type: "customer.subscription.updated", data: { object: { status: "unpaid", metadata: { sub: "athlete" } } } });
  assert.equal(h.tiers.athlete, "free");
  await h.hook({ type: "customer.subscription.deleted", data: { object: { status: "canceled", metadata: { sub: "boss" } } } });
  assert.equal(h.tiers.boss, "admin");
});

test("unsigned, forged and stale webhooks are refused", async () => {
  const h = harness();
  const ev = { type: "checkout.session.completed", data: { object: { mode: "subscription", client_reference_id: "athlete" } } };
  const raw = JSON.stringify(ev);
  const post = (/** @type {string | undefined} */ sig) => h.api.handle({ method: "POST", path: "/v1/billing/webhook", headers: sig ? { "stripe-signature": sig } : {}, body: new TextEncoder().encode(raw) });
  assert.equal((await post(undefined)).status, 401);
  assert.equal((await post(`t=${Math.floor(Date.now() / 1000)},v1=${"0".repeat(64)}`)).status, 401);
  assert.equal((await post(signed(ev, Math.floor(Date.now() / 1000) - 3600).sig)).status, 401);
  assert.equal(h.tiers.athlete, "free");
});

test("an event for a deleted account is acknowledged, not retried forever", async () => {
  const h = harness();
  const res = await h.hook({ type: "customer.subscription.deleted", data: { object: { status: "canceled", metadata: { sub: "gone" } } } });
  assert.equal(res.status, 200);
  assert.equal(h.tiers.gone, undefined);
});
