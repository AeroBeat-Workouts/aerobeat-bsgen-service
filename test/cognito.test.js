// @ts-check
// Cognito ID-token verification and the admin tier route.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { generateKeyPairSync, createSign } from "node:crypto";
import { createCognitoIdentity, firstIdentity } from "../src/identity/cognito.js";
import { createApi } from "../src/api/handler.js";

const ISS = "https://cognito-idp.us-east-1.amazonaws.com/us-east-1_test";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const fetchKeys = async () => new Response(JSON.stringify({ keys: [jwk] }));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function sign(claims, { key = privateKey, kid = "k1" } = {}) {
  const head = b64({ alg: "RS256", kid });
  const body = b64({ iss: ISS, aud: "client", token_use: "id", sub: "athlete-1", exp: Math.floor(Date.now() / 1000) + 600, email: "a@b.c", email_verified: true, ...claims });
  return `${head}.${body}.${createSign("RSA-SHA256").update(`${head}.${body}`).sign(key).toString("base64url")}`;
}
const identity = createCognitoIdentity({ region: "us-east-1", userPoolId: "us-east-1_test", clientId: "client", fetch: /** @type {any} */ (fetchKeys) });

suite("cognito identity");

test("a valid token maps to its subject; no tier means free", async () => {
  assert.deepEqual(await identity(sign({})), { subject: "athlete-1", tier: "free", verified: true, email: "a@b.c" });
  assert.equal((await identity(sign({ "custom:tier": "paid" })))?.tier, "paid");
  assert.equal((await identity(sign({ "custom:tier": "superuser" })))?.tier, "free", "an unknown tier is never trusted");
});

test("tampered, foreign, expired, wrong-audience and access tokens are rejected", async () => {
  const good = sign({});
  const [h, , s] = good.split(".");
  assert.equal(await identity(`${h}.${b64({ iss: ISS, aud: "client", token_use: "id", sub: "x", exp: 9e9, "custom:tier": "admin" })}.${s}`), null, "edited claims");
  assert.equal(await identity(sign({}, { key: other })), null, "signed by another key");
  assert.equal(await identity(sign({ exp: Math.floor(Date.now() / 1000) - 5 })), null, "expired");
  assert.equal(await identity(sign({ aud: "someone-else" })), null, "other app");
  assert.equal(await identity(sign({ iss: "https://evil.example" })), null, "other issuer");
  assert.equal(await identity(sign({ token_use: "access" })), null, "access token");
  assert.equal(await identity("not.a.token"), null);
  assert.equal(await identity(undefined), null);
});

test("firstIdentity falls back to the admin token resolver", async () => {
  const both = firstIdentity(identity, async (t) => (t === "admin-secret" ? { subject: "admin", tier: "admin", verified: true } : null));
  assert.equal((await both("admin-secret"))?.tier, "admin");
  assert.equal((await both(sign({})))?.subject, "athlete-1");
});

suite("admin tier route");

test("an admin sets a tier with a reason; others cannot", async () => {
  /** @type {Array<[string, string]>} */ const set = [];
  const api = createApi({
    pipeline: /** @type {any} */ ({}),
    resolveIdentity: async (t) => (t === "admin" ? { subject: "root", tier: "admin", verified: true } : t === "free" ? { subject: "u", tier: "free", verified: true } : null),
    tiers: { async setTier(s, t) { set.push([s, t]); } },
  });
  const call = (tok, body) => api.handle({ method: "POST", path: "/v1/admin/athletes/athlete-1/tier", headers: { authorization: `Bearer ${tok}` }, body });
  assert.equal((await call("admin", { tier: "paid", reason: "support ticket" })).status, 200);
  assert.deepEqual(set, [["athlete-1", "paid"]]);
  assert.equal((await call("free", { tier: "paid", reason: "x" })).status, 403);
  assert.equal((await call("admin", { tier: "god", reason: "x" })).status, 400);
  assert.equal((await call("admin", { tier: "paid" })).status, 400, "reason required");
});
