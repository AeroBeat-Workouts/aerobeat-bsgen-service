import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createAccounts } from "../src/domain/accounts.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { ServiceError } from "../src/domain/errors.js";

const base = "/v1/parental-consent/enrollments";
const parent = { subject: "parent-a", tier: "free", email: "parent@example.test", verified: true, verifiedEmail: "parent@example.test" };
const parentContext = { athleteId: parent.subject, email: parent.email, emailVerified: true };
const startBody = { parentEmail: parent.email, ageYears: 10, country: "US", residenceConfirmed: true, noticeVersion: "v1" };
const request = (api, method, path, token, body) => api.handle({ method, path, ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}), body });
function apiHarness(overrides = {}) {
  const calls = [];
  const childConsent = {
    async start(body) { calls.push(["start", body]); return { enrollmentId: "e", status: "pending" }; },
    async peek(id) { calls.push(["peek", id]); return { enrollmentId: id, status: "pending", maskedParentEmail: "p***@example.test" }; },
    async poll(p, id) { calls.push(["poll", p, id]); return { enrollmentId: id, status: "pending", publicConfiguration: { sdkBaseUrl: "https://kai-api.test.k-id.com/fapi/v1" } }; },
    async claim(p, id, token) { calls.push(["claim", p, id, token]); return { status: "pending" }; },
    async onSession(p, id) { calls.push(["onSession", p, id]); return { status: "pending" }; },
    async bootstrap(p, id, who) { calls.push(["bootstrap", p, id, who]); throw new ServiceError("authorization_pending", "Consent is pending"); },
    async revoke(p, id) { calls.push(["revoke", p, id]); return { status: "revoked" }; },
  };
  const api = createApi({ pipeline: {}, resolveIdentity: async t => t === "parent" ? parent : null, childConsent, verifyChildIdentity: async t => t === "signed-child" ? { identity: "test:child" } : null, ...overrides });
  return { api, calls, childConsent };
}

suite("child consent API/auth wiring");
test("guest enrollment starts limited pending data without resolving identity or accepting body authority", async () => {
  const { api, calls } = apiHarness({ resolveIdentity: async () => { throw new Error("must not bootstrap an athlete"); } });
  const r = await request(api, "POST", base, "unused-token", { ...startBody, parentApproved: true, parent: parentContext, athleteId: "forged", identity: "forged" });
  assert.equal(r.status, 201);
  assert.equal(r.headers["cache-control"], "private, no-store");
  assert.deepEqual(r.body, { enrollmentId: "e", status: "pending" });
  assert.deepEqual(calls, [["start", { ...startBody, childAgreement: undefined, applicableCanadianProvince: undefined }]]);
});
test("guest peek is limited; authenticated parent polls with server context and public SDK configuration", async () => {
  const { api, calls } = apiHarness();
  const guest = await request(api, "GET", `${base}/e`);
  assert.equal(guest.status, 200);
  assert.equal(guest.body.verificationUrl, undefined);
  assert.equal(guest.headers["cache-control"], "private, no-store");
  const signed = await request(api, "GET", `${base}/e`, "parent");
  assert.equal(signed.status, 200);
  assert.equal(signed.body.verificationUrl, undefined);
  assert.equal(signed.body.publicConfiguration.sdkBaseUrl, "https://kai-api.test.k-id.com/fapi/v1");
  assert.deepEqual(calls, [["peek", "e"], ["poll", parentContext, "e"]]);
  assert.equal((await request(api, "GET", `${base}/e`, "invalid")).status, 401);
});
test("guest reminder delegates only opaque ID without identity bootstrap and preserves domain limits", async () => {
  const { api, calls, childConsent } = apiHarness({ resolveIdentity: async () => { throw new Error("must not bootstrap an athlete"); } });
  childConsent.remind = async id => { calls.push(["remind", id]); return { reminderSent: true }; };
  for (const token of [undefined, "unused-token"]) {
    const r = await request(api, "POST", `${base}/e/remind`, token, { parentApproved: true, parentEmail: "replacement@example.test" });
    assert.equal(r.status, 200);
    assert.equal(r.headers["cache-control"], "private, no-store");
    assert.deepEqual(r.body, { reminderSent: true });
  }
  assert.deepEqual(calls, [["remind", "e"], ["remind", "e"]]);
  childConsent.remind = async () => { throw new ServiceError("rate_limited", "A reminder has already been requested."); };
  const limited = await request(api, "POST", `${base}/e/remind`);
  assert.equal(limited.status, 429);
  assert.equal(limited.body.code, "rate_limited");
  assert.equal(limited.headers["cache-control"], "private, no-store");
});
test("bootstrap uses only raw verified child token; pending and parentApproved never authorize", async () => {
  const { api, calls } = apiHarness();
  for (const body of [{ parentApproved: true, identity: "forged" }, { childToken: "bad", parentApproved: true }]) {
    assert.equal((await request(api, "POST", `${base}/e/bootstrap`, "parent", body)).status, 401);
  }
  const result = await request(api, "POST", `${base}/e/bootstrap`, "parent", { childToken: "signed-child", parentApproved: true, parent: { athleteId: "other" }, identity: "forged" });
  assert.equal(result.status, 400);
  assert.equal(result.body.code, "authorization_pending");
  assert.deepEqual(calls, [["bootstrap", parentContext, "e", { identity: "test:child" }]]);
  assert.equal((await request(api, "POST", `${base}/e/bootstrap`, undefined, { childToken: "signed-child" })).status, 401);
});
test("successful bootstrap and revoke return domain objects unchanged; parent isolation delegates to domain", async () => {
  const { api, calls, childConsent } = apiHarness();
  const result = { childAthleteId: "child", scopes: ["private-account"] };
  childConsent.bootstrap = async (p, id, who) => { assert.deepEqual(p, parentContext); assert.equal(id, "e"); assert.deepEqual(who, { identity: "test:child" }); return result; };
  assert.deepEqual((await request(api, "POST", `${base}/e/bootstrap`, "parent", { childToken: "signed-child" })).body, result);
  assert.deepEqual((await request(api, "POST", `${base}/e/revoke`, "parent", { parent: "forged" })).body, { status: "revoked" });
  assert.deepEqual(calls, [["revoke", parentContext, "e"]]);
  for (const operation of ["poll", "bootstrap", "revoke"]) childConsent[operation] = async p => { assert.deepEqual(p, parentContext); throw new ServiceError("provider_not_found", "Other parent's enrollment"); };
  for (const [method, path, body] of [["GET", `${base}/b`], ["POST", `${base}/b/bootstrap`, { childToken: "signed-child" }], ["POST", `${base}/b/revoke`]]) {
    assert.equal((await request(api, method, path, "parent", body)).status, 404);
  }
});
test("parent operations reject admin token, children, unverified/missing email and known non-adult profiles", async () => {
  for (const me of [{ ...parent, subject: "admin-token" }, { ...parent, managedChild: true }, { ...parent, verified: false, verifiedEmail: undefined }, { ...parent, verifiedEmail: "" }, { ...parent, verifiedEmail: undefined }]) {
    const { api, calls } = apiHarness({ resolveIdentity: async () => me });
    for (const [method, suffix] of [["GET", ""], ["POST", "/bootstrap"], ["POST", "/revoke"]]) assert.equal((await request(api, method, `${base}/e${suffix}`, "x", { childToken: "signed-child" })).status, 401);
    assert.equal(calls.length, 0);
  }
  for (const ageBand of ["teen", "under13"]) {
    const { api, calls } = apiHarness({ friends: { get: async () => ({ ageBand }) } });
    assert.equal((await request(api, "GET", `${base}/e`, "parent")).status, 403);
    assert.equal(calls.length, 0);
  }
  // Unknown age is allowed to reach Kai's actual adult verification; no play/purchase gate.
  const { api } = apiHarness({ friends: { get: async () => null } });
  assert.equal((await request(api, "GET", `${base}/e`, "parent")).status, 200);
});
test("unconfigured consent or identity verifier never secretly succeeds", async () => {
  const { api } = apiHarness({ childConsent: undefined });
  for (const [method, suffix] of [["POST", ""], ["GET", "/e"], ["POST", "/e/bootstrap"], ["POST", "/e/revoke"], ["POST", "/e/remind"]]) assert.equal((await request(api, method, base + suffix, "parent", startBody)).status, 502);
  const missingVerifier = apiHarness({ verifyChildIdentity: undefined });
  assert.equal((await request(missingVerifier.api, "POST", `${base}/e/bootstrap`, "parent", { childToken: "signed-child" })).status, 502);
  assert.equal(missingVerifier.calls.length, 0);
});

test("VPC parent email is current external provider attestation, never stored contact or abs1 identity", async () => {
  const root = await mkdtemp(join(tmpdir(), "parent-email-binding-"));
  try {
    const athletes = createLocalAthleteStore({ root });
    const oldEmail = "unverified-old@example.test", currentEmail = "verified-current@example.test";
    let who = { identity: "test:changing-parent", email: oldEmail, emailVerified: false, verifiedEmail: "forged@example.test" };
    let athleteId;
    const accounts = createAccounts({ athletes, identity: async () => who, sessionTokens: { verify: t => t === "abs1.parent" ? athleteId : null } });
    const initial = await accounts.resolveIdentity("external");
    athleteId = initial.subject;
    assert.equal(initial.email, oldEmail);
    assert.equal(initial.verified, false);
    assert.equal(initial.verifiedEmail, undefined);
    const calls = [];
    const api = createApi({ pipeline: {}, ...accounts, verifyChildIdentity: async () => ({ identity: "test:new-child" }), childConsent: {
      poll: async (p, id) => { calls.push(["poll", p, id]); return { status: "pending" }; },
      bootstrap: async (p, id, child) => { calls.push(["bootstrap", p, id, child]); return { childAthleteId: "child" }; },
      revoke: async (p, id) => { calls.push(["revoke", p, id]); return { status: "revoked" }; },
    } });
    const parentOperations = [["GET", ""], ["POST", "/bootstrap"], ["POST", "/revoke"]];
    for (const token of ["external", "abs1.parent"]) {
      const me = await request(api, "GET", "/v1/me", token);
      assert.equal(me.status, 200, "ordinary account authentication remains available");
      assert.equal(me.body.email, oldEmail);
      assert.equal(me.body.verifiedEmail, undefined, "attestation is server-only");
      for (const [method, suffix] of parentOperations) assert.equal((await request(api, method, `${base}/e${suffix}`, token, { childToken: "signed-child", verifiedEmail: currentEmail })).status, 401);
    }
    const device = await accounts.resolveIdentity("abs1.parent");
    assert.equal(device.verified, true, "preserve legacy ordinary endpoint verification behavior");
    assert.equal(device.email, oldEmail);
    assert.equal(device.verifiedEmail, undefined);
    assert.equal(calls.length, 0);

    who = { ...who, email: currentEmail, emailVerified: true };
    const verified = await accounts.resolveIdentity("external");
    assert.equal(verified.subject, athleteId);
    assert.equal(verified.email, oldEmail, "ordinary stored-contact behavior is unchanged");
    assert.equal(verified.verified, true);
    assert.equal(verified.verifiedEmail, currentEmail);
    assert.equal((await athletes.get(athleteId)).email, oldEmail, "no account email migration");
    for (const [method, suffix] of parentOperations) assert.equal((await request(api, method, `${base}/e${suffix}`, "external", { childToken: "signed-child", email: oldEmail })).status, 200);
    const expectedParent = { athleteId, email: currentEmail, emailVerified: true };
    assert.deepEqual(calls, [["poll", expectedParent, "e"], ["bootstrap", expectedParent, "e", { identity: "test:new-child" }], ["revoke", expectedParent, "e"]]);
    assert.equal((await request(api, "GET", `${base}/e`, "abs1.parent")).status, 401, "device identity never acquires current email attestation");
    assert.equal((await request(api, "GET", "/v1/me", "external")).body.verifiedEmail, undefined);

    for (const email of [undefined, "", "   ", 123]) {
      who = { ...who, email, emailVerified: true };
      assert.equal((await accounts.resolveIdentity("external")).verifiedEmail, undefined);
      assert.equal((await request(api, "GET", `${base}/e`, "external")).status, 401);
    }
    who = { ...who, email: currentEmail, emailVerified: "true" };
    assert.equal((await accounts.resolveIdentity("external")).verifiedEmail, undefined, "only boolean true attests email");
  } finally { await rm(root, { recursive: true, force: true }); }
});

async function withAccounts(fn) {
  const root = await mkdtemp(join(tmpdir(), "child-api-"));
  try {
    const athletes = createLocalAthleteStore({ root });
    const adult = await athletes.findOrCreateByIdentity("test:parent", parent.email);
    const child = await athletes.createChildByIdentity("test:child", { enrollmentId: "e", parentAthleteId: adult.athleteId });
    const identity = async token => token === "external-child" ? { identity: "test:child", emailVerified: true, managedChild: false } : token === "external-parent" ? { identity: "test:parent", email: parent.email, emailVerified: true, managedChild: true } : null;
    const sessionTokens = { verify: token => token === "abs1.child" ? child.athleteId : token === "abs1.parent" ? adult.athleteId : null };
    const make = authorizeChild => createAccounts({ athletes, identity, sessionTokens, authorizeChild });
    await fn({ athletes, adult, child, make });
  } finally { await rm(root, { recursive: true, force: true }); }
}
test("external and abs1 child authentication fail closed without current authorization; principal flag is server-only", async () => withAccounts(async ({ child, make }) => {
  for (const callback of [undefined, async () => false]) for (const token of ["external-child", "abs1.child"]) assert.equal(await make(callback).resolveIdentity(token), null);
  const seen = [];
  const accounts = make(async athlete => { seen.push(athlete); return true; });
  for (const token of ["external-child", "abs1.child"]) assert.equal((await accounts.resolveIdentity(token)).managedChild, true);
  assert.deepEqual(seen.map(a => a.athleteId), [child.athleteId, child.athleteId]);
  for (const token of ["external-parent", "abs1.parent"]) assert.equal((await accounts.resolveIdentity(token)).managedChild, undefined, "identity-provider flags grant no authority");
}));
test("both token paths recheck revoked/missing parent and preserve deleting guards", async () => withAccounts(async ({ athletes, adult, child, make }) => {
  let active = true;
  const accounts = make(async a => active && !!(await athletes.get(a.prefs.managingParentId)));
  for (const token of ["external-child", "abs1.child"]) assert.ok(await accounts.resolveIdentity(token));
  active = false;
  for (const token of ["external-child", "abs1.child"]) assert.equal(await accounts.resolveIdentity(token), null);
  active = true;
  await athletes.remove(adult.athleteId);
  for (const token of ["external-child", "abs1.child"]) assert.equal(await accounts.resolveIdentity(token), null);
  await athletes.prepareRemoval(child.athleteId);
  for (const token of ["external-child", "abs1.child"]) assert.equal(await make(async () => true).resolveIdentity(token), null);
}));
test("managed children cannot reach forbidden surfaces through external or abs1 principals, even if mis-tiered admin", async () => withAccounts(async ({ athletes, child, make }) => {
  await athletes.setTier(child.athleteId, "admin");
  const api = createApi({ pipeline: {}, ...make(async () => true) });
  const paths = ["friends", "friends/me", "friends/invites", "friends/referrals", "friends/ghosts/find", "ghosts", "rooms", "recordings", "captures", "captures/id/complete", "uploads", "music", "music/shared/a/b", "maps/upload/hash/audio", "maps/upload/hash/package", "billing/checkout", "billing/portal", "referrals", "sms", "notify/me", "notify/sms/start", "notify/unsubscribe", "notifications", "admin/playlists", "me/age", "me/rights", "community", "stats/popular", "inbox"];
  for (const token of ["external-child", "abs1.child"]) for (const path of paths) for (const method of ["GET", "POST", "PUT", "DELETE"]) {
    assert.equal((await request(api, method, `/v1/${path}`, token, {})).status, 403, `${token} ${method} ${path}`);
  }
}));
test("private play/progress, GET me and own data rights survive; capture and prefs side doors stay closed", async () => withAccounts(async ({ make, child, athletes }) => {
  const events = [], prefs = [], rights = [], socialEvents = [];
  const api = createApi({ pipeline: {}, ...make(async () => true),
    activity: { add: async e => events.push(e) },
    achievements: { onActivity: async () => ({ counted: true }), view: async a => ({ athleteId: a }) },
    friendActivity: { onActivity: async e => { socialEvents.push(e); } },
    friends: { get: async () => { throw new Error("must not create/read child social profile"); } },
    tiers: { setPrefs: async (a, p) => { prefs.push(p); await athletes.setPrefs(a, p); } },
    accountData: { export: async a => { rights.push(a); return { data: true }; }, remove: async a => { rights.push(a); return { deleted: true }; } },
  });
  for (const token of ["external-child", "abs1.child"]) {
    const me = await request(api, "GET", "/v1/me", token);
    assert.equal(me.status, 200); assert.equal(me.body.capture, false); assert.equal(me.body.managedChild, true); assert.equal(me.body.ageRequired, false); assert.equal(me.body.friends, null);
    assert.equal((await request(api, "GET", "/v1/me/achievements", token)).status, 200);
    assert.equal((await request(api, "POST", "/v1/activity", token, { kind: "song_play", song: "beatsaver:abc", region: "US" })).status, 201);
    for (const alias of ["activity", "plays"]) assert.equal((await request(api, "POST", `/v1/${alias}`, token, { kind: "capture", captureId: "forged" })).status, 403);
    assert.equal((await request(api, "PUT", "/v1/me/prefs", token, { captureOptOut: false, managedChild: false })).status, 403);
    assert.equal((await request(api, "PUT", "/v1/me/prefs", token, { bodyMetrics: {} })).status, 403);
    assert.equal((await request(api, "PUT", "/v1/me/prefs", token, { captureOptOut: true, childEnrollmentId: "forged", managingParentId: "forged" })).status, 200);
    assert.equal((await request(api, "GET", "/v1/me/data", token)).status, 200);
    assert.equal((await request(api, "DELETE", "/v1/me", token)).status, 200);
  }
  assert.equal(events.length, 2); assert.ok(events.every(e => e.athleteId === child.athleteId && !e.region));
  assert.equal(socialEvents.length, 0);
  assert.deepEqual(prefs, [{ captureOptOut: true }, { captureOptOut: true }]);
  assert.deepEqual(rights, Array(4).fill(child.athleteId));
}));
