import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { suite, test } from "../scripts/run-tests.js";
import { createChildConsent } from "../src/domain/child-consent.js";
import { createLocalSocialStore } from "../src/local/settings-picks.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";

suite("Limited pending parental consent and private bootstrap");
const asParent = a => ({ athleteId: a.athleteId, email: a.email, emailVerified: true });
async function fixture(run, full = false) {
  const root = await mkdtemp(join(tmpdir(), "child-consent-"));
  try {
    let at = Date.parse("2026-12-05T12:00:00Z"), calls = 0, checks = 0;
    const social = createLocalSocialStore({ root }), athletes = createLocalAthleteStore({ root, now: () => at });
    const a = await athletes.findOrCreateByIdentity("cognito:parent-a", "a@example.test");
    const b = await athletes.findOrCreateByIdentity("cognito:parent-b", "b@example.test");
    const notices = [], delivery = { fail: false };
    let grant = { status: "pending" }, lastId, jurisdiction = "US";
    const publicConfiguration = { sdkBaseUrl: "https://kai-api.test.k-id.com/fapi/v1", appName: "AeroBeat" };
    const provider = {
      publicConfiguration,
      async createConsentRequest(input) { jurisdiction = input.jurisdiction; return { status: "pending", binding: { jurisdiction }, publicConfiguration }; },
      async claim(binding, token, options) {
        assert.equal(token, "fixture-single-use-token"); assert.equal(options.parentAthleteId, a.athleteId);
        return { status: "approved", binding: { ...binding, sessionId: "test-child-session" } };
      },
      async onSession(binding, options) { assert.equal(options.parentAthleteId, a.athleteId); return { status: "approved", binding }; },
      async verifyCurrentGrant(binding, options) { checks++; assert.equal(options.parentAthleteId, a.athleteId); return { ...grant, jurisdiction }; },
    };
    const lifecycle = { failRemove: false, failIdentity: false, failProvider: false, providerResult: { deleted: true, scope: "session-and-embedded-consent" }, erased: [], removed: [], events: [] };
    const domain = createChildConsent({ social, provider, noticeVersion: "direct-notice-test-v1", now: () => at,
      ...(full ? { athletes, activity: { recent: async () => lifecycle.events },
        exportChild: async id => ({ account: await athletes.get(id), family: await domain.inventory(id) }),
        removeChild: async id => {
          await domain.beforeRemove(id);
          if (lifecycle.beforeCleanup) await lifecycle.beforeCleanup(id);
          if (lifecycle.failRemove) throw new Error("synthetic application cleanup failure");
          await athletes.prepareRemoval(id);
          if (lifecycle.failIdentity) throw new Error("synthetic identity removal failure");
          await athletes.remove(id); lifecycle.removed.push(id); await domain.afterRemove(id);
        },
        eraseProviderData: async proof => {
          if (lifecycle.failProvider) throw new Error("synthetic scoped provider erasure failure");
          lifecycle.erased.push(proof); return lifecycle.providerResult;
        },
      } : {}),
      sendNotice: async notice => { if (delivery.fail) throw new Error("synthetic delivery failure"); notices.push(notice); },
      bootstrapChild: async ({ verifiedIdentity, enrollmentId, parentAthleteId }) => {
        calls++;
        return athletes.createChildByIdentity(verifiedIdentity.identity, { enrollmentId, parentAthleteId });
      } });
    const start = async (extra = {}) => {
      const result = await domain.start({ parentEmail: a.email, ageYears: 10, country: "US", residenceConfirmed: true, noticeVersion: "direct-notice-test-v1", ...extra });
      lastId = result.enrollmentId; return result;
    };
    const approve = async () => {
      grant = { status: "approved", sessionId: "test-child-session", kuid: "test-child-kuid", scopes: ["private-account"], parentIdentityMatched: true };
      if (!(await social.get("parental-consent", lastId + ":claim"))) await domain.claim(asParent(a), lastId, "fixture-single-use-token");
    };
    await run({ social, athletes, a, b, provider, domain, start, approve, notices, delivery, lifecycle, now: () => at,
      grant: v => { grant = v; }, advance: ms => { at += ms; }, calls: () => calls, checks: () => checks });
  } finally { await rm(root, { recursive: true, force: true }); }
}
const kid = { identity: "cognito:synthetic-child" };
const rejects = (operation, code) => assert.rejects(operation, e => e.code === code);

test("guest pending is minimal and cannot create any child athlete", () => fixture(async ({ domain, social, a, start, calls, notices }) => {
  const pending = await start({ parentApproved: true, parentAthleteId: "untrusted-client" });
  assert.equal(pending.status, "pending");
  assert.equal(pending.verificationUrl, undefined);
  assert.equal((await domain.poll(asParent(a), pending.enrollmentId)).status, "pending");
  await rejects(() => domain.bootstrap(asParent(a), pending.enrollmentId, kid), "authorization_pending");
  assert.equal(calls(), 0);
  assert.equal(notices.length, 1);
  const rows = await social.query("parental-consent", "");
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]).sort(), ["sk", "enrollmentId", "parentEmail", "country", "eligibility", "noticeVersion", "expiresAt", "binding"].sort());
  assert.deepEqual(rows[0].binding, { jurisdiction: "US" });
  assert.equal(pending.publicConfiguration.sdkBaseUrl, "https://kai-api.test.k-id.com/fapi/v1");
  assert.equal(JSON.stringify(rows).includes("birth"), false);
  assert.equal(JSON.stringify(rows).includes(kid.identity), false);
  assert.equal(JSON.stringify(rows).includes("untrusted-client"), false);
}));

test("guest recovery masks contact and permits at most one reminder", () => fixture(async ({ domain, start, notices }) => {
  const pending = await start();
  const limited = await domain.peek(pending.enrollmentId);
  assert.equal(limited.destination, "a***@example.test");
  assert.equal(limited.verificationUrl, undefined);
  assert.equal(limited.parentEmail, undefined);
  assert.equal(limited.parentAthleteId, undefined);
  assert.deepEqual(await domain.remind(pending.enrollmentId), { reminderSent: true });
  await rejects(() => domain.remind(pending.enrollmentId), "rate_limited");
  assert.equal(notices.length, 2);
}));

test("guest can cancel limited pending contact, never an approved account", () => fixture(async ({ domain, social, a, start, approve }) => {
  const pending = await start();
  assert.deepEqual(await domain.cancel(pending.enrollmentId), { cancelled: true });
  assert.deepEqual(await social.query("parental-consent", ""), []);
  const approved = await start(); await approve();
  await domain.poll(asParent(a), approved.enrollmentId);
  await rejects(() => domain.cancel(approved.enrollmentId), "forbidden_tier");
}));

test("undelivered notice is not reported sent or retained for marketing", () => fixture(async ({ domain, social, start, delivery, calls }) => {
  delivery.fail = true;
  await rejects(() => start(), "provider_unavailable");
  assert.deepEqual(await social.query("parental-consent", ""), []);
  assert.equal(calls(), 0);
}));

test("another parent cannot poll, claim or revoke enrollment", () => fixture(async ({ domain, a, b, start, approve, calls }) => {
  const pending = await start(); await approve();
  for (const operation of [() => domain.poll(asParent(b), pending.enrollmentId), () => domain.bootstrap(asParent(b), pending.enrollmentId, kid), () => domain.revoke(asParent(b), pending.enrollmentId)]) await rejects(operation, "provider_not_found");
  assert.equal(calls(), 0);
  assert.equal((await domain.poll(asParent(a), pending.enrollmentId)).status, "approved");
}));

test("fresh verified approver permits exactly one protected private identity", () => fixture(async ({ domain, athletes, a, start, approve, calls }) => {
  const pending = await start(); await approve();
  const result = await domain.bootstrap(asParent(a), pending.enrollmentId, kid);
  assert.deepEqual(result.scopes, ["private-account"]);
  assert.equal(calls(), 1);
  assert.deepEqual(await domain.bootstrap(asParent(a), pending.enrollmentId, kid), result);
  assert.equal(calls(), 1);
  const stored = await athletes.get(result.childAthleteId);
  assert.equal(stored.prefs.childEnrollmentId, pending.enrollmentId);
  assert.equal(stored.prefs.managingParentId, a.athleteId);
  assert.equal(stored.email, undefined);
  assert.equal(await domain.authorizeChild(a.athleteId, pending.enrollmentId, result.childAthleteId), true);
  await rejects(() => domain.bootstrap(asParent(a), pending.enrollmentId, { identity: "cognito:other-child" }), "input_stale");
}));

test("an existing parent link follows authenticated ID, never a later email match", () => fixture(async ({ domain, a, b, start, approve }) => {
  const pending = await start(); await approve();
  await domain.bootstrap(asParent(a), pending.enrollmentId, kid);
  assert.equal((await domain.poll({ ...asParent(a), email: "changed@example.test" }, pending.enrollmentId)).status, "approved");
  await rejects(() => domain.poll({ ...asParent(b), email: a.email }, pending.enrollmentId), "provider_not_found");
}));

test("provider PASS without matching authenticated parent never bootstraps", () => fixture(async ({ domain, a, start, grant, calls }) => {
  const pending = await start();
  await domain.claim(asParent(a), pending.enrollmentId, "fixture-single-use-token");
  grant({ status: "approved", sessionId: "test-child-session", kuid: "k", scopes: ["private-account"], parentIdentityMatched: false });
  await rejects(() => domain.bootstrap(asParent(a), pending.enrollmentId, kid), "provider_payload");
  assert.equal(calls(), 0);
}));

test("refusal deletes pending contact and late approved data cannot revive it", () => fixture(async ({ domain, social, provider, a, start, grant, calls }) => {
  const pending = await start();
  provider.claim = async binding => ({ status: "refused", binding: { ...binding, challengeId: "refused-challenge" } });
  assert.equal((await domain.claim(asParent(a), pending.enrollmentId, "fixture-single-use-token")).status, "refused");
  assert.deepEqual(await social.query("parental-consent", ""), []);
  grant({ status: "approved", sessionId: "test-child-session", kuid: "test-child-kuid", scopes: ["private-account"], parentIdentityMatched: true });
  await rejects(() => domain.bootstrap(asParent(a), pending.enrollmentId, kid), "provider_not_found");
  assert.equal(calls(), 0);
}));

test("seven-day expiry removes pending contact and binding in nightly path", () => fixture(async ({ domain, social, a, start, advance, calls }) => {
  const pending = await start(); advance(7 * 86400000);
  assert.deepEqual(await domain.expire(), { removed: 1 });
  assert.deepEqual(await social.query("parental-consent", ""), []);
  await rejects(() => domain.bootstrap(asParent(a), pending.enrollmentId, kid), "provider_not_found");
  assert.equal(calls(), 0);
}));

test("revocation denies active child and ignores a later approved response", () => fixture(async ({ domain, a, start, approve, calls, checks }) => {
  const pending = await start(); await approve();
  const result = await domain.bootstrap(asParent(a), pending.enrollmentId, kid);
  await domain.revoke(asParent(a), pending.enrollmentId);
  const before = checks();
  assert.equal(await domain.authorizeChild(a.athleteId, pending.enrollmentId, result.childAthleteId), false);
  await rejects(() => domain.bootstrap(asParent(a), pending.enrollmentId, kid), "authorization_pending");
  assert.equal(calls(), 1); assert.equal(checks(), before);
}));

test("in-flight provider result cannot undo completed revocation", () => fixture(async ({ domain, provider, a, start, approve }) => {
  const pending = await start(); await approve();
  await domain.bootstrap(asParent(a), pending.enrollmentId, kid);
  let release, entered;
  const arrived = new Promise(resolve => { entered = resolve; });
  provider.verifyCurrentGrant = async () => { entered(); return new Promise(resolve => { release = resolve; }); };
  const polling = domain.poll(asParent(a), pending.enrollmentId);
  await arrived;
  await domain.revoke(asParent(a), pending.enrollmentId);
  release({ status: "approved", sessionId: "test-child-session", kuid: "test-child-kuid", scopes: ["private-account"], parentIdentityMatched: true });
  assert.equal((await polling).status, "revoked");
}));

test("provider errors deny bootstrap while preserving retryable pending", () => fixture(async ({ domain, social, provider, a, start, calls }) => {
  const pending = await start();
  await domain.claim(asParent(a), pending.enrollmentId, "fixture-single-use-token");
  provider.verifyCurrentGrant = async () => { throw new Error("synthetic provider unavailable"); };
  await assert.rejects(() => domain.bootstrap(asParent(a), pending.enrollmentId, kid), /synthetic provider unavailable/);
  assert.equal(calls(), 0);
  assert.ok(await social.get("parental-consent", pending.enrollmentId));
}));

test("unsupported markets, stale notice and missing joint agreement do not start", () => fixture(async ({ start, calls }) => {
  await rejects(() => start({ noticeVersion: "superseded-notice" }), "invalid_request");
  await rejects(() => start({ country: "AU" }), "age_required");
  await rejects(() => start({ country: "FR" }), "invalid_request");
  assert.equal((await start({ country: "FR", childAgreement: true })).status, "pending");
  assert.equal(calls(), 0);
}));

async function enrolled(ctx) {
  const pending = await ctx.start(); await ctx.approve();
  return { id: pending.enrollmentId, ...(await ctx.domain.bootstrap(asParent(ctx.a), pending.enrollmentId, kid)) };
}
const DAY = 86400000;

test("verified parent rights use the pinned owner, not another parent, child bearer or new email match", () => fixture(async ctx => {
  const { domain, a, b } = ctx, { id, childAthleteId } = await enrolled(ctx);
  assert.equal((await domain.list(asParent(a))).children[0].childAthleteId, childAthleteId);
  assert.deepEqual(await domain.list(asParent(b)), { children: [] });
  assert.equal((await domain.review(asParent(a), id)).status, "active");
  const exported = await domain.export({ ...asParent(a), email: "new@example.test" }, id);
  assert.equal(exported.account.athleteId, childAthleteId); assert.equal(exported.family[0].role, "child");
  for (const operation of ["review", "export", "revoke", "retain"]) {
    await rejects(() => domain[operation]({ ...asParent(b), email: a.email }, id), "provider_not_found");
    await rejects(() => domain[operation]({ ...asParent(a), emailVerified: false }, id), "unauthenticated");
  }
  for (const suffix of [":parent", ":child", ":proof", ":stopped"]) await rejects(() => domain.peek(id + suffix), "invalid_request");
}, true));

test("withdrawal denies access before failing application cleanup; rights remain usable and nightly finishes without child credentials", () => fixture(async ctx => {
  const { domain, social, athletes, lifecycle, provider, a, b } = ctx, { id, childAthleteId } = await enrolled(ctx);
  const bBefore = await athletes.get(b.athleteId); lifecycle.failRemove = true;
  lifecycle.beforeCleanup = async () => assert.equal(await domain.authorizeChild(a.athleteId, id, childAthleteId), false, "both API token paths share this guard, invoked before any cleanup");
  const result = await domain.revoke(asParent(a), id);
  assert.equal(result.deletionPending, true); assert.equal(result.deleted, false);
  assert.equal((await domain.peek(id)).destination, undefined);
  const base = await social.get("parental-consent", id), proof = await social.get("parental-consent", id + ":proof");
  assert.deepEqual(Object.keys(base).sort(), ["country", "enrollmentId", "expiresAt", "noticeVersion"]);
  assert.deepEqual(proof, { sessionId: "test-child-session" });
  assert.equal(JSON.stringify(await social.query("parental-consent", "")).includes("a@example.test"), false);
  provider.verifyCurrentGrant = async () => { throw new Error("gameplay verification must not gate stopped rights"); };
  assert.equal((await domain.review(asParent(a), id)).status, "deleting");
  assert.equal((await domain.export(asParent(a), id)).account.athleteId, childAthleteId);
  lifecycle.failRemove = false; assert.equal((await domain.expire()).completed, 1);
  assert.equal(await athletes.get(childAthleteId), null); assert.deepEqual(await athletes.get(b.athleteId), bBefore);
  assert.deepEqual(await social.query("parental-consent", ""), []);
}, true));

test("identity removal failure retains a minimized athlete and consent binding until nightly retry", () => fixture(async ctx => {
  const { domain, social, athletes, lifecycle, a } = ctx, { id, childAthleteId } = await enrolled(ctx);
  lifecycle.failIdentity = true;
  assert.equal((await domain.revoke(asParent(a), id)).deletionPending, true);
  const marker = await athletes.get(childAthleteId);
  assert.equal(marker.deleting, true); assert.equal(marker.prefs, undefined);
  assert.equal((await social.get("parental-consent", id + ":child")).athleteId, childAthleteId);
  assert.equal(await domain.authorizeChild(a.athleteId, id, childAthleteId), false);
  lifecycle.failIdentity = false; await domain.expire();
  assert.equal(await athletes.get(childAthleteId), null); assert.deepEqual(await social.query("parental-consent", ""), []);
}, true));

test("provider erasure failure after athlete deletion keeps rights and retry binding without full contact or proof", () => fixture(async ctx => {
  const { domain, social, athletes, lifecycle, a } = ctx, { id, childAthleteId } = await enrolled(ctx);
  lifecycle.failProvider = true;
  assert.equal((await domain.revoke(asParent(a), id)).deletionPending, true);
  assert.equal(await athletes.get(childAthleteId), null);
  assert.equal((await domain.review(asParent(a), id)).status, "deletionPending");
  assert.deepEqual(await domain.export(asParent(a), id), { deleted: false, deletionPending: true, data: null });
  assert.deepEqual(await social.get("parental-consent", id + ":proof"), { sessionId: "test-child-session" });
  lifecycle.failProvider = false; await domain.expire();
  assert.deepEqual(await social.query("parental-consent", ""), []);
}, true));

test("saved provider deletion confirmation survives interrupted local metadata erasure", () => fixture(async ctx => {
  const { domain, social, lifecycle, a } = ctx, { id } = await enrolled(ctx);
  const del = social.del; let fail = true;
  social.del = async (pk, sk) => {
    if (pk === "parental-consent" && sk === id + ":child" && fail) { fail = false; throw new Error("synthetic local metadata erase failure"); }
    return del(pk, sk);
  };
  assert.equal((await domain.revoke(asParent(a), id)).deletionPending, true);
  assert.ok((await social.get("parental-consent", id + ":stopped")).providerSessionErasedAt);
  assert.equal(lifecycle.erased.length, 1);
  await domain.expire();
  assert.equal(lifecycle.erased.length, 1, "a saved true confirmation does not require a second provider deletion");
  assert.deepEqual(await social.query("parental-consent", ""), []);
}, true));

test("an unconfirmed provider session deletion remains pending and retries immediately, not at seven-day TTL", () => fixture(async ctx => {
  const { domain, social, lifecycle, a, start, approve } = ctx;
  const pending = await start(); await approve(); await domain.poll(asParent(a), pending.enrollmentId);
  lifecycle.providerResult = { deleted: false, reason: "session-not-found-erasure-unconfirmed" };
  const result = await domain.revoke(asParent(a), pending.enrollmentId);
  assert.equal(result.deleted, false); assert.equal(result.deletionPending, true);
  assert.ok(await social.get("parental-consent", pending.enrollmentId + ":parent"));
  const attempts = lifecycle.erased.length;
  assert.ok((await domain.expire()).failed >= 1); assert.ok(lifecycle.erased.length > attempts);
  assert.ok(await social.get("parental-consent", pending.enrollmentId + ":proof"));
  lifecycle.providerResult = { deleted: true, scope: "session-and-embedded-consent" };
  assert.equal((await domain.expire()).removed, 1);
  assert.deepEqual(await social.query("parental-consent", ""), []);
}, true));

test("expiry cannot discard an orphan athlete's binding instead of full cleanup, even when consent proof is missing", () => fixture(async ctx => {
  const { domain, social, athletes, lifecycle, a, advance } = ctx, { id, childAthleteId } = await enrolled(ctx);
  await social.del("parental-consent", id + ":child"); await social.del("parental-consent", id + ":proof");
  lifecycle.failRemove = true; advance(7 * DAY);
  assert.ok((await domain.expire()).failed >= 1);
  assert.ok(await athletes.get(childAthleteId)); assert.ok(await social.get("parental-consent", id + ":child"));
  assert.equal(await domain.authorizeChild(a.athleteId, id, childAthleteId), false);
  lifecycle.failRemove = false; await domain.expire();
  assert.equal(await athletes.get(childAthleteId), null); assert.deepEqual(await social.query("parental-consent", ""), []);
}, true));

test("full composition expires seven-day pending contact without claiming unsupported challenge erasure", () => fixture(async ({ domain, start, social, lifecycle, advance }) => {
  await start(); advance(7 * DAY); assert.equal((await domain.expire()).removed, 1);
  assert.deepEqual(await social.query("parental-consent", ""), []); assert.equal(lifecycle.erased.length, 0);
}, true));

test("365-day inactivity sends one notice, then a 30-day opportunity before actual disposal", () => fixture(async ctx => {
  const { domain, athletes, social, notices, advance } = ctx, { childAthleteId } = await enrolled(ctx);
  advance(365 * DAY - 1); assert.equal((await domain.expire()).notices, 0);
  advance(1); assert.equal((await domain.expire()).notices, 1);
  assert.equal(notices.at(-1).reason, "inactivity"); assert.equal((await domain.expire()).notices, 0);
  advance(30 * DAY - 1); await domain.expire(); assert.ok(await athletes.get(childAthleteId));
  advance(1); assert.equal((await domain.expire()).completed, 1);
  assert.equal(await athletes.get(childAthleteId), null); assert.deepEqual(await social.query("parental-consent", ""), []);
}, true));

test("current consent retention or recent actual activity cancels an inactivity deadline", () => fixture(async ctx => {
  const { domain, social, lifecycle, a, advance, now } = ctx, { id } = await enrolled(ctx);
  advance(365 * DAY); await domain.expire(); assert.ok(await social.get("parental-consent", id + ":inactivity"));
  assert.deepEqual(await domain.retain(asParent(a), id), { retained: true });
  assert.equal(await social.get("parental-consent", id + ":inactivity"), null);
  advance(365 * DAY); await domain.expire(); assert.ok(await social.get("parental-consent", id + ":inactivity"));
  lifecycle.events.push({ at: now() }); await domain.expire();
  assert.equal(await social.get("parental-consent", id + ":inactivity"), null);
}, true));

test("parent self-deletion stops all children before downstream failure and nightly finishes the family", () => fixture(async ctx => {
  const { domain, athletes, social, lifecycle, a, b } = ctx, { id, childAthleteId } = await enrolled(ctx);
  lifecycle.failRemove = true;
  await rejects(() => domain.beforeRemove(a.athleteId), "internal");
  assert.equal(await domain.authorizeChild(a.athleteId, id, childAthleteId), false);
  assert.ok(await athletes.get(a.athleteId)); assert.ok(await athletes.get(childAthleteId));
  lifecycle.failRemove = false; await domain.expire();
  assert.equal(await athletes.get(a.athleteId), null); assert.equal(await athletes.get(childAthleteId), null);
  assert.ok(await athletes.get(b.athleteId)); assert.deepEqual(await social.query("parental-consent", ""), []);
}, true));

test("child self-delete uses the same stop/full-cleanup/provider finalization without deleting the parent", () => fixture(async ctx => {
  const { athletes, social, lifecycle, a } = ctx, { childAthleteId } = await enrolled(ctx);
  // The real account-data helper invokes these before/after seams around its own
  // cleanup; the fixture's removeChild composes that same order over real stores.
  const removed = await ctx.domain.beforeRemove(childAthleteId);
  assert.equal(removed, undefined);
  await athletes.prepareRemoval(childAthleteId); await athletes.remove(childAthleteId); await ctx.domain.afterRemove(childAthleteId);
  assert.ok(await athletes.get(a.athleteId)); assert.equal(lifecycle.erased.length, 1);
  assert.deepEqual(await social.query("parental-consent", ""), []);
}, true));

for (const change of ["withdrawal", "expiry", "parent deletion"]) test(`late first bootstrap after ${change} is denied and actual athlete bytes remain discoverable for cleanup`, () => fixture(async ctx => {
  const { domain, athletes, social, a, start, approve, advance } = ctx;
  const pending = await start(); await approve();
  const create = athletes.createChildByIdentity;
  let arrived, release; const entered = new Promise(resolve => { arrived = resolve; });
  const waiting = new Promise(resolve => { release = resolve; });
  athletes.createChildByIdentity = async (...args) => { arrived(); await waiting; return create(...args); };
  const bootstrapping = domain.bootstrap(asParent(a), pending.enrollmentId, kid);
  await entered;
  if (change === "withdrawal") await domain.revoke(asParent(a), pending.enrollmentId);
  if (change === "expiry") { advance(7 * DAY); await domain.expire(); }
  if (change === "parent deletion") { await domain.beforeRemove(a.athleteId); await athletes.remove(a.athleteId); await domain.afterRemove(a.athleteId); }
  release(); await rejects(() => bootstrapping, "authorization_pending");
  const [orphan] = await athletes.managedChildren(); assert.ok(orphan);
  assert.equal(await domain.authorizeChild(a.athleteId, pending.enrollmentId, orphan.athleteId), false);
  await domain.expire(); assert.deepEqual(await athletes.managedChildren(), []);
  assert.deepEqual(await social.query("parental-consent", ""), []);
}, true));
