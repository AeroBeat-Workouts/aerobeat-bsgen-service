// Actual local API + durable stores + private byte downloads + Stripe adapter.
// Identity and payment transport are synthetic/offline; this is not installed proof.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApi } from "../src/api/handler.js";
import { createAccounts } from "../src/domain/accounts.js";
import { createSessionTokens } from "../src/domain/device-auth.js";
import { createAccountData } from "../src/domain/account-data.js";
import { createAccountRemoval } from "../src/domain/account-removal.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalUsageStore } from "../src/local/usage-store.js";
import { createLocalSocialStore, createLocalActivityStore, createLocalRatingStore, createLocalPickStore, createLocalKv } from "../src/local/settings-picks.js";
import { createLocalPrivateFiles } from "../src/local/private-files.js";
import { createFriends } from "../src/domain/friends.js";
import { createFriendGraph } from "../src/domain/friend-graph.js";
import { createFriendActivity } from "../src/domain/friend-activity.js";
import { createAchievements } from "../src/domain/achievements.js";
import { createGhosts } from "../src/domain/ghosts.js";
import { createStripeBillingProvider } from "../../aerobeat-vendor-stripe/src/index.js";

const root = await mkdtemp(join(tmpdir(), "account-data-http-"));
const athletes = createLocalAthleteStore({ root }), social = createLocalSocialStore({ root });
const blobs = createLocalBlobStore({ root: join(root, "blobs") });
const activity = createLocalActivityStore({ root }), ratings = createLocalRatingStore({ root });
const picks = createLocalPickStore({ root }), usage = createLocalUsageStore({ root }), kv = createLocalKv({ root });
const aa = await athletes.findOrCreateByIdentity("cognito:local-a", "a@example.invalid");
const bb = await athletes.findOrCreateByIdentity("cognito:local-b", "b@example.invalid");
const a = aa.athleteId, b = bb.athleteId, enabled = new Set(["a", "b"]), stripeCalls = [];
const sessionTokens = createSessionTokens("synthetic-local-only-account-data-test");
const accounts = createAccounts({ athletes, sessionTokens, identity: async token => enabled.has(token) ? { identity: `cognito:local-${token}`, email: `${token}@example.invalid`, emailVerified: true } : null });
let origin, canceled = false, failFinalRow = true;
const files = createLocalPrivateFiles({ blobs, origin: () => origin });
const friends = createFriends({ social }), graph = createFriendGraph({ social });
const friendActivity = createFriendActivity({ social, score: async () => 1, playlistTitle: async () => null });
const achievements = createAchievements({ social }), ghosts = createGhosts({ social, blobs, files, graph });
const billing = createStripeBillingProvider({ secretKey: "synthetic-offline", webhookSecret: "synthetic-offline", priceId: "price_aerobeat_fixture", fetch: async (url, options) => {
  stripeCalls.push([options.method, url]);
  if (options.method === "GET") return Response.json({ data: [{ id: "sub_owned_fixture", customer: "cus_owned_fixture", metadata: { athlete: a }, status: canceled ? "canceled" : "active", items: { data: [{ price: { id: "price_aerobeat_fixture" } }], has_more: false } }], has_more: false });
  assert.equal(options.method, "DELETE");
  assert.ok(url.endsWith("/subscriptions/sub_owned_fixture?invoice_now=false&prorate=false"));
  assert.equal(await blobs.get(`captures/${a}/sample.bin.gz`), null, "application bytes removed before identity finalization");
  assert.ok((await athletes.get(a)).prefs.bodyMetrics, "billing ownership data exists before minimization");
  canceled = true; return Response.json({ id: "sub_owned_fixture", status: "canceled" });
} });
const originalRemove = athletes.remove;
athletes.remove = async id => { if (id === a && failFinalRow) { failFinalRow = false; throw new Error("synthetic final row outage after identity removal"); } return originalRemove(id); };
const removal = createAccountRemoval({ athletes, cancelBilling: account => billing.cancelAccount(account), removeIdentity: async identity => enabled.delete(identity.split("local-")[1]) });
const accountData = createAccountData({ athletes, social, activity, ratings, picks, usage, kv, blobs, files, friends, graph, friendActivity, achievements, ghosts, removeAccount: id => removal.finish(id) });
const api = createApi({ pipeline: {}, ...accounts, friends, graph, accountData });
const server = createServer(async (req, res) => {
  try {
    if (await files.handle(req, res)) return;
    let raw = ""; for await (const chunk of req) raw += chunk;
    const out = await api.handle({ method: req.method, path: new URL(req.url, origin).pathname, headers: req.headers, ...(raw ? { body: JSON.parse(raw) } : {}) });
    res.writeHead(out.status, { "content-type": "application/json", ...out.headers }); res.end(JSON.stringify(out.body));
  } catch { res.writeHead(500); res.end("{}"); }
});
try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
  async function call(method, path, token, body) {
    const r = await fetch(origin + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: await r.json() };
  }
  const metrics = { schemaVersion: 1, profiles: { xr: { version: 1, units: "metres", armSpanM: 1.8, shoulderHeightM: 1.4, eyeToShoulderM: 0.2, spanMeasurement: "both" } } };
  for (const [id, token] of [[a, "a"], [b, "b"]]) {
    assert.equal((await call("PUT", "/v1/me/age", token, { month: 1, year: 1990 })).status, 200);
    assert.equal((await call("PUT", "/v1/me/prefs", token, { bodyMetrics: metrics })).status, 200);
    await activity.add({ athleteId: id, id: `2026-01-01#${id}`, at: "2026-01-01", kind: "song_play", score: 12 });
    await ratings.put(id, { score: 12, history: [{ at: "2026-01-01", rating: 10 }] });
    await picks.add(id, "beatsaver:synthetic-map", "pick"); await usage.charge(id, { cold: 1, youtube: 0 });
    await social.put(`ath#${id}`, "rights", { at: "2026-01-01" });
    await social.put(`achievements#${id}`, "completion#one", { at: "2026-01-01" });
    await kv.put(`device#${id}`, { athleteId: id, status: "approved", userCode: "synthetic-private-code" }, 600);
    await blobs.put(`captures/${id}/sample.bin.gz`, new TextEncoder().encode(`capture-${token}`));
    await blobs.put(`library-audio/${id}/sample.wav`, new TextEncoder().encode(`music-${token}`));
  }
  await athletes.setBillingRef(a, "cus_owned_fixture");
  const beforeB = await athletes.get(b), profileB = await social.getProfile(b);
  const absToken = sessionTokens.issue(a, "id", Date.now());
  assert.equal((await call("GET", "/v1/me/data")).status, 401);
  const exported = await call("GET", "/v1/me/data", "a");
  assert.equal(exported.status, 200); assert.equal(exported.body.schemaVersion, 1);
  assert.equal(exported.body.account.athleteId, a); assert.deepEqual(exported.body.account.prefs.bodyMetrics, metrics);
  assert.equal(exported.body.activity.length, 1); assert.equal(exported.body.files.length, 2);
  assert.ok(!JSON.stringify(exported.body).includes("synthetic-private-code"));
  for (const file of exported.body.files) {
    assert.ok(file.key.includes(`/${a}/`)); assert.equal(file.expiresIn, 3600);
    const r = await fetch(file.downloadUrl); assert.equal(r.status, 200);
    assert.equal(await r.text(), file.kind === "capture" ? "capture-a" : "music-a");
  }
  const deleted = await call("DELETE", "/v1/me", "a");
  assert.equal(deleted.status, 202); assert.deepEqual(deleted.body, { deleted: false, deletionPending: true });
  assert.equal(canceled, true); assert.equal(stripeCalls.length, 2);
  assert.equal((await athletes.get(a)).deleting, true); assert.equal((await athletes.get(a)).prefs, undefined);
  assert.equal(await athletes.findByEmail("a@example.invalid"), null);
  assert.deepEqual(await social.query(`ath#${a}`), []);
  for (const file of exported.body.files) assert.equal((await fetch(file.downloadUrl)).status, 404);
  for (const token of ["a", absToken]) assert.equal((await call("GET", "/v1/me/data", token)).status, 401);
  assert.deepEqual(await removal.resume(), { completed: 1, failed: 0 });
  assert.equal(await athletes.get(a), null); assert.equal(stripeCalls.length, 2, "no duplicate billing cancellation on marked retry");
  assert.deepEqual(await athletes.get(b), beforeB); assert.deepEqual(await social.getProfile(b), profileB);
  assert.equal(new TextDecoder().decode(await blobs.get(`captures/${b}/sample.bin.gz`)), "capture-b");
  const other = await call("GET", "/v1/me/data", "b");
  assert.equal(other.status, 200); assert.equal(other.body.files.length, 2); assert.deepEqual(other.body.account.prefs.bodyMetrics, metrics);
  assert.ok(other.body.files.every(f => f.key.includes(`/${b}/`)));
  console.log("account-data local HTTP: actual export/private downloads, owned cleanup, paid cancellation and persisted identity retry passed; B preserved; offline synthetic providers only");
} finally {
  server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  await rm(root, { recursive: true, force: true });
}
