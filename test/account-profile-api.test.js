// Source/local HTTP checks. Synthetic identity provider and privacy delegate test
// routing; account-data.test.js exercises actual populated cleanup stores separately.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAccounts } from "../src/domain/accounts.js";
import { createSessionTokens } from "../src/domain/device-auth.js";
import { ServiceError } from "../src/domain/errors.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createApi } from "../src/api/handler.js";

const webcam = { version: 1, units: "projected_world", shoulderWidthWorldUnits: 0.4, shoulderToWristWorldUnits: { left: 0.7, right: null }, padding: { left: 0.1, right: 0.1, top: 0.2, bottom: 0 } };
const xr = { version: 1, units: "metres", armSpanM: 1.8, shoulderHeightM: 1.4, eyeToShoulderM: 0.2, spanMeasurement: "both" };
const root = await mkdtemp(join(tmpdir(), "account-profile-api-"));
const athletes = createLocalAthleteStore({ root });
const disabled = new Set(), bands = new Map();
const tokens = new Map([["fixture-a-one", "a"], ["fixture-a-two", "a"], ["fixture-b", "b"], ["fixture-c", "c"]]);
const sessionTokens = createSessionTokens("synthetic-local-only-not-a-real-secret");
const accounts = createAccounts({ athletes, sessionTokens, adminToken: "fixture-admin", identity: async token => {
  const actor = tokens.get(token);
  return actor && !disabled.has(actor) ? { identity: `cognito:fixture-${actor}`, email: `${actor}@example.invalid`, emailVerified: true } : null;
} });
const calls = [];
let terminated = false, failRemove = false, pendingRemove = false;
const api = createApi({ pipeline: {}, ...accounts,
  friends: { get: async id => bands.has(id) ? (bands.get(id) === null ? null : { ageBand: bands.get(id) }) : { ageBand: "adult" }, view: p => p },
  dmca: { accountStatus: async () => ({ terminated }) },
  accountData: {
    export: async id => { calls.push(["export", id]); return { schemaVersion: 1, account: await athletes.get(id) }; },
    remove: async id => {
      calls.push(["remove", id]);
      if (failRemove) throw new Error("synthetic recoverable store failure");
      if (pendingRemove) {
        await athletes.prepareRemoval(id);
        throw new ServiceError("internal", "synthetic final identity failure", { deletionPending: true });
      }
      const a = await athletes.get(id);
      for (const identity of a.identities) disabled.add(identity.split("fixture-")[1]);
      await athletes.remove(id);
      return { deleted: true };
    },
  },
});
const server = createServer(async (req, res) => {
  try {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const url = new URL(req.url, "http://localhost");
    const input = Buffer.concat(chunks).toString("utf8");
    const r = await api.handle({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, ...(input ? { body: JSON.parse(input) } : {}) });
    res.writeHead(r.status, { "content-type": "application/json", ...r.headers }); res.end(JSON.stringify(r.body));
  } catch { res.writeHead(500); res.end("{}"); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
async function request(method, path, token, body) {
  const response = await fetch(origin + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, headers: response.headers, body: await response.json() };
}
try {
  for (const [method, path, body] of [["GET", "/v1/me"], ["GET", "/v1/me/data"], ["DELETE", "/v1/me"], ["PUT", "/v1/me/prefs", { bodyMetrics: null }]]) {
    assert.equal((await request(method, path, undefined, body)).status, 401);
  }
  for (const [method, path] of [["GET", "/v1/me/data"], ["DELETE", "/v1/me"]]) assert.equal((await request(method, path, "fixture-admin")).status, 401);
  assert.deepEqual(calls, []);
  const a = (await request("GET", "/v1/me", "fixture-a-one")).body.athleteId;
  const b = (await request("GET", "/v1/me", "fixture-b")).body.athleteId;
  assert.notEqual(a, b);
  const c = (await request("GET", "/v1/me", "fixture-c")).body.athleteId;
  const localToken = sessionTokens.issue(c, "id", Date.now());
  assert.equal((await request("GET", "/v1/me", localToken)).status, 200);
  pendingRemove = true;
  const pending = await request("DELETE", "/v1/me", "fixture-c");
  assert.equal(pending.status, 202);
  assert.deepEqual(pending.body, { deleted: false, deletionPending: true });
  pendingRemove = false;
  const callCount = calls.length;
  for (const token of ["fixture-c", localToken]) {
    for (const [method, path, body] of [["GET", "/v1/me"], ["GET", "/v1/me/data"], ["DELETE", "/v1/me"], ["PUT", "/v1/me/prefs", { bodyMetrics: null }]]) {
      assert.equal((await request(method, path, token, body)).status, 401);
    }
  }
  assert.equal(calls.length, callCount, "marked credentials never reach the data delegate");
  assert.deepEqual(await athletes.pendingRemovals(), [c]);
  assert.equal(await athletes.findByEmail("c@example.invalid"), null);
  assert.equal((await athletes.get(c)).prefs, undefined);
  let result = await request("PUT", "/v1/me/prefs", "fixture-a-one", { bodyMetrics: { schemaVersion: 1, profiles: { webcam } }, inputMode: "webcam" });
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(result.body.prefs.bodyMetrics, { schemaVersion: 1, profiles: { webcam } });
  result = await request("GET", "/v1/me", "fixture-a-two");
  assert.equal(result.status, 200);
  assert.equal(result.body.athleteId, a);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(result.body.prefs.bodyMetrics.profiles.webcam, webcam);
  assert.equal(Object.hasOwn(result.body.prefs, "inputMode"), false);
  result = await request("PUT", "/v1/me/prefs", "fixture-a-two", { bodyMetrics: { schemaVersion: 1, profiles: { xr } } });
  assert.equal(result.status, 200);
  const both = { schemaVersion: 1, profiles: { webcam, xr } };
  assert.deepEqual(result.body.prefs.bodyMetrics, both);
  assert.deepEqual((await athletes.get(a)).prefs.bodyMetrics, both);
  assert.equal((await request("GET", "/v1/me", "fixture-b")).body.prefs.bodyMetrics, undefined);
  for (const bodyMetrics of [{}, { schemaVersion: 2, profiles: { webcam } }, { schemaVersion: 1, profiles: {} }, { schemaVersion: 1, profiles: { webcam: { ...webcam, inputMode: "webcam" } } }, { schemaVersion: 1, heightM: 1.8, reachM: 0.8, shoulderWidthM: 0.4 }]) {
    assert.equal((await request("PUT", "/v1/me/prefs", "fixture-a-one", { bodyMetrics })).status, 400);
    assert.deepEqual((await athletes.get(a)).prefs.bodyMetrics, both);
  }
  bands.set(a, null);
  assert.equal((await request("PUT", "/v1/me/prefs", "fixture-a-one", { bodyMetrics: both })).status, 403);
  bands.set(a, "under13");
  assert.equal((await request("PUT", "/v1/me/prefs", "fixture-a-one", { bodyMetrics: both })).status, 403);
  bands.set(a, "teen");
  assert.equal((await request("PUT", "/v1/me/prefs", "fixture-a-one", { bodyMetrics: both })).status, 200);
  result = await request("GET", `/v1/me/data?athleteId=${b}`, "fixture-a-one");
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.equal(result.body.account.athleteId, a);
  assert.deepEqual(result.body.account.prefs.bodyMetrics, both);
  assert.deepEqual(calls.at(-1), ["export", a]);
  assert.equal((await request("PUT", "/v1/me/prefs", "fixture-a-one", { bodyMetrics: null })).status, 200);
  assert.equal((await request("PUT", "/v1/me/prefs", "fixture-a-two", { regionOptOut: true })).status, 200);
  assert.equal((await request("GET", "/v1/me", "fixture-a-two")).body.prefs.bodyMetrics, null);
  failRemove = true;
  assert.equal((await request("DELETE", "/v1/me", "fixture-b")).status, 500);
  assert.ok(await athletes.get(b));
  assert.equal((await request("GET", "/v1/me", "fixture-b")).status, 200);
  failRemove = false;
  assert.equal((await request("DELETE", "/v1/me", "fixture-b", { athleteId: a })).status, 200);
  assert.equal(await athletes.get(b), null);
  assert.ok(await athletes.get(a));
  assert.equal((await request("GET", "/v1/me", "fixture-b")).status, 401);
  terminated = true;
  assert.equal((await request("GET", "/v1/me", "fixture-a-one")).status, 403);
  assert.equal((await request("GET", "/v1/me/data", "fixture-a-one")).status, 200);
  assert.equal((await request("DELETE", "/v1/me", "fixture-a-one")).status, 200);
  assert.equal(await athletes.get(a), null);
  assert.equal((await request("GET", "/v1/me", "fixture-a-two")).status, 401);
  assert.equal((await request("PUT", "/v1/me/prefs", "fixture-a-one", { bodyMetrics: both })).status, 401);
  assert.equal(await athletes.findByEmail("a@example.invalid"), null);
  console.log("account profile/API: local HTTP metrics, fresh-session persistence, privacy routing, A/B isolation and failure checks passed (synthetic provider; not installed acceptance)");
} finally {
  await new Promise(resolve => server.close(resolve));
  await rm(root, { recursive: true, force: true });
}
