import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { suite, test } from "../scripts/run-tests.js";
import { createKaiManager, KAI_FEATURES } from "../src/domain/kai-manager.js";
import { createChildConsent } from "../src/domain/child-consent.js";
import { createLocalSocialStore } from "../src/local/settings-picks.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createApi } from "../src/api/handler.js";

const SID = "11111111-1111-4111-8111-111111111111", CID = "22222222-2222-4222-8222-222222222222";
const TOKEN = "synthetic-opaque-single-use-token", DAY = 86400000;
const parent = a => ({ athleteId: a.athleteId, email: a.email, emailVerified: true });
const rejects = (fn, code) => assert.rejects(fn, e => e.code === code);
async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "kai-claim-"));
  try {
    let at = Date.parse("2026-12-05T12:00:00Z");
    const social = createLocalSocialStore({ root }), athletes = createLocalAthleteStore({ root, now: () => at });
    const a = await athletes.findOrCreateByIdentity("test:parent-a", "a@example.test"), b = await athletes.findOrCreateByIdentity("test:parent-b", "b@example.test");
    const calls = [], notices = [], state = {
      claimed: { type: "session", status: "PASS", sessionId: SID }, challenge: { type: "PARENTAL_CONSENT", status: "PASS", sessionId: SID },
      session: { sessionId: SID, status: "ACTIVE", jurisdiction: "US", kuid: "opaque-child-reference", hasApproverEmail: true,
        dateOfBirth: "2016-12-05", ageCategory: "CHILD", ageStatus: "VERIFIED", permissions: KAI_FEATURES.map(name => ({ name, enabled: true, managedBy: "GUARDIAN" })),
        ignoredRawDossier: "never-persist-this" }, deletion: { deleted: true },
    };
    const client = {
      publicConfiguration: { sdkBaseUrl: "https://kai-api.test.k-id.com/fapi/v1" },
      async claim(token) { calls.push(["claim", token]); return state.claimed; },
      async getChallengeStatus(id) { calls.push(["challenge", id]); return state.challenge; },
      async getSession(id) { calls.push(["session", id]); return state.session; },
      async deleteSession(id) { calls.push(["delete", id]); return state.deletion; },
    };
    const manager = createKaiManager({ client, now: () => at });
    const domain = createChildConsent({ social, athletes, provider: manager, now: () => at, noticeVersion: "v1",
      sendNotice: async notice => notices.push(notice),
      bootstrapChild: ({ verifiedIdentity, enrollmentId, parentAthleteId }) => athletes.createChildByIdentity(verifiedIdentity.identity, { enrollmentId, parentAthleteId }),
      eraseProviderData: proof => manager.deleteConsentData(proof),
      removeChild: async id => { await domain.beforeRemove(id); await athletes.prepareRemoval(id); await athletes.remove(id); await domain.afterRemove(id); },
    });
    const start = () => domain.start({ parentEmail: a.email, ageYears: 10, country: "US", residenceConfirmed: true, noticeVersion: "v1" });
    await run({ domain, manager, client, state, social, athletes, a, b, calls, notices, start, advance: ms => { at += ms; } });
  } finally { await rm(root, { recursive: true, force: true }); }
}

suite("Official Kai manager and durable enrollment protocol");
test("start has no vendor operation; claim pins parent/server session and exposes only sanitized current age and four features", () => fixture(async ({ domain, start, calls, a, social }) => {
  const pending = await start(); assert.equal(calls.length, 0);
  assert.equal(pending.publicConfiguration.supportEmail, "aerobeat.workouts@gmail.com");
  assert.equal(pending.publicConfiguration.appIconUrl, "https://www.aerobeat-workouts.com/favicon.ico");
  assert.equal((await domain.poll(parent(a), pending.enrollmentId)).status, "pending"); assert.equal(calls.length, 0);
  const result = await domain.claim(parent(a), pending.enrollmentId, TOKEN);
  assert.equal(result.status, "approved"); assert.equal(result.current.ageYears, 10);
  assert.deepEqual(result.current.permissions, Object.fromEntries(KAI_FEATURES.map(name => [name, true])));
  assert.deepEqual(calls.map(c => c[0]), ["claim", "session"]);
  const rows = JSON.stringify(await social.query("parental-consent", ""));
  for (const secret of [TOKEN, "2016-12-05", "dateOfBirth", "never-persist-this", "ignoredRawDossier", "approverEmail"]) assert.equal(rows.includes(secret), false, secret);
  assert.equal(JSON.stringify(result).includes(SID), false); assert.equal(JSON.stringify(result).includes("opaque-child-reference"), false);
  assert.deepEqual(await social.get("parental-consent", pending.enrollmentId + ":claim"), { parentAthleteId: a.athleteId, jurisdiction: "US", sessionId: SID });
  await rejects(() => domain.claim(parent(a), pending.enrollmentId, "new-token"), "input_stale");
  assert.equal(calls.filter(c => c[0] === "claim").length, 1);
}));

test("invalid or reused SDK token never pins vendor IDs; a new token can retry without changing the owning parent", () => fixture(async ({ domain, client, start, social, a, b }) => {
  const pending = await start(), id = pending.enrollmentId, claim = client.claim;
  for (const providerCode of ["CLAIM_TOKEN_INVALID", "CLAIM_TOKEN_CLAIMED"]) {
    client.claim = async () => { const error = new Error(TOKEN); error.code = "KAI_HTTP_ERROR"; error.providerCode = providerCode; throw error; };
    await assert.rejects(() => domain.claim(parent(a), id, TOKEN), error => error.code === "invalid_request" && !error.message.includes(TOKEN));
    assert.equal(await social.get("parental-consent", id + ":claim"), null);
    assert.equal(await social.get("parental-consent", id + ":proof"), null);
    assert.equal((await social.get("parental-consent", id + ":parent")).athleteId, a.athleteId);
  }
  await rejects(() => domain.claim({ ...parent(b), email: a.email }, id, TOKEN), "provider_not_found");
  client.claim = claim; assert.equal((await domain.claim(parent(a), id, TOKEN)).status, "approved");
}));

test("pending claim uses exactly one stored challenge read per session event; ordinary polls never poll challenges", () => fixture(async ({ domain, start, calls, state, a, social }) => {
  state.claimed = { type: "challenge", status: "PENDING", challengeId: CID };
  state.challenge = { type: "PARENTAL_CONSENT", status: "IN_PROGRESS" };
  const pending = await start(); const id = pending.enrollmentId;
  assert.equal((await domain.claim(parent(a), id, TOKEN)).status, "pending");
  assert.equal((await domain.poll(parent(a), id)).status, "pending"); assert.equal(calls.length, 1);
  assert.equal((await domain.onSession(parent(a), id)).status, "pending");
  assert.deepEqual(calls.at(-1), ["challenge", CID]);
  state.challenge = { type: "PARENTAL_CONSENT", status: "PASS", sessionId: SID };
  assert.equal((await domain.onSession(parent(a), id)).status, "approved");
  assert.deepEqual(calls.slice(-2), [["challenge", CID], ["session", SID]]);
  await domain.onSession(parent(a), id); await domain.poll(parent(a), id);
  assert.equal(calls.filter(c => c[0] === "challenge").length, 2, "already bound session never rechecks challenge");
  assert.equal((await social.get("parental-consent", id + ":claim")).sessionId, SID);
}));

test("known fresh age13+ routes NEW bootstrap to normal accounts but a birthday neither erases nor unlocks an existing child", () => fixture(async ({ domain, state, a, start, athletes }) => {
  const pending = await start(); const id = pending.enrollmentId;
  state.session.dateOfBirth = "2013-12-05"; await domain.claim(parent(a), id, TOKEN);
  await rejects(() => domain.bootstrap(parent(a), id, { identity: "test:child" }), "age_required");
  assert.deepEqual(await athletes.managedChildren(), []);
  state.session.dateOfBirth = "2016-12-05";
  const created = await domain.bootstrap(parent(a), id, { identity: "test:child" });
  state.session.dateOfBirth = "2010-12-05";
  assert.equal((await domain.poll(parent(a), id)).current.ageYears, 16);
  assert.equal(await domain.authorizeChild(a.athleteId, id, created.childAthleteId), true);
  assert.deepEqual(await domain.bootstrap(parent(a), id, { identity: "test:child" }), created);
  await domain.expire(); assert.ok(await athletes.get(created.childAthleteId));
}));

test("no exact age is manufactured when optional vendor age metadata is absent", () => fixture(async ({ domain, state, a, start }) => {
  delete state.session.dateOfBirth;
  const pending = await start(); const result = await domain.claim(parent(a), pending.enrollmentId, TOKEN);
  assert.equal(result.status, "approved"); assert.equal(Object.hasOwn(result.current, "ageYears"), false);
}));

test("missing parental signal, refusal and current missing session never mean approved", () => fixture(async ({ domain, state, a, start, social }) => {
  state.claimed = { type: "challenge", status: "FAIL", challengeId: CID };
  let pending = await start(); assert.equal((await domain.claim(parent(a), pending.enrollmentId, TOKEN)).status, "refused");
  assert.deepEqual(await social.query("parental-consent", ""), []);
  state.claimed = { type: "session", status: "PASS", sessionId: SID }; state.session.hasApproverEmail = false;
  pending = await start(); assert.equal((await domain.claim(parent(a), pending.enrollmentId, TOKEN)).status, "refused");
  assert.ok(await social.get("parental-consent", pending.enrollmentId + ":stopped"));
  await domain.expire(); assert.deepEqual(await social.query("parental-consent", ""), []);
  state.session = null; pending = await start();
  assert.equal((await domain.claim(parent(a), pending.enrollmentId, TOKEN)).status, "revoked");
  await rejects(() => domain.bootstrap(parent(a), pending.enrollmentId, { identity: "test:child" }), "authorization_pending");
}));

for (const change of ["withdrawal", "expiry", "parent deletion"]) test(`late claimed session after ${change} keeps only minimal scoped-erasure retry and cannot revive contact or athlete`, () => fixture(async ({ domain, client, state, a, start, social, athletes, advance }) => {
  const pending = await start(), id = pending.enrollmentId;
  let arrived, release; const entered = new Promise(resolve => { arrived = resolve; }), waiting = new Promise(resolve => { release = resolve; });
  const claim = client.claim; client.claim = async token => { const result = await claim(token); arrived(); await waiting; return result; };
  const inFlight = domain.claim(parent(a), id, TOKEN); await entered;
  await rejects(() => domain.claim(parent(a), id, "another-sdk-token"), "input_stale");
  if (change === "withdrawal") assert.equal((await domain.revoke(parent(a), id)).deletionPending, true, "do not erase the exchange while its session ID is unknown");
  if (change === "expiry") { advance(7 * DAY); await domain.expire(); }
  if (change === "parent deletion") { await domain.beforeRemove(a.athleteId); await athletes.remove(a.athleteId); await rejects(() => domain.afterRemove(a.athleteId), "internal"); }
  state.deletion = { deleted: false }; release();
  const result = await inFlight; assert.notEqual(result.status, "approved"); assert.equal(result.deletionPending, true);
  const rows = await social.query("parental-consent", ""), json = JSON.stringify(rows);
  assert.ok(json.includes(SID)); for (const value of [a.email, TOKEN, "2016-12-05", "opaque-child-reference"]) assert.equal(json.includes(value), false);
  assert.equal((await social.get("parental-consent", id))?.parentEmail, undefined); assert.deepEqual(await athletes.managedChildren(), []);
  state.deletion = { deleted: true }; await domain.expire();
  assert.deepEqual(await social.query("parental-consent", ""), []);
}));

test("late single challenge PASS after withdrawal cannot forget its new session even though no callback IDs are accepted", () => fixture(async ({ domain, client, state, a, start, social }) => {
  state.claimed = { type: "challenge", status: "PENDING", challengeId: CID };
  const pending = await start(), id = pending.enrollmentId; await domain.claim(parent(a), id, TOKEN);
  let arrived, release; const entered = new Promise(resolve => { arrived = resolve; }), waiting = new Promise(resolve => { release = resolve; });
  const read = client.getChallengeStatus; client.getChallengeStatus = async cid => { const value = await read(cid); arrived(); await waiting; return value; };
  const inFlight = domain.onSession(parent(a), id); await entered; await domain.revoke(parent(a), id);
  state.deletion = { deleted: false }; release();
  assert.equal((await inFlight).deletionPending, true);
  assert.deepEqual(await social.get("parental-consent", id + ":claim"), { sessionId: SID });
  assert.equal((await social.get("parental-consent", id))?.parentEmail, undefined);
  state.deletion = { deleted: true }; await domain.expire(); assert.deepEqual(await social.query("parental-consent", ""), []);
}));

test("actual API ignores SDK callback IDs/status and denies foreign, unverified, device, child and admin claim authority", () => fixture(async ({ domain, a, b, start, calls, state }) => {
  const pending = await start(), path = `/v1/parental-consent/enrollments/${pending.enrollmentId}`;
  const normal = { subject: a.athleteId, tier: "free", verifiedEmail: a.email };
  const identities = { parent: normal, foreign: { ...normal, subject: b.athleteId, verifiedEmail: b.email }, device: { subject: a.athleteId, verified: true, email: a.email }, unverified: { subject: a.athleteId, email: a.email }, child: { ...normal, managedChild: true }, admin: { ...normal, subject: "admin-token" } };
  const api = createApi({ pipeline: {}, childConsent: domain, resolveIdentity: async token => identities[token] });
  const post = (suffix, token, body) => api.handle({ method: "POST", path: path + suffix, headers: token ? { authorization: `Bearer ${token}` } : {}, body });
  for (const token of [undefined, "device", "unverified", "child", "admin", "foreign"]) {
    const expected = token === "foreign" ? 404 : 401;
    assert.equal((await post("/claim", token, { claimToken: TOKEN })).status, expected);
    assert.equal((await post("/session", token, { sessionId: SID, status: "PASS" })).status, expected);
  }
  assert.equal(calls.length, 0);
  assert.equal((await post("/session", "parent", { sessionId: SID, status: "PASS" })).body.code, "authorization_pending");
  state.claimed = { type: "challenge", status: "PENDING", challengeId: CID };
  assert.equal((await post("/claim", "parent", { claimToken: TOKEN, parentAthleteId: b.athleteId, sessionId: "forged", status: "PASS" })).body.status, "pending");
  const response = await post("/session", "parent", { sessionId: "forged", challengeId: "forged", status: "FAIL", dateOfBirth: "2000-01-01" });
  assert.equal(response.status, 200); assert.equal(response.body.status, "approved"); assert.equal(response.headers["cache-control"], "private, no-store");
  assert.deepEqual(calls.slice(-2), [["challenge", CID], ["session", SID]]);
  const changed = { ...identities.foreign, verifiedEmail: a.email }; identities.foreign = changed;
  assert.equal((await post("/session", "foreign", {})).status, 404, "email cannot transfer a pinned parent ID");
}));
