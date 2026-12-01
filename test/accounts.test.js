// @ts-check
// Accounts: AeroBeat-owned athletes, tiers, and billing through vendor-neutral seams.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createAccounts } from "../src/domain/accounts.js";
import { createApi } from "../src/api/handler.js";

/** Fake sign-in: token "id:<x>" is identity "test:<x>". */
const identity = async (/** @type {string | undefined} */ t) => (t?.startsWith("id:") ? { identity: `test:${t.slice(3)}`, email: `${t.slice(3)}@x.y`, emailVerified: true } : null);

async function harness() {
  const athletes = createLocalAthleteStore({ root: await mkdtemp(join(tmpdir(), "athletes-")) });
  /** @type {any} */ let next = null;
  const billing = {
    async checkout(/** @type {any} */ a) { return { url: `https://pay/${a.athleteId}`, billingRef: a.billingRef ?? `cus_${a.athleteId}` }; },
    async portal(/** @type {any} */ a) { return { url: `https://portal/${a.billingRef}` }; },
    interpret() { return next; },
  };
  const accounts = createAccounts({ identity, athletes, billing, adminToken: "root-token" });
  const api = createApi({ pipeline: /** @type {any} */ ({}), ...accounts });
  const hook = async (/** @type {any} */ r) => { next = r; return api.handle({ method: "POST", path: "/v1/billing/webhook", headers: { "stripe-signature": "x" }, body: new Uint8Array() }); };
  return { athletes, accounts, api, hook };
}

suite("accounts");

test("first sign-in creates a free athlete; the same identity maps to the same athlete", async () => {
  const { accounts } = await harness();
  const a = await accounts.resolveIdentity("id:amy");
  assert.equal(a?.tier, "free");
  assert.equal((await accounts.resolveIdentity("id:amy"))?.subject, a?.subject);
  assert.notEqual((await accounts.resolveIdentity("id:bob"))?.subject, a?.subject);
  assert.equal(await accounts.resolveIdentity("garbage"), null);
});

test("a tier change applies on the very next request (no token refresh)", async () => {
  const { accounts, athletes } = await harness();
  const a = await accounts.resolveIdentity("id:amy");
  await athletes.setTier(/** @type {any} */ (a).subject, "paid");
  assert.equal((await accounts.resolveIdentity("id:amy"))?.tier, "paid");
});

test("admins can set a tier by athlete id or email", async () => {
  const { api, accounts } = await harness();
  const a = await accounts.resolveIdentity("id:amy");
  const set = (/** @type {string} */ who, /** @type {string} */ tier) => api.handle({ method: "POST", path: `/v1/admin/athletes/${encodeURIComponent(who)}/tier`, headers: { authorization: "Bearer root-token" }, body: { tier, reason: "test" } });
  assert.equal((await set("amy@x.y", "paid")).status, 200);
  assert.equal((await accounts.resolveIdentity("id:amy"))?.tier, "paid");
  assert.equal((await set(/** @type {any} */ (a).subject, "free")).status, 200);
  assert.equal((await set("nobody@x.y", "paid")).status, 404);
});

test("checkout stores the billing reference; payment events set paid/free; admins are never demoted", async () => {
  const { api, accounts, athletes, hook } = await harness();
  const amy = /** @type {any} */ (await accounts.resolveIdentity("id:amy"));
  const res = await api.handle({ method: "POST", path: "/v1/billing/checkout", headers: { authorization: "Bearer id:amy" } });
  assert.equal(/** @type {any} */ (res.body).url, `https://pay/${amy.subject}`);
  assert.equal((await athletes.get(amy.subject))?.billingRef, `cus_${amy.subject}`);
  await hook({ athleteId: amy.subject, entitled: true, event: "x" });
  assert.equal((await athletes.get(amy.subject))?.tier, "paid");
  await hook({ athleteId: amy.subject, entitled: false, event: "x" });
  assert.equal((await athletes.get(amy.subject))?.tier, "free");
  await athletes.setTier(amy.subject, "admin");
  await hook({ athleteId: amy.subject, entitled: false, event: "x" });
  assert.equal((await athletes.get(amy.subject))?.tier, "admin");
  assert.equal((await hook({ athleteId: "deleted-athlete", entitled: false, event: "x" })).status, 200, "unknown athletes are acknowledged");
});

test("GET /v1/me returns the signed-in athlete", async () => {
  const { api } = await harness();
  const r = await api.handle({ method: "GET", path: "/v1/me", headers: { authorization: "Bearer id:amy" } });
  assert.equal(r.status, 200);
  assert.equal(/** @type {any} */ (r.body).tier, "free");
  assert.equal(/** @type {any} */ (r.body).email, "amy@x.y");
  assert.equal((await api.handle({ method: "GET", path: "/v1/me" })).status, 401);
});

test("roles: admin tier implies admin role; dev role gives devMode; admin route sets roles", async () => {
  const { api } = await harness();
  const me = async (t) => /** @type {any} */ ((await api.handle({ method: "GET", path: "/v1/me", headers: { authorization: `Bearer ${t}` } })).body);
  assert.deepEqual([(await me("id:amy")).devMode, (await me("id:amy")).roles], [false, []]);
  const set = (roles, reason = "test") => api.handle({ method: "POST", path: "/v1/admin/athletes/amy%40x.y/roles", headers: { authorization: "Bearer root-token" }, body: { roles, reason } });
  assert.equal((await set(["root"])).status, 400);
  assert.equal((await set(["dev"])).status, 200);
  assert.deepEqual([(await me("id:amy")).devMode, (await me("id:amy")).roles], [true, ["dev"]]);
  assert.equal((await api.handle({ method: "POST", path: "/v1/admin/athletes/amy%40x.y/roles", headers: { authorization: "Bearer id:amy" }, body: { roles: ["admin"], reason: "x" } })).status, 403, "dev is not admin");
});
