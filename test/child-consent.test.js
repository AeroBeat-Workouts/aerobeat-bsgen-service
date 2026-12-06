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
async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "child-consent-"));
  try {
    const social = createLocalSocialStore({ root }), athletes = createLocalAthleteStore({ root });
    const a = await athletes.findOrCreateByIdentity("cognito:parent-a", "a@example.test");
    const b = await athletes.findOrCreateByIdentity("cognito:parent-b", "b@example.test");
    const notices = [], delivery = { fail: false };
    let at = Date.parse("2026-12-05T12:00:00Z"), calls = 0, checks = 0;
    let grant = { status: "pending" };
    const provider = {
      async createConsentRequest({ jurisdiction }) { return { status: "pending", binding: { challengeId: "synthetic-parental-challenge", jurisdiction }, verificationUrl: "https://provider.example.test/verify" }; },
      async verifyCurrentGrant(binding, options) { checks++; assert.equal(options.expectedApproverEmail, a.email); return { ...grant }; },
    };
    const domain = createChildConsent({ social, provider, noticeVersion: "direct-notice-test-v1", now: () => at,
      sendNotice: async notice => { if (delivery.fail) throw new Error("synthetic delivery failure"); notices.push(notice); },
      bootstrapChild: async ({ verifiedIdentity, enrollmentId, parentAthleteId }) => {
        calls++;
        return athletes.createChildByIdentity(verifiedIdentity.identity, { enrollmentId, parentAthleteId });
      } });
    const start = (extra = {}) => domain.start({ parentEmail: a.email, ageYears: 10, country: "US", residenceConfirmed: true, noticeVersion: "direct-notice-test-v1", ...extra });
    const approve = () => { grant = { status: "approved", sessionId: "test-child-session", kuid: "test-child-kuid", scopes: ["private-account"], parentIdentityMatched: true }; };
    await run({ social, athletes, a, b, provider, domain, start, approve, notices, delivery,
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
  assert.deepEqual(Object.keys(rows[0]).sort(), ["sk", "enrollmentId", "parentEmail", "country", "eligibility", "noticeVersion", "expiresAt", "binding", "verificationUrl"].sort());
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
  const approved = await start(); approve();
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
  const pending = await start(); approve();
  for (const operation of [() => domain.poll(asParent(b), pending.enrollmentId), () => domain.bootstrap(asParent(b), pending.enrollmentId, kid), () => domain.revoke(asParent(b), pending.enrollmentId)]) await rejects(operation, "provider_not_found");
  assert.equal(calls(), 0);
  assert.equal((await domain.poll(asParent(a), pending.enrollmentId)).status, "approved");
}));

test("fresh verified approver permits exactly one protected private identity", () => fixture(async ({ domain, athletes, a, start, approve, calls }) => {
  const pending = await start(); approve();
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
  const pending = await start(); approve();
  await domain.bootstrap(asParent(a), pending.enrollmentId, kid);
  assert.equal((await domain.poll({ ...asParent(a), email: "changed@example.test" }, pending.enrollmentId)).status, "approved");
  await rejects(() => domain.poll({ ...asParent(b), email: a.email }, pending.enrollmentId), "provider_not_found");
}));

test("provider PASS without matching authenticated parent never bootstraps", () => fixture(async ({ domain, a, start, grant, calls }) => {
  const pending = await start();
  grant({ status: "approved", sessionId: "s", kuid: "k", scopes: ["private-account"], parentIdentityMatched: false });
  await rejects(() => domain.bootstrap(asParent(a), pending.enrollmentId, kid), "provider_payload");
  assert.equal(calls(), 0);
}));

test("refusal deletes pending contact and late approved data cannot revive it", () => fixture(async ({ domain, social, a, start, grant, approve, calls }) => {
  const pending = await start(); grant({ status: "refused" });
  assert.equal((await domain.poll(asParent(a), pending.enrollmentId)).status, "refused");
  assert.deepEqual(await social.query("parental-consent", ""), []);
  approve(); await rejects(() => domain.bootstrap(asParent(a), pending.enrollmentId, kid), "provider_not_found");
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
  const pending = await start(); approve();
  const result = await domain.bootstrap(asParent(a), pending.enrollmentId, kid);
  await domain.revoke(asParent(a), pending.enrollmentId);
  const before = checks();
  assert.equal(await domain.authorizeChild(a.athleteId, pending.enrollmentId, result.childAthleteId), false);
  await rejects(() => domain.bootstrap(asParent(a), pending.enrollmentId, kid), "authorization_pending");
  assert.equal(calls(), 1); assert.equal(checks(), before);
}));

test("in-flight provider result cannot undo completed revocation", () => fixture(async ({ domain, provider, a, start, approve }) => {
  const pending = await start(); approve();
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
