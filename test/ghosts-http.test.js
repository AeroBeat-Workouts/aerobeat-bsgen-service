// @ts-check
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createGhosts, GHOST_MAX_BYTES } from "../src/domain/ghosts.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalSocialStore } from "../src/local/settings-picks.js";
import { createLocalPrivateFiles } from "../src/local/private-files.js";
import { createFriendGraph } from "../src/domain/friend-graph.js";
import { createFriends } from "../src/domain/friends.js";
import { cameraGhostBytes, xrGhostBytes } from "./helpers/ghost-fixtures.js";

suite("Ghosts loopback HTTP, private PUT/read and current Friends");
const compatibleIdentity = { package: "synthetic-package", variant: "original", chart: "Expert", mode: "flow", ruleset: "v1", recipe: "r1", mapHash: "synthetic-map", scoreIdentityHash: "synthetic-score", modifiers: [], inputKind: "camera", gameSetup: { equipment: "wrist" } };
async function boundary(run) {
  const root = await mkdtemp(join(tmpdir(), "ghosts-http-"));
  const social = createLocalSocialStore({ root }), blobs = createLocalBlobStore({ root: join(root, "blobs") });
  const removed = [];
  const graph = createFriendGraph({ social }), friends = createFriends({ social, removeAccount: async id => { removed.push(id); } });
  let clock = Date.now(), origin;
  const identities = { owner: { subject: "owner", tier: "paid", verified: true }, friend: { subject: "friend", tier: "paid", verified: true }, free: { subject: "free", tier: "free", verified: true }, stranger: { subject: "stranger", tier: "paid", verified: true }, admin: { subject: "friend", tier: "admin", verified: true } };
  const files = createLocalPrivateFiles({ blobs, origin: () => origin, now: () => clock });
  const ghosts = createGhosts({ social, blobs, files, graph });
  const makeApi = service => createApi({ pipeline: /** @type {any} */ ({}), ghosts: service, graph, friends, resolveIdentity: async token => identities[token] ?? null });
  let api = makeApi(ghosts);
  const reload = () => { api = makeApi(createGhosts({ social: createLocalSocialStore({ root }), blobs, files, graph })); };
  const server = createServer(async (req, res) => {
    try {
      if (await files.handle(req, res)) return;
      let raw = ""; for await (const chunk of req) raw += chunk;
      const out = await api.handle({ method: req.method, path: req.url, headers: /** @type {any} */ (req.headers), body: raw ? JSON.parse(raw) : undefined });
      res.writeHead(out.status, { "content-type": "application/json", ...out.headers }); res.end(JSON.stringify(out.body));
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
    const call = async (method, path, token = "owner", body) => {
      const r = await fetch(origin + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: r.status, body: await r.json(), cache: r.headers.get("cache-control") };
    };
    for (const id of ["owner", "friend", "free", "stranger"]) assert.equal((await call("PUT", "/v1/me/age", id, { month: 1, year: 1990 })).status, 200);
    for (const id of ["friend", "free"]) {
      const owner = await friends.get("owner");
      await graph.request(id, { code: owner.code }); await graph.accept("owner", id);
    }
    const create = async (bytes = cameraGhostBytes(), changes = {}) => {
      const body = { requestId: "run-1", shareWithFriends: true, completed: true, format: "aerobeat/play_movement_recording", schemaVersion: 2, byteSize: bytes.length, compatibleIdentity, score: 123, ...changes };
      const r = await call("POST", "/v1/ghosts", "owner", body);
      return { ...r, bytes, request: body };
    };
    await run({ call, create, social, graph, friends, blobs, identities, reload, removed, advance: ms => { clock += ms; } });
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(root, { recursive: true, force: true }); }
}
const path = id => `/v1/ghosts/${id}`;
const find = (call, token = "friend", identity = compatibleIdentity) => call("POST", "/v1/friends/ghosts/find", token, { compatibleIdentity: identity });
async function uploadComplete(call, created) {
  assert.equal(created.status, 201);
  assert.equal((await fetch(created.body.uploadUrl, { method: "PUT", body: created.bytes })).status, 200);
  const r = await call("POST", path(created.body.ghostId) + "/complete");
  assert.equal(r.status, 200, JSON.stringify(r.body)); return created.body.ghostId;
}

test("owner uploads real camera bytes; only current paid/admin compatible Friends find and read", async () => boundary(async ({ call, create, graph, social, identities }) => {
  const c = await create(); assert.equal(c.status, 201); const id = c.body.ghostId;
  assert.equal((await find(call)).body.ghosts.length, 0);
  assert.equal((await call("GET", path(id))).status, 404);
  assert.equal((await call("POST", path(id) + "/complete", "friend")).status, 404);
  assert.equal((await call("POST", path(id) + "/complete")).status, 400);
  await uploadComplete(call, c);
  const found = await find(call); assert.equal(found.cache, "private, no-store"); assert.equal(found.body.ghosts[0].ghostId, id); assert.equal(found.body.ghosts[0].score, 123); assert.equal(found.body.ghosts[0].downloadUrl, undefined);
  assert.equal((await find(call, "admin")).body.ghosts.length, 1);
  assert.equal((await find(call, "free")).status, 403);
  assert.equal((await find(call, "stranger")).body.ghosts.length, 0);
  for (const token of ["free", "stranger"]) assert.ok([403, 404].includes((await call("GET", path(id), token)).status));
  const read = await call("GET", path(id), "friend"); assert.equal(read.status, 200); assert.deepEqual(read.body.compatibleIdentity, compatibleIdentity);
  assert.deepEqual(Buffer.from(await (await fetch(read.body.downloadUrl)).arrayBuffer()), c.bytes);
  // A pending PUT grant cannot mutate the separate, already-validated published object.
  const replacement = Buffer.alloc(c.bytes.length, 1);
  assert.equal((await fetch(c.body.uploadUrl, { method: "PUT", body: replacement })).status, 200);
  assert.deepEqual(Buffer.from(await (await fetch(read.body.downloadUrl)).arrayBuffer()), c.bytes);
  for (const key of Object.keys(compatibleIdentity)) {
    const changed = { ...compatibleIdentity, [key]: key === "modifiers" ? ["different"] : key === "gameSetup" ? { equipment: "different" } : key === "inputKind" ? "xr" : "different" };
    assert.equal((await find(call, "friend", changed)).body.ghosts.length, 0, key);
  }
  const p = await social.getProfile("owner"); await social.putProfile("owner", { ...p, enabled: false });
  assert.equal((await find(call)).body.ghosts.length, 0); assert.equal((await call("GET", path(id), "friend")).status, 404);
  assert.equal((await call("GET", path(id))).status, 200, "own read survives Friends off");
  await social.putProfile("owner", p);
  const friendProfile = await social.getProfile("friend");
  await social.putProfile("friend", { ...friendProfile, ageBand: null });
  assert.equal((await find(call)).status, 403); assert.equal((await call("GET", path(id), "friend")).status, 404);
  await social.putProfile("friend", { ...friendProfile, enabled: false });
  assert.equal((await find(call)).status, 403); assert.equal((await call("GET", path(id), "friend")).status, 404);
  await social.putProfile("friend", friendProfile);
  identities.friend.tier = "free"; assert.equal((await call("GET", path(id), "friend")).status, 403); identities.friend.tier = "paid";
  await graph.remove("friend", "owner"); assert.equal((await find(call)).body.ghosts.length, 0); assert.equal((await call("GET", path(id), "friend")).status, 404);
}));

test("withdrawal denies new access; downgrade keeps own read/delete; prior private URL expires normally", async () => boundary(async ({ call, create, identities, advance }) => {
  const c = await create(), id = await uploadComplete(call, c);
  const issued = (await call("GET", path(id), "friend")).body.downloadUrl;
  identities.owner.tier = "free";
  assert.equal((await call("GET", path(id))).status, 200);
  assert.equal((await call("DELETE", path(id), "friend")).status, 404);
  assert.equal((await call("DELETE", path(id))).status, 200);
  assert.equal((await call("DELETE", path(id))).status, 200);
  assert.equal((await find(call)).body.ghosts.length, 0);
  for (const token of ["owner", "friend"]) assert.equal((await call("GET", path(id), token)).status, 404);
  assert.equal((await call("POST", path(id) + "/complete")).status, 404);
  assert.equal((await create()).status, 404, "retry cannot reverse withdrawal");
  assert.equal((await fetch(issued)).status, 200); advance(3600_000); assert.equal((await fetch(issued)).status, 403);
}));

test("explicit consent, age/enabled, exact size and supported numeric completed bytes are enforced", async () => boundary(async ({ call, create, social }) => {
  assert.equal((await call("POST", "/v1/ghosts", null, {})).status, 401);
  for (const change of [{ shareWithFriends: false }, { shareWithFriends: undefined }, { completed: false }, { format: "video/mp4" }, { byteSize: GHOST_MAX_BYTES + 1 }, { compatibleIdentity: { ...compatibleIdentity, mapHash: undefined } }, { compatibleIdentity: { ...compatibleIdentity, modifiers: ["z", "a"] } }]) assert.equal((await create(undefined, change)).status, 400);
  const p = await social.getProfile("owner"); await social.putProfile("owner", { ...p, enabled: false }); assert.equal((await create()).status, 403);
  await social.putProfile("owner", { ...p, ageBand: null }); assert.equal((await create()).body.code, "age_required"); await social.putProfile("owner", p);
  const bad = await create(gzipSync(Buffer.from("not numeric movement")), { requestId: "bad-media" });
  assert.equal((await fetch(bad.body.uploadUrl, { method: "PUT", body: bad.bytes })).status, 200);
  assert.equal((await call("POST", path(bad.body.ghostId) + "/complete")).status, 400);
  assert.equal((await find(call)).body.ghosts.length, 0);
  const c = await create(); assert.equal((await fetch(c.body.uploadUrl, { method: "PUT", body: c.bytes.subarray(1) })).status, 400);
  await uploadComplete(call, c);
  assert.equal((await create(undefined, { score: 124 })).status, 400, "id retry cannot change source score");
  assert.equal((await call("POST", path(c.body.ghostId) + "/complete")).status, 200);
}));

test("owner lists durable IDs after reload/downgrade and Friends off, then withdraws without movement URLs", async () => boundary(async ({ call, create, identities, social, reload }) => {
  const published = await create(), id = await uploadComplete(call, published);
  const pending = await create(undefined, { requestId: "pending-own-list" });
  assert.equal(pending.status, 201);
  identities.owner.tier = "free";
  const profile = await social.getProfile("owner");
  await social.putProfile("owner", { ...profile, enabled: false });
  reload();
  assert.equal((await call("GET", "/v1/ghosts", null)).status, 401);
  for (const token of ["friend", "free", "stranger", "admin"]) assert.deepEqual((await call("GET", "/v1/ghosts", token)).body, { ghosts: [] }, "only own IDs");
  const own = await call("GET", "/v1/ghosts");
  assert.equal(own.status, 200); assert.equal(own.cache, "private, no-store");
  assert.equal(own.body.ghosts.length, 2);
  const row = own.body.ghosts.find(g => g.published);
  assert.equal(row.ghostId, id); assert.equal(row.score, 123); assert.deepEqual(row.compatibleIdentity, compatibleIdentity);
  assert.equal(row.format, "aerobeat/play_movement_recording"); assert.equal(row.schemaVersion, 2); assert.ok(Number.isFinite(Date.parse(row.createdAt)));
  assert.deepEqual(Object.keys(row).sort(), ["ghostId", "score", "format", "schemaVersion", "compatibleIdentity", "published", "createdAt"].sort());
  assert.equal(own.body.ghosts.find(g => g.ghostId === pending.body.ghostId).published, false);
  assert.equal((await call("DELETE", path(row.ghostId))).status, 200);
  reload();
  assert.deepEqual((await call("GET", "/v1/ghosts")).body.ghosts.map(g => g.ghostId), [pending.body.ghostId]);
  assert.equal((await call("DELETE", path(pending.body.ghostId))).status, 200);
  assert.deepEqual((await call("GET", "/v1/ghosts")).body, { ghosts: [] });
}));

test("only actual account removal erases ghost metadata/objects; self and admin Friends resets retain own records", async () => boundary(async ({ call, create, social, blobs, removed, reload }) => {
  const c = await create(), id = await uploadComplete(call, c);
  const pending = await create(undefined, { requestId: "erase-pending" });
  assert.equal((await fetch(pending.body.uploadUrl, { method: "PUT", body: pending.bytes })).status, 200);
  const withdrawn = await create(undefined, { requestId: "erase-withdrawn" });
  const withdrawnId = await uploadComplete(call, withdrawn);
  assert.equal((await call("DELETE", path(withdrawnId))).status, 200);
  const rows = await Promise.all([id, pending.body.ghostId, withdrawnId].map(g => social.get(`ghost#${g}`, "meta")));
  const keys = rows.flatMap(row => [row.pendingKey, row.objectKey]);
  const issued = (await call("GET", path(id), "friend")).body.downloadUrl;
  assert.equal((await call("DELETE", "/v1/friends/me")).status, 200);
  assert.equal((await call("GET", "/v1/ghosts")).body.ghosts.length, 2);
  assert.equal((await call("GET", path(id))).status, 200);
  assert.equal((await call("GET", path(id), "friend")).status, 404);
  assert.ok(await blobs.get(rows[0].objectKey));
  assert.equal((await call("DELETE", "/v1/admin/athletes/owner/social", "admin", { reason: "synthetic Friends-only reset" })).status, 200);
  assert.equal((await call("GET", "/v1/ghosts")).body.ghosts.length, 2);
  assert.ok(await social.get(`ghost#${withdrawnId}`, "meta"));
  assert.ok(await blobs.get(rows[0].objectKey));
  assert.deepEqual(removed, []);
  const year = new Date().getUTCFullYear();
  const under13 = await call("PUT", "/v1/me/age", "owner", { month: 1, year: year - 5 });
  assert.equal(under13.status, 200); assert.equal(under13.body.band, "under13"); assert.deepEqual(removed, ["owner"]);
  reload();
  assert.deepEqual((await call("GET", "/v1/ghosts")).body, { ghosts: [] });
  for (const row of rows) {
    assert.equal(await social.get(`ghost#${row.ghostId}`, "meta"), null);
    assert.ok(await social.get(`ghost#${row.ghostId}`, "withdrawn"));
    assert.equal((await call("GET", path(row.ghostId))).status, 404);
    assert.equal((await call("POST", path(row.ghostId) + "/complete")).status, 404);
  }
  for (const key of keys) assert.equal(await blobs.get(key), null, key);
  assert.deepEqual(await social.query("ath#owner", "ghost#"), []);
  assert.equal((await fetch(issued)).status, 404, "account erasure physically removes private recording");
}));

test("XR numeric upload passes same private HTTP flow and stays input-incompatible with camera", async () => boundary(async ({ call, create }) => {
  const identity = { ...compatibleIdentity, inputKind: "xr" };
  const c = await create(xrGhostBytes(), { requestId: "xr-run", format: "aerobeat-xr-capture", schemaVersion: 1, compatibleIdentity: identity });
  const id = await uploadComplete(call, c);
  assert.equal((await find(call)).body.ghosts.length, 0);
  assert.equal((await find(call, "friend", identity)).body.ghosts[0].ghostId, id);
  const r = await call("GET", path(id), "friend"); assert.equal(r.status, 200);
  assert.deepEqual(Buffer.from(await (await fetch(r.body.downloadUrl)).arrayBuffer()), c.bytes);
}));
