// @ts-check
// Subscription facts from payment webhooks, and the athlete-only billing status read.
// The provider fake returns what aerobeat-vendor-stripe interpret() reports for each
// Stripe event type (its own suite covers raw payload parsing and signatures).
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createAccounts, mergeSubscription, billingView } from "../src/domain/accounts.js";
import { createApi } from "../src/api/handler.js";

const identity = async (/** @type {string | undefined} */ t) => (t?.startsWith("id:") ? { identity: `test:${t.slice(3)}`, email: `${t.slice(3)}@x.y`, emailVerified: true } : null);
const END = "2027-01-28T15:00:00.000Z";

async function harness({ terminated = new Set() } = {}) {
  const root = await mkdtemp(join(tmpdir(), "billing-status-"));
  const athletes = createLocalAthleteStore({ root });
  /** @type {any} */ let next = null;
  const billing = {
    async checkout(/** @type {any} */ a) { return { url: `https://pay/${a.athleteId}`, billingRef: a.billingRef ?? `cus_${a.athleteId}` }; },
    async portal(/** @type {any} */ a) { return { url: `https://portal/${a.billingRef}` }; },
    interpret() { return next; },
  };
  const accounts = createAccounts({ identity, athletes, billing, adminToken: "root-token" });
  const dmca = { async accountStatus(/** @type {string} */ a) { return { terminated: terminated.has(a) }; } };
  const api = createApi({ pipeline: /** @type {any} */ ({}), ...accounts, dmca: /** @type {any} */ (dmca) });
  const hook = async (/** @type {any} */ r) => { next = r; return api.handle({ method: "POST", path: "/v1/billing/webhook", headers: { "stripe-signature": "x" }, body: new Uint8Array() }); };
  const status = async (/** @type {string | undefined} */ who) => api.handle({ method: "GET", path: "/v1/billing/status", headers: who ? { authorization: `Bearer ${who}` } : {} });
  const amy = /** @type {any} */ (await accounts.resolveIdentity("id:amy")).subject;
  return { root, athletes, accounts, api, hook, status, amy };
}
const facts = (/** @type {Record<string, unknown>} */ over = {}) => ({ subscriptionId: "sub_1", status: "active", currentPeriodEnd: END, cancelAtPeriodEnd: false, priceId: "price_aerobeat", eventAt: 100, ...over });

suite("billing status");

test("signed-in athlete with no subscription facts sees nulls, not invented values", async () => {
  const { status } = await harness();
  const r = await status("id:amy");
  assert.equal(r.status, 200);
  assert.equal(r.headers?.["cache-control"], "private, no-store");
  assert.deepEqual(r.body, { status: null, currentPeriodEnd: null, cancelAtPeriodEnd: null });
});

test("each event type: tier exactly as before, facts stored, ids never returned", async () => {
  const { hook, status, athletes, amy } = await harness();
  // customer.subscription.created (incomplete): facts only, still free.
  await hook({ athleteId: amy, entitled: null, event: "customer.subscription.created", subscription: facts({ status: "incomplete", eventAt: 100 }) });
  assert.equal((await athletes.get(amy))?.tier, "free");
  assert.deepEqual((await status("id:amy")).body, { status: "incomplete", currentPeriodEnd: END, cancelAtPeriodEnd: false });
  // checkout.session.completed: paid, id only; known facts kept.
  await hook({ athleteId: amy, entitled: true, event: "checkout.session.completed", subscription: { subscriptionId: "sub_1", eventAt: 101 } });
  assert.equal((await athletes.get(amy))?.tier, "paid");
  assert.deepEqual((await status("id:amy")).body, { status: "incomplete", currentPeriodEnd: END, cancelAtPeriodEnd: false });
  // customer.subscription.updated (active, then portal cancel at period end): stays paid.
  await hook({ athleteId: amy, entitled: true, event: "customer.subscription.updated", subscription: facts({ eventAt: 102 }) });
  await hook({ athleteId: amy, entitled: true, event: "customer.subscription.updated", subscription: facts({ cancelAtPeriodEnd: true, eventAt: 103 }) });
  assert.equal((await athletes.get(amy))?.tier, "paid");
  const body = /** @type {any} */ ((await status("id:amy")).body);
  assert.deepEqual(body, { status: "active", currentPeriodEnd: END, cancelAtPeriodEnd: true });
  assert.ok(!JSON.stringify(body).includes("sub_1") && !JSON.stringify(body).includes("price_") && !JSON.stringify(body).includes("cus_"));
  assert.deepEqual((await athletes.get(amy))?.subscription, facts({ cancelAtPeriodEnd: true, eventAt: 103 }), "server keeps subscription and price ids");
  // customer.subscription.deleted: free, canceled.
  await hook({ athleteId: amy, entitled: false, event: "customer.subscription.deleted", subscription: facts({ status: "canceled", eventAt: 104 }) });
  assert.equal((await athletes.get(amy))?.tier, "free");
  assert.deepEqual((await status("id:amy")).body, { status: "canceled", currentPeriodEnd: END, cancelAtPeriodEnd: false });
});

test("events without facts keep the old tier-only behaviour", async () => {
  const { hook, athletes, amy, status } = await harness();
  await hook({ athleteId: amy, entitled: true, event: "checkout.session.completed" });
  assert.equal((await athletes.get(amy))?.tier, "paid");
  assert.equal((await athletes.get(amy))?.subscription, undefined);
  assert.deepEqual((await status("id:amy")).body, { status: null, currentPeriodEnd: null, cancelAtPeriodEnd: null });
});

test("admins are never demoted but their facts are still recorded", async () => {
  const { hook, athletes, amy, status } = await harness();
  await athletes.setTier(amy, "admin");
  await hook({ athleteId: amy, entitled: false, event: "customer.subscription.deleted", subscription: facts({ status: "canceled" }) });
  assert.equal((await athletes.get(amy))?.tier, "admin");
  assert.equal(/** @type {any} */ ((await status("id:amy")).body).status, "canceled");
});

test("retries and out-of-order deliveries never roll facts back", async () => {
  const { hook, status, amy } = await harness();
  await hook({ athleteId: amy, entitled: true, event: "customer.subscription.updated", subscription: facts({ cancelAtPeriodEnd: true, eventAt: 200 }) });
  await hook({ athleteId: amy, entitled: true, event: "customer.subscription.updated", subscription: facts({ cancelAtPeriodEnd: false, eventAt: 150 }) });
  await hook({ athleteId: amy, entitled: null, event: "customer.subscription.created", subscription: facts({ status: "incomplete", eventAt: 100 }) });
  assert.deepEqual((await status("id:amy")).body, { status: "active", currentPeriodEnd: END, cancelAtPeriodEnd: true });
});

test("a late deletion of an old subscription does not hide the new live one", async () => {
  const { hook, status, amy, athletes } = await harness();
  await hook({ athleteId: amy, entitled: true, event: "customer.subscription.updated", subscription: facts({ subscriptionId: "sub_new", eventAt: 300 }) });
  await hook({ athleteId: amy, entitled: false, event: "customer.subscription.deleted", subscription: facts({ subscriptionId: "sub_old", status: "canceled", eventAt: 310 }) });
  assert.equal((await athletes.get(amy))?.subscription?.subscriptionId, "sub_new");
  assert.equal(/** @type {any} */ ((await status("id:amy")).body).status, "active");
  // A resubscription replaces a canceled one.
  await hook({ athleteId: amy, entitled: false, event: "customer.subscription.deleted", subscription: facts({ subscriptionId: "sub_new", status: "canceled", eventAt: 320 }) });
  await hook({ athleteId: amy, entitled: true, event: "checkout.session.completed", subscription: { subscriptionId: "sub_3", eventAt: 330 } });
  assert.deepEqual((await athletes.get(amy))?.subscription, { subscriptionId: "sub_3", eventAt: null });
  assert.deepEqual((await status("id:amy")).body, { status: null, currentPeriodEnd: null, cancelAtPeriodEnd: null }, "facts for the new plan are unknown until Stripe sends them");
  // Its created event is stamped before the checkout but still applies.
  await hook({ athleteId: amy, entitled: null, event: "customer.subscription.created", subscription: facts({ subscriptionId: "sub_3", status: "trialing", eventAt: 329 }) });
  assert.deepEqual((await status("id:amy")).body, { status: "trialing", currentPeriodEnd: END, cancelAtPeriodEnd: false });
});

test("checkout delivered before its earlier-stamped subscription.created still shows the plan", async () => {
  const { hook, status, amy, athletes } = await harness();
  await hook({ athleteId: amy, entitled: true, event: "checkout.session.completed", subscription: { subscriptionId: "sub_1", eventAt: 101 } });
  await hook({ athleteId: amy, entitled: null, event: "customer.subscription.created", subscription: facts({ eventAt: 100 }) });
  assert.equal((await athletes.get(amy))?.tier, "paid");
  assert.deepEqual((await status("id:amy")).body, { status: "active", currentPeriodEnd: END, cancelAtPeriodEnd: false });
});

test("same-second ties: created never overrides a known status; a cancellation stays", async () => {
  const { hook, status, amy } = await harness();
  await hook({ athleteId: amy, entitled: true, event: "customer.subscription.updated", subscription: facts({ eventAt: 100 }) });
  await hook({ athleteId: amy, entitled: null, event: "customer.subscription.created", subscription: facts({ status: "incomplete", eventAt: 100 }) });
  assert.equal(/** @type {any} */ ((await status("id:amy")).body).status, "active");
  await hook({ athleteId: amy, entitled: false, event: "customer.subscription.deleted", subscription: facts({ status: "canceled", eventAt: 101 }) });
  await hook({ athleteId: amy, entitled: true, event: "customer.subscription.updated", subscription: facts({ eventAt: 101 }) });
  assert.equal(/** @type {any} */ ((await status("id:amy")).body).status, "canceled");
});

test("a store without setSubscription keeps tier-only webhooks working", async () => {
  const { hook, athletes, amy } = await harness();
  /** @type {any} */ (athletes).setSubscription = undefined;
  assert.equal((await hook({ athleteId: amy, entitled: true, event: "customer.subscription.updated", subscription: facts() })).status, 200);
  assert.equal((await athletes.get(amy))?.tier, "paid");
});

test("unknown and deleting athletes: acknowledged, nothing stored", async () => {
  const { hook, athletes, amy, root } = await harness();
  assert.equal((await hook({ athleteId: "deleted-athlete", entitled: false, event: "customer.subscription.deleted", subscription: facts() })).status, 200);
  await athletes.prepareRemoval(amy);
  // Facts-only events are acknowledged. Tier events keep the existing behaviour: the
  // guarded tier write refuses a pending removal (404), so Stripe retries until it ends.
  assert.equal((await hook({ athleteId: amy, entitled: null, event: "customer.subscription.created", subscription: facts() })).status, 200);
  assert.equal((await hook({ athleteId: amy, entitled: true, event: "customer.subscription.updated", subscription: facts() })).status, 404);
  assert.ok(!(await readFile(join(root, "athletes.json"), "utf8")).includes("sub_1"));
});

test("only the signed-in athlete reads their own status", async () => {
  const { status, hook, amy, accounts } = await harness();
  await hook({ athleteId: amy, entitled: true, event: "customer.subscription.updated", subscription: facts() });
  await accounts.resolveIdentity("id:bob");
  assert.deepEqual((await status("id:bob")).body, { status: null, currentPeriodEnd: null, cancelAtPeriodEnd: null });
  assert.equal((await status(undefined)).status, 401);
  assert.equal((await status("garbage")).status, 401);
  assert.equal((await status("root-token")).status, 401, "admin token is not an athlete");
});

test("copyright-terminated accounts can still read billing (like checkout/portal)", async () => {
  const terminated = new Set();
  const h = await harness({ terminated });
  terminated.add(h.amy);
  assert.equal((await h.status("id:amy")).status, 200);
  assert.equal((await h.api.handle({ method: "GET", path: "/v1/me", headers: { authorization: "Bearer id:amy" } })).status, 403);
});

test("billing status needs payments configured", async () => {
  const athletes = createLocalAthleteStore({ root: await mkdtemp(join(tmpdir(), "billing-off-")) });
  const api = createApi({ pipeline: /** @type {any} */ ({}), ...createAccounts({ identity, athletes }) });
  assert.equal((await api.handle({ method: "GET", path: "/v1/billing/status", headers: { authorization: "Bearer id:amy" } })).status, 400);
});

test("merge and view helpers", () => {
  assert.equal(mergeSubscription(undefined, null), undefined);
  const cur = facts();
  assert.equal(mergeSubscription(cur, { ...cur }), cur, "identical retry is a no-op");
  assert.deepEqual(mergeSubscription(cur, { subscriptionId: "sub_1", status: "past_due", eventAt: null }), { ...cur, status: "past_due" }, "missing event time still applies");
  assert.deepEqual(billingView({ status: 1, currentPeriodEnd: 2, cancelAtPeriodEnd: "yes" }), { status: null, currentPeriodEnd: null, cancelAtPeriodEnd: null });
});
