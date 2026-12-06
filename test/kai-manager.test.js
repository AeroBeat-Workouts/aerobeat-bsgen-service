import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { createKaiManager, KAI_FEATURES } from "../src/domain/kai-manager.js";
import { ServiceError } from "../src/domain/errors.js";

suite("Kai application manager");
const SID = "11111111-1111-4111-8111-111111111111";
const CID = "22222222-2222-4222-8222-222222222222";
const KUID = "33333333-3333-4333-8333-333333333333";
const context = { parentAthleteId: "verified-parent" };
const base = { jurisdiction: "us", ageYears: 10, ...context };
const bound = { ...base, sessionId: SID, challengeId: CID, kuid: KUID };
function fixture(overrides = {}) {
  const calls = [];
  const replies = {
    claim: { type: "session", status: "PASS", sessionId: SID },
    getChallengeStatus: { type: "CHALLENGE_PARENTAL_CONSENT", status: "PASS", sessionId: SID },
    getSession: {
      sessionId: SID, kuid: KUID, jurisdiction: "us", status: "ACTIVE", hasApproverEmail: true,
      dateOfBirth: "2016-12-06", ageCategory: "CHILD", ageStatus: "VERIFIED",
      permissions: KAI_FEATURES.map((name, i) => ({ name, enabled: i % 2 === 0, managedBy: "GUARDIAN" })),
    },
    deleteSession: { deleted: true },
    ...overrides,
  };
  const client = { publicConfiguration: { sdkBaseUrl: "https://synthetic.example.test/fapi/v1", secret: "never-copy" } };
  for (const name of ["claim", "getChallengeStatus", "getSession", "deleteSession"]) {
    client[name] = async argument => {
      calls.push([name, argument]);
      if (replies[name] instanceof Error) throw replies[name];
      return replies[name];
    };
  }
  return { manager: createKaiManager({ client, now: () => Date.UTC(2026, 11, 5) }), calls, replies };
}
async function safeError(fn, code) {
  await assert.rejects(fn, error => error instanceof ServiceError && error.code === code &&
    !JSON.stringify(error).includes("sensitive-token") && !error.message.includes("sensitive-token") && !error.cause);
}

test("start is supplier-free and public configuration contains only safe fields", async () => {
  const { manager, calls } = fixture();
  const result = await manager.createConsentRequest({ jurisdiction: "us", age: 10 });
  assert.deepEqual(result.binding, { jurisdiction: "us", ageYears: 10 });
  assert.equal(result.status, "pending");
  assert.deepEqual(Object.keys(manager.publicConfiguration).sort(), ["appIconUrl", "appName", "permissions", "publishableKey", "sdkBaseUrl", "supportEmail"]);
  assert.equal(manager.publicConfiguration.publishableKey, "kgp_test_cu6y6vglppaaafejiq4esxaf6cmzzjd2idaqgaci74gb4n2feg3ocbuidyaw77a");
  assert.deepEqual(manager.publicConfiguration.permissions, KAI_FEATURES);
  assert.equal(manager.publicConfiguration.supportEmail, "aerobeat.workouts@gmail.com");
  assert.deepEqual(calls, []);
});

test("direct single-use claim PASS pins only server IDs, never raw token or email", async () => {
  const { manager, calls } = fixture({ claim: { type: "session", status: "PASS", sessionId: SID, approverEmail: "private@example.test", token: "sensitive-token" } });
  const result = await manager.claim({ ...base, raw: "discard" }, "sensitive-token", context);
  assert.deepEqual(result, { status: "approved", binding: { ...base, sessionId: SID } });
  assert.deepEqual(calls, [["claim", "sensitive-token"]]);
  assert.equal(JSON.stringify(result).includes("sensitive-token"), false);
});

test("pending claim advances on one stored-challenge read and bound session never repolls", async () => {
  const { manager, calls } = fixture({ claim: { type: "challenge", status: "IN_PROGRESS", challengeId: CID } });
  const claimed = await manager.claim(base, "opaque-claim", context);
  assert.deepEqual(claimed, { status: "pending", binding: { ...base, challengeId: CID } });
  const passed = await manager.onSession(claimed.binding, { ...context, sessionId: "callback-foreign", challengeId: "callback-foreign", status: "PASS" });
  assert.deepEqual(passed, { status: "approved", binding: { ...base, challengeId: CID, sessionId: SID } });
  assert.deepEqual(await manager.onSession(passed.binding, context), passed);
  assert.deepEqual(calls, [["claim", "opaque-claim"], ["getChallengeStatus", CID]]);
});

test("unknown callback IDs cannot establish a binding", async () => {
  const { manager, calls } = fixture();
  await safeError(() => manager.onSession(base, { ...context, sessionId: SID, challengeId: CID }), "authorization_pending");
  assert.deepEqual(calls, []);
});

test("refusal and missing challenge preserve cleanup references", async () => {
  for (const response of [null, { status: "FAIL", challengeId: CID, sessionId: SID }]) {
    const { manager } = fixture({ claim: response, getChallengeStatus: response });
    assert.deepEqual(await manager.claim(bound, "opaque", context), { status: "refused", binding: bound });
    const pending = { ...base, challengeId: CID };
    const refused = await manager.onSession(pending, context);
    assert.equal(refused.status, "refused");
    assert.equal(refused.binding.challengeId, CID);
    if (response) assert.equal(refused.binding.sessionId, SID);
  }
});

test("PASS requires a session; pending requires a stored challenge; malformed status fails closed", async () => {
  for (const response of [undefined, {}, { status: "ACTIVE", sessionId: SID }, { status: "PASS" }, { status: "PENDING" }, { status: "PASS", sessionId: 1 }]) {
    const { manager } = fixture({ claim: response });
    await safeError(() => manager.claim(base, "opaque", context), "provider_payload");
  }
});

test("claim and challenge cannot replace known server IDs, including refused responses", async () => {
  for (const status of ["PASS", "FAIL"]) {
    for (const changed of [{ sessionId: "different" }, { challengeId: "different" }]) {
      const { manager } = fixture({ claim: { status, sessionId: SID, challengeId: CID, ...changed } });
      await safeError(() => manager.claim(bound, "opaque", context), "provider_payload");
    }
  }
  const { manager } = fixture({ getChallengeStatus: { status: "PASS", sessionId: SID, challengeId: "different" } });
  await safeError(() => manager.onSession({ ...base, challengeId: CID }, context), "provider_payload");
});

test("fresh verification reads only current session and exposes four actual feature booleans", async () => {
  const { manager, calls, replies } = fixture();
  replies.getSession.permissions.push({ name: "private-account", enabled: true });
  replies.getSession.secret = "never-copy";
  const result = await manager.verifyCurrentGrant(bound, context);
  assert.deepEqual(result, {
    status: "approved", sessionId: SID, kuid: KUID, jurisdiction: "us", parentIdentityMatched: true,
    scopes: ["private-account"], ageYears: 9, ageCategory: "CHILD", ageStatus: "VERIFIED",
    permissions: { multiplayer: true, "leaderboard-and-rankings": false, "in-game-purchases": true, "custom-username": false },
  });
  assert.deepEqual(calls, [["getSession", SID]]);
  assert.equal(JSON.stringify(result).includes("2016-12-06"), false);
  assert.deepEqual(bound, { ...base, sessionId: SID, challengeId: CID, kuid: KUID });
});

test("absent vendor features remain false; private-account is local and independent", async () => {
  const { manager, replies } = fixture();
  replies.getSession.permissions = [{ name: "private-account", enabled: true }];
  const result = await manager.verifyCurrentGrant(bound, context);
  assert.deepEqual(result.permissions, Object.fromEntries(KAI_FEATURES.map(name => [name, false])));
  assert.deepEqual(result.scopes, ["private-account"]);
  assert.equal(result.status, "approved");
});

test("missing session is revoked; pending without session does not poll", async () => {
  const { manager, calls } = fixture({ getSession: null });
  assert.deepEqual(await manager.verifyCurrentGrant(bound, context), { status: "revoked", reason: "session-not-found" });
  assert.deepEqual(await manager.verifyCurrentGrant(base, context), { status: "pending" });
  assert.deepEqual(calls, [["getSession", SID]]);
});

test("current session mismatch or malformed status/permissions fails closed", async () => {
  for (const change of [{ sessionId: "foreign" }, { kuid: "foreign" }, { kuid: undefined }, { jurisdiction: "ca" },
    { status: "REVOKED" }, { status: undefined }, { permissions: null }, { permissions: [{ name: "multiplayer", enabled: "true" }] },
    { permissions: [{ name: "multiplayer", enabled: true }, { name: "multiplayer", enabled: false }] }, { ageCategory: {} }]) {
    const { manager, replies } = fixture();
    Object.assign(replies.getSession, change);
    await safeError(() => manager.verifyCurrentGrant(bound, context), "provider_payload");
  }
});

test("no parental signal refuses regardless of age, email or enabled features", async () => {
  for (const signal of [false, undefined]) {
    const { manager, replies } = fixture();
    replies.getSession.hasApproverEmail = signal;
    replies.getSession.approverEmail = "same-parent@example.test";
    assert.deepEqual(await manager.verifyCurrentGrant(bound, context), { status: "refused", reason: "parental-consent-not-established" });
  }
});

test("missing or foreign authenticated parent is rejected before any supplier call", async () => {
  const { manager, calls } = fixture();
  for (const ctx of [undefined, {}, { parentAthleteId: "" }, { parentAthleteId: "foreign-parent" }]) {
    await safeError(() => manager.claim(bound, "opaque", ctx), "unauthenticated");
    await safeError(() => manager.onSession(bound, ctx), "unauthenticated");
    await safeError(() => manager.verifyCurrentGrant(bound, ctx), "unauthenticated");
  }
  assert.deepEqual(calls, []);
});

test("DOB is calendar-validated, current and birthday-sensitive; declared or invented age is ignored", async () => {
  for (const [dob, expected] of [["2016-12-05", 10], ["2016-12-06", 9], ["2016-02-29", 10],
    ["2016-12-05T00:00:00.000Z", 10], [undefined, undefined], ["2016-02-30", undefined],
    ["2015-02-29", undefined], ["2027-01-01", undefined], ["2016-12-05Tgarbage", undefined],
    ["2016-12-05T24:00:00Z", undefined], ["", undefined]]) {
    const { manager, replies } = fixture();
    replies.getSession.dateOfBirth = dob;
    replies.getSession.age = 42;
    const result = await manager.verifyCurrentGrant(bound, context);
    assert.equal(result.ageYears, expected, String(dob));
    assert.equal(Object.hasOwn(result, "ageYears"), expected !== undefined);
  }
});

test("actual optional verified age metadata is used without inventing absent exact age or categories", async () => {
  for (const verifiedAge of [10, 0, undefined, -1, 10.5, "10"]) {
    const { manager, replies } = fixture();
    delete replies.getSession.dateOfBirth;
    delete replies.getSession.ageCategory;
    delete replies.getSession.ageStatus;
    replies.getSession.ageVerification = { verifiedAge };
    const result = await manager.verifyCurrentGrant(bound, context);
    const valid = Number.isInteger(verifiedAge) && verifiedAge >= 0;
    assert.equal(Object.hasOwn(result, "ageYears"), valid);
    if (valid) assert.equal(result.ageYears, verifiedAge);
    assert.equal(Object.hasOwn(result, "ageCategory"), false);
    assert.equal(Object.hasOwn(result, "ageStatus"), false);
  }
});

test("erasure success requires literal supplier confirmation and remains session-scoped", async () => {
  for (const reply of [null, undefined, false, true, {}, { deleted: false }, { deleted: "true" }, { deleted: true }]) {
    const { manager, calls } = fixture({ deleteSession: reply });
    const result = await manager.deleteConsentData(bound);
    assert.deepEqual(result, reply?.deleted === true ? { deleted: true, scope: "session-and-embedded-consent" } :
      { deleted: false, reason: "session-erasure-unconfirmed" });
    assert.deepEqual(calls, [["deleteSession", SID]]);
  }
  const { manager, calls } = fixture();
  assert.deepEqual(await manager.deleteConsentData({ challengeId: CID }), { deleted: false, reason: "session-id-unavailable" });
  assert.deepEqual(calls, []);
});

test("supplier errors map to safe ServiceErrors without token leakage or retries", async () => {
  for (const [code, providerCode, expected] of [["KAI_HTTP_ERROR", "CLAIM_TOKEN_INVALID", "invalid_request"],
    ["KAI_HTTP_ERROR", "CLAIM_TOKEN_CLAIMED", "invalid_request"], ["KAI_PROTOCOL_ERROR", undefined, "provider_payload"],
    ["KAI_TRANSPORT_ERROR", undefined, "provider_unavailable"], ["KAI_HTTP_ERROR", "UNAUTHORIZED", "provider_unavailable"],
    [undefined, undefined, "provider_unavailable"]]) {
    const error = Object.assign(new Error("sensitive-token"), { code, providerCode });
    const { manager, calls } = fixture({ claim: error });
    await safeError(() => manager.claim(base, "sensitive-token", context), expected);
    assert.equal(calls.length, 1);
  }
  for (const operation of ["getChallengeStatus", "getSession", "deleteSession"]) {
    const error = Object.assign(new Error("sensitive-token"), { code: "KAI_TRANSPORT_ERROR" });
    const { manager, calls } = fixture({ [operation]: error });
    const run = operation === "getChallengeStatus" ? () => manager.onSession({ ...base, challengeId: CID }, context) :
      operation === "getSession" ? () => manager.verifyCurrentGrant(bound, context) : () => manager.deleteConsentData(bound);
    await safeError(run, "provider_unavailable");
    assert.equal(calls.length, 1);
  }
  const { manager, calls } = fixture();
  await safeError(() => manager.claim(base, "", context), "invalid_request");
  assert.deepEqual(calls, []);
});
