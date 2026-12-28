// @ts-check
// Friends slice 3: requests (code, handle, invite), accept/decline, remove, block (invisible),
// limits, reports, admin moderation, deletion cascade.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSocialStore, createLocalSettingsStore } from "../src/local/settings-picks.js";
import { createFriends } from "../src/domain/friends.js";
import { createFriendGraph } from "../src/domain/friend-graph.js";
import { createApi } from "../src/api/handler.js";

async function harness() {
  const root = await mkdtemp(join(tmpdir(), "graph-"));
  const social = createLocalSocialStore({ root }), settings = createLocalSettingsStore({ root });
  const clock = { offset: 0 }, now = () => Date.now() + clock.offset;
  const friends = createFriends({ social }), graph = createFriendGraph({ social, settings, now });
  const who = Object.fromEntries(["a", "b", "c", "d", "t", "off"].map((x) => [x, { subject: x, tier: "free", verified: true }]));
  who.root = { subject: "root", tier: "admin", verified: true };
  const api = createApi({ pipeline: /** @type {any} */ ({}), friends, graph, settings, resolveIdentity: async (tk) => /** @type {any} */ (who)[tk ?? ""] ?? null });
  const call = async (/** @type {string} */ method, /** @type {string} */ path, /** @type {string | null} */ tok, /** @type {any} */ body) => {
    const r = await api.handle({ method, path, headers: tok ? { authorization: `Bearer ${tok}` } : {}, body });
    return { status: r.status, body: /** @type {any} */ (r.body) };
  };
  const setup = async (/** @type {string} */ x, year = 1990, handle = `${x}_athlete`) => {
    const r = await call("PUT", "/v1/me/age", x, { month: 1, year });
    await call("PUT", "/v1/friends/me", x, { handle });
    return { code: r.body.profile.code, handle: (await call("GET", "/v1/friends/me", x)).body.handle };
  };
  return { call, setup, social, settings, clock };
}
const ids = (/** @type {any[]} */ xs) => xs.map((x) => x.athleteId).sort();

suite("friend-graph");

test("add by code: request, accept, both see each other", async () => {
  const h = await harness();
  const A = await h.setup("a"); await h.setup("b");
  assert.deepEqual((await h.call("POST", "/v1/friends/requests", "b", { code: A.code.toLowerCase() })).body, { sent: true });
  assert.deepEqual(ids((await h.call("GET", "/v1/friends", "a")).body.incoming), ["b"]);
  assert.deepEqual(ids((await h.call("GET", "/v1/friends", "b")).body.outgoing), ["a"]);
  assert.equal((await h.call("POST", "/v1/friends/requests/b/accept", "a")).status, 200);
  const la = (await h.call("GET", "/v1/friends", "a")).body, lb = (await h.call("GET", "/v1/friends", "b")).body;
  assert.deepEqual(ids(la.friends), ["b"]); assert.deepEqual(ids(lb.friends), ["a"]);
  assert.equal(la.incoming.length + lb.outgoing.length, 0);
  assert.match(la.friends[0].handle, /^b_athlete#\d{4}$/);
});

test("own code refused; unknown code answers 'sent' like a real one", async () => {
  const h = await harness();
  const A = await h.setup("a"); await h.setup("b");
  assert.equal((await h.call("POST", "/v1/friends/requests", "a", { code: A.code })).status, 400);
  assert.deepEqual((await h.call("POST", "/v1/friends/requests", "b", { code: "ZZZZ-ZZ" })).body, { sent: true });
});

test("handle search: exact match only; teens can't search or be found; search-off hides", async () => {
  const h = await harness();
  const A = await h.setup("a"); await h.setup("b"); const T = await h.setup("t", 2011);
  assert.deepEqual((await h.call("POST", "/v1/friends/requests", "b", { handle: A.handle })).body, { sent: true });
  assert.equal((await h.call("GET", "/v1/friends", "a")).body.incoming.length, 1);
  await h.setup("c");
  await h.call("POST", "/v1/friends/requests", "c", { handle: "a_athlete" }); // partial: no number
  await h.call("POST", "/v1/friends/requests", "c", { handle: T.handle }); // teen: not findable
  assert.deepEqual(ids((await h.call("GET", "/v1/friends", "c")).body.outgoing), []);
  assert.deepEqual(ids((await h.call("GET", "/v1/friends", "t")).body.incoming), []);
  assert.equal((await h.call("POST", "/v1/friends/requests", "t", { handle: A.handle })).status, 400, "teen can't search");
  await h.call("PUT", "/v1/friends/me", "a", { searchable: false });
  await h.setup("d");
  await h.call("POST", "/v1/friends/requests", "d", { handle: A.handle });
  assert.deepEqual(ids((await h.call("GET", "/v1/friends", "d")).body.outgoing), []);
});

test("teen can add by code", async () => {
  const h = await harness();
  const A = await h.setup("a"); await h.setup("t", 2011);
  await h.call("POST", "/v1/friends/requests", "t", { code: A.code });
  await h.call("POST", "/v1/friends/requests/t/accept", "a");
  assert.deepEqual(ids((await h.call("GET", "/v1/friends", "t")).body.friends), ["a"]);
});

test("invite link: opener requests the inviter; uses run out", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b"); await h.setup("c");
  await h.settings.set({ "friends.inviteUses": 1 });
  const inv = (await h.call("POST", "/v1/friends/invites", "a")).body;
  assert.match(inv.url, /^https:\/\/www\.aerobeat-workouts\.com\/f\/[\w-]{16}$/);
  assert.deepEqual((await h.call("POST", "/v1/friends/requests", "b", { invite: inv.token })).body, { sent: true });
  const used = await h.call("POST", "/v1/friends/requests", "c", { invite: inv.token });
  assert.equal(used.status, 400); assert.equal(used.body.code, "expired_token");
  assert.deepEqual(ids((await h.call("GET", "/v1/friends", "a")).body.incoming), ["b"]);
});

test("invite link: expired or unknown token answers expired_token", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b");
  const inv = (await h.call("POST", "/v1/friends/invites", "a")).body;
  const unknown = await h.call("POST", "/v1/friends/requests", "b", { invite: "no-such-invite-xx" });
  assert.equal(unknown.status, 400); assert.equal(unknown.body.code, "expired_token");
  h.clock.offset = 8 * 86_400_000; // past the default 7-day invite, before TTL cleanup
  const expired = await h.call("POST", "/v1/friends/requests", "b", { invite: inv.token });
  assert.equal(expired.status, 400); assert.equal(expired.body.code, "expired_token");
  assert.deepEqual(ids((await h.call("GET", "/v1/friends", "a")).body.incoming), []);
});

test("crossing requests become a friendship", async () => {
  const h = await harness();
  const A = await h.setup("a"); const B = await h.setup("b");
  await h.call("POST", "/v1/friends/requests", "a", { code: B.code });
  assert.equal((await h.call("POST", "/v1/friends/requests", "b", { code: A.code })).body.friends, true);
  assert.deepEqual(ids((await h.call("GET", "/v1/friends", "a")).body.friends), ["b"]);
});

test("decline and remove are silent and two-sided", async () => {
  const h = await harness();
  const A = await h.setup("a"); await h.setup("b");
  await h.call("POST", "/v1/friends/requests", "b", { code: A.code });
  await h.call("POST", "/v1/friends/requests/b/decline", "a");
  assert.equal((await h.call("GET", "/v1/friends", "a")).body.incoming.length, 0);
  await h.call("POST", "/v1/friends/requests", "b", { code: A.code });
  await h.call("POST", "/v1/friends/requests/b/accept", "a");
  await h.call("DELETE", "/v1/friends/a", "b");
  assert.equal((await h.call("GET", "/v1/friends", "a")).body.friends.length, 0);
  assert.equal((await h.call("GET", "/v1/friends", "b")).body.friends.length, 0);
  assert.equal((await h.call("POST", "/v1/friends/requests/b/accept", "a")).status, 404);
});

test("block: removes the friend; the blocked athlete's requests answer 'sent' and vanish", async () => {
  const h = await harness();
  const A = await h.setup("a"); await h.setup("b");
  await h.call("POST", "/v1/friends/requests", "b", { code: A.code });
  await h.call("POST", "/v1/friends/requests/b/accept", "a");
  await h.call("POST", "/v1/friends/b/block", "a");
  assert.equal((await h.call("GET", "/v1/friends", "b")).body.friends.length, 0);
  assert.deepEqual((await h.call("POST", "/v1/friends/requests", "b", { code: A.code })).body, { sent: true });
  const la = (await h.call("GET", "/v1/friends", "a")).body;
  assert.equal(la.incoming.length, 0); assert.deepEqual(la.blocked, ["b"]);
  assert.equal((await h.call("POST", "/v1/friends/requests", "a", { code: (await h.call("GET", "/v1/friends/me", "b")).body.code })).status, 400, "blocker must unblock first");
  await h.call("DELETE", "/v1/friends/b/block", "a");
  assert.equal((await h.call("GET", "/v1/friends", "a")).body.friends.length, 0, "unblock restores nothing");
});

test("Friends off: requests answer 'sent' and are dropped; can't send", async () => {
  const h = await harness();
  const O = await h.setup("off"); await h.setup("b");
  await h.call("PUT", "/v1/friends/me", "off", { enabled: false });
  assert.deepEqual((await h.call("POST", "/v1/friends/requests", "b", { code: O.code })).body, { sent: true });
  assert.equal((await h.call("GET", "/v1/friends", "off")).status, 400);
  await h.call("PUT", "/v1/friends/me", "off", { enabled: true });
  assert.equal((await h.call("GET", "/v1/friends", "off")).body.incoming.length, 0);
});

test("limits: lookups per minute, requests per day, pending, max friends", async () => {
  const h = await harness();
  await h.setup("a"); const B = await h.setup("b"); const C = await h.setup("c");
  await h.settings.set({ "friends.lookupsPerMinute": 3 });
  for (let i = 0; i < 3; i++) await h.call("POST", "/v1/friends/requests", "a", { code: `ZZZZZ${i}` });
  assert.equal((await h.call("POST", "/v1/friends/requests", "a", { code: B.code })).status, 429);
  await h.settings.set({ "friends.lookupsPerMinute": 100, "friends.pendingOut": 1 });
  await h.call("POST", "/v1/friends/requests", "a", { code: B.code });
  assert.equal((await h.call("POST", "/v1/friends/requests", "a", { code: C.code })).status, 429);
  await h.settings.set({ "friends.pendingOut": 20, "friends.max": 1 });
  await h.call("POST", "/v1/friends/requests/a/accept", "b");
  assert.equal((await h.call("POST", "/v1/friends/requests", "a", { code: C.code })).status, 400);
  await h.settings.set({ "friends.max": 100, "friends.requestsPerDay": 0 });
  assert.equal((await h.call("POST", "/v1/friends/requests", "a", { code: C.code })).status, 429);
});

test("reports and admin moderation: queue, handle reset, forget", async () => {
  const h = await harness();
  const A = await h.setup("a", 1990, "rude_name"); await h.setup("b");
  await h.call("POST", "/v1/friends/requests", "b", { code: A.code }); await h.call("POST", "/v1/friends/requests/b/accept", "a");
  assert.equal((await h.call("POST", "/v1/reports", "b", { athlete: "a", reason: "spam" })).status, 400);
  assert.equal((await h.call("POST", "/v1/reports", "b", { athlete: "a", reason: "offensive_handle" })).status, 201);
  assert.equal((await h.call("GET", "/v1/admin/reports", "b")).status, 403);
  const q = (await h.call("GET", "/v1/admin/reports", "root")).body.reports;
  assert.equal(q.length, 1); assert.equal(q[0].target, "a"); assert.equal(q[0].status, "open");
  assert.equal((await h.call("POST", "/v1/admin/athletes/a/handle-reset", "root", {})).status, 400, "reason required");
  const r = (await h.call("POST", "/v1/admin/athletes/a/handle-reset", "root", { reason: "report" })).body;
  assert.match(r.handle, /^athlete#\d{4}$/);
  assert.equal(await h.social.owner(`handle#rude_name#${A.handle.split("#")[1]}`), "a", "old handle stays claimed");
  assert.equal((await h.call("POST", `/v1/admin/reports/${encodeURIComponent(q[0].id)}`, "root", { status: "actioned" })).body.status, "actioned");
  await h.call("DELETE", "/v1/admin/athletes/a/social", "root", { reason: "account deleted" });
  assert.equal((await h.call("GET", "/v1/friends", "b")).body.friends.length, 0);
  assert.equal(await h.social.getProfile("a"), null);
  assert.equal(await h.social.owner(`code#${A.code.replace("-", "")}`), null);
});
