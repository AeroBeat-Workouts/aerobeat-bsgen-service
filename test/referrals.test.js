// @ts-check
// Friends slice 7: two-sided referral (friend's free month, inviter's credit), abuse rules, caps.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSocialStore, createLocalSettingsStore } from "../src/local/settings-picks.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createFriends } from "../src/domain/friends.js";
import { createFriendGraph } from "../src/domain/friend-graph.js";
import { createReferrals, normalizeEmail } from "../src/domain/referrals.js";
import { createAccounts } from "../src/domain/accounts.js";
import { createApi } from "../src/api/handler.js";

const DAY = 86_400_000;

async function harness() {
  let t = Date.parse("2026-12-01T12:00:00Z");
  const now = () => t;
  const root = await mkdtemp(join(tmpdir(), "ref-"));
  const social = createLocalSocialStore({ root }), settings = createLocalSettingsStore({ root });
  const athletes = createLocalAthleteStore({ root, now });
  /** Fake Stripe: per-customer facts the test controls; balance log. */
  const facts = /** @type {Record<string, any>} */ ({}), balance = /** @type {any[]} */ ([]), checkouts = /** @type {any[]} */ ([]);
  const billing = {
    async checkout(/** @type {any} */ a, /** @type {any} */ o) { checkouts.push({ a: a.athleteId, ...o }); return { url: "https://pay", billingRef: a.billingRef ?? `cus_${a.athleteId}` }; },
    async portal() { return { url: "x" }; }, interpret() { return null; },
    async referralFacts(/** @type {string} */ c) { return { subscriptionStatus: null, everSubscribed: false, firstPaidAt: null, refundedOrDisputed: false, cardFingerprints: [], ...(facts[c] ?? {}) }; },
    async adjustBalance(/** @type {string} */ c, /** @type {number} */ cents, /** @type {string} */ key) { if (!balance.some((b) => b.key === key)) balance.push({ c, cents, key }); return { id: key }; },
    async ensureCustomer(/** @type {any} */ a) { return `cus_${a.athleteId}`; },
  };
  const identity = async (/** @type {string | undefined} */ tk) => (tk ? { identity: `test:${tk}`, email: `${tk}@x.com`, emailVerified: true } : null);
  const accounts = createAccounts({ identity, athletes, billing, adminToken: "root" });
  const friends = createFriends({ social, now }), graph = createFriendGraph({ social, settings, now });
  const referrals = createReferrals({ social, athletes, billing, settings, now });
  const api = createApi({ pipeline: /** @type {any} */ ({}), ...accounts, friends, graph, referrals, settings });
  const call = async (/** @type {string} */ method, /** @type {string} */ path, /** @type {string} */ tok, /** @type {any} */ body) => {
    const r = await api.handle({ method, path, headers: { authorization: `Bearer ${tok}` }, body });
    return { status: r.status, body: /** @type {any} */ (r.body) };
  };
  const id = async (/** @type {string} */ tk) => (await call("GET", "/v1/me", tk)).body.athleteId;
  const setup = async (/** @type {string} */ tk, year = 1990) => { await call("PUT", "/v1/me/age", tk, { month: 1, year }); return (await call("GET", "/v1/friends/me", tk)).body.code; };
  return { call, id, setup, facts, balance, checkouts, athletes, social, settings, advance: (/** @type {number} */ d) => { t += d * DAY; }, now };
}

/** Inviter `inv` (old account) and a brand-new friend `fr` who adds by invite link. */
async function referred(/** @type {any} */ h, inv = "inviter", fr = "friend") {
  const code = await h.setup(inv); void code;
  const link = (await h.call("POST", "/v1/friends/invites", inv)).body.token;
  await h.setup(fr);
  await h.call("POST", "/v1/friends/requests", fr, { invite: link });
  return { inviter: await h.id(inv), friend: await h.id(fr) };
}

suite("referrals");

test("email normalization for the self-referral check", () => {
  assert.equal(normalizeEmail("Sam.Smith+aero@GMail.com"), "samsmith@gmail.com");
  assert.equal(normalizeEmail("sam.smith+x@work.com"), "sam.smith@work.com");
});

test("referred friend's checkout gets a 30-day trial; others don't", async () => {
  const h = await harness();
  await referred(h);
  const r = (await h.call("POST", "/v1/billing/checkout", "friend")).body;
  assert.equal(r.trialDays, 30);
  assert.equal(h.checkouts.at(-1).trialDays, 30);
  await h.call("POST", "/v1/billing/checkout", "inviter");
  assert.equal(h.checkouts.at(-1).trialDays, undefined);
});

test("inviter credited 30 days after the friend's first paid invoice (after the trial)", async () => {
  const h = await harness();
  const { friend } = await referred(h);
  await h.call("POST", "/v1/billing/checkout", "friend");
  const fc = `cus_${friend}`;
  h.facts[fc] = { everSubscribed: true, subscriptionStatus: "trialing" };
  assert.equal((await h.call("POST", "/v1/admin/referrals/run", "root")).body.credited, 0, "still in the free month");
  h.advance(30); h.facts[fc] = { everSubscribed: true, subscriptionStatus: "active", firstPaidAt: h.now(), cardFingerprints: ["f2"] };
  await h.call("POST", "/v1/admin/referrals/run", "root");
  h.advance(29); assert.equal((await h.call("POST", "/v1/admin/referrals/run", "root")).body.credited, 0, "hold not over");
  h.advance(2);
  assert.equal((await h.call("POST", "/v1/admin/referrals/run", "root")).body.credited, 1);
  assert.equal(h.balance.length, 1); assert.equal(h.balance[0].cents, -500);
  assert.equal((await h.call("POST", "/v1/admin/referrals/run", "root")).body.credited, 0, "never twice");
  const mine = (await h.call("GET", "/v1/friends/referrals", "inviter")).body;
  assert.equal(mine.freeMonths, 1);
});

test("free inviter banks the month on a new Stripe customer", async () => {
  const h = await harness();
  const { inviter, friend } = await referred(h);
  h.facts[`cus_${friend}`] = { everSubscribed: true, subscriptionStatus: "active", firstPaidAt: h.now() };
  await h.call("POST", "/v1/billing/checkout", "friend");
  h.advance(31); await h.call("POST", "/v1/admin/referrals/run", "root");
  assert.equal(h.balance[0].c, `cus_${inviter}`);
  assert.equal((await h.athletes.get(inviter)).billingRef, `cus_${inviter}`);
});

test("abuse: old accounts aren't referred; same card voids; refund reverses", async () => {
  const h = await harness();
  await h.setup("old");
  h.advance(8);
  const link = (await h.call("POST", "/v1/friends/invites", "inviter")).body.token ?? null;
  void link;
  // Old account adding by code: no referral.
  const code = await h.setup("inviter");
  await h.call("POST", "/v1/friends/requests", "old", { code });
  assert.equal((await h.call("GET", "/v1/friends/referrals", "inviter")).body.referrals.length, 0);
  // Same card.
  await h.setup("sneaky");
  await h.call("POST", "/v1/friends/requests", "sneaky", { code });
  const sneaky = await h.id("sneaky"), inviter = await h.id("inviter");
  await h.call("POST", "/v1/billing/checkout", "inviter");
  await h.call("POST", "/v1/billing/checkout", "sneaky");
  h.facts[`cus_${inviter}`] = { cardFingerprints: ["same"] };
  h.facts[`cus_${sneaky}`] = { everSubscribed: true, subscriptionStatus: "active", firstPaidAt: h.now(), cardFingerprints: ["same"] };
  h.advance(31);
  assert.equal((await h.call("POST", "/v1/admin/referrals/run", "root")).body.voided, 1);
  assert.equal(h.balance.length, 0);
});

test("refund within 60 days reverses the credit", async () => {
  const h = await harness();
  const { friend } = await referred(h);
  await h.call("POST", "/v1/billing/checkout", "friend");
  h.facts[`cus_${friend}`] = { everSubscribed: true, subscriptionStatus: "active", firstPaidAt: h.now() };
  h.advance(31); await h.call("POST", "/v1/admin/referrals/run", "root");
  h.facts[`cus_${friend}`].refundedOrDisputed = true;
  h.advance(5);
  assert.equal((await h.call("POST", "/v1/admin/referrals/run", "root")).body.reversed, 1);
  assert.deepEqual(h.balance.map((b) => b.cents), [-500, 500]);
});

test("teen inviters earn nothing; monthly cap holds until next month", async () => {
  const h = await harness();
  await h.setup("teen", 2011);
  const link = (await h.call("POST", "/v1/friends/invites", "teen")).body.token;
  await h.setup("pal");
  await h.call("POST", "/v1/friends/requests", "pal", { invite: link });
  await h.call("POST", "/v1/billing/checkout", "pal");
  h.facts[`cus_${await h.id("pal")}`] = { everSubscribed: true, subscriptionStatus: "active", firstPaidAt: h.now() };
  h.advance(31); await h.call("POST", "/v1/admin/referrals/run", "root");
  assert.equal(h.balance.length, 0);

  const h2 = await harness();
  await h2.settings.set({ "referral.capMonth": 1 });
  const link2 = (await (async () => { await h2.setup("inv"); return h2.call("POST", "/v1/friends/invites", "inv"); })()).body.token;
  for (const f of ["f1", "f2"]) {
    await h2.setup(f); await h2.call("POST", "/v1/friends/requests", f, { invite: link2 }); await h2.call("POST", "/v1/billing/checkout", f);
    h2.facts[`cus_${await h2.id(f)}`] = { everSubscribed: true, subscriptionStatus: "active", firstPaidAt: h2.now() };
  }
  h2.advance(31);
  assert.equal((await h2.call("POST", "/v1/admin/referrals/run", "root")).body.credited, 1);
  h2.advance(31);
  assert.equal((await h2.call("POST", "/v1/admin/referrals/run", "root")).body.credited, 1, "next month");
});
