// @ts-check
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createAchievements } from "../src/domain/achievements.js";
import { createFriends } from "../src/domain/friends.js";
import { createFriendGraph } from "../src/domain/friend-graph.js";
import { createApi } from "../src/api/handler.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createLocalSocialStore, createLocalActivityStore } from "../src/local/settings-picks.js";

suite("Achievements real HTTP and durable account awards");

test("Home counts local workout days across fall DST, not retries or prior weeks", async () => {
  const rows = ["2026-10-26T03:59Z", "2026-10-26T04:00Z", "2026-10-26T05:00Z", "2026-11-02T04:20Z", "2026-11-02T04:59Z"].map(at => ({ at }));
  const awards = createAchievements({ social: { query: async () => rows }, now: () => Date.parse("2026-11-02T04:30Z") });
  assert.deepEqual(await awards.progress("a", "America/New_York"), { goalDays: null, completedDays: 2, level: null, points: null, days: [true, false, false, false, false, false, true] });
  assert.deepEqual((await awards.progress("a", "UTC")).days, [true, false, false, false, false, false, false]);
});

test("Home progress is private, optional and isolated from identity failures", async () => boundary(async ({ call, social }) => {
  const me = (token, suffix = "?tz=America%2FNew_York") => call("GET", token, undefined, "/v1/me" + suffix);
  await call("POST", "free", complete("one"));
  await call("POST", "free", complete("two"));
  const result = await me("free");
  assert.equal(result.cache, "private, no-store");
  assert.equal(result.body.progress.completedDays, 1);
  assert.deepEqual((await me("other")).body.progress.days, Array(7).fill(false));
  assert.equal((await me(null)).status, 401);
  for (const response of [await me("admin"), await me("free", ""), await me("free", "?tz=invalid")]) assert.ok(!("progress" in response.body));
  social.query = async () => { throw Error("unavailable"); };
  const degraded = await me("free");
  assert.equal(degraded.body.athleteId, "a");
  assert.ok(!("progress" in degraded.body));
}));
test("Home saves the weekly goal without replacing account preferences", async () => boundary(async ({ call, root }) => {
  const save = (body, token = "goal") => call("PUT", token, body, "/v1/me/prefs");
  const me = async (token = "goal") => (await call("GET", token, undefined, "/v1/me?tz=UTC")).body;
  const before = await me();
  assert.equal(before.progress.goalDays, null);
  const existing = { captureOptOut: true, regionOptOut: true, futureSetting: "keep" };
  await createLocalAthleteStore({ root }).setPrefs(before.athleteId, existing);
  for (const token of [null, "admin"]) assert.equal((await save({ goalDays: 3 }, token)).status, 401);
  for (const goalDays of [1, 5, 7]) {
    const saved = await save({ goalDays });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body, { prefs: { goalDays } });
    const current = await me();
    assert.deepEqual(current.prefs, { ...existing, goalDays });
    assert.deepEqual(current.progress, { ...before.progress, goalDays });
  }
  for (const goalDays of [0, 8, 2.5, "5", null, true]) {
    assert.equal((await save({ goalDays, captureOptOut: false })).status, 400);
  }
  assert.deepEqual((await me()).prefs, { ...existing, goalDays: 7 });
  assert.equal((await save({ regionOptOut: false })).status, 200);
  assert.equal((await me()).progress.goalDays, 7);
  assert.equal((await me("other")).progress.goalDays, null);
}));

test("Home lifetime totals use only the athlete's workout songs and distinguish zero from missing", async () => boundary(async ({ call, root }) => {
  const totals = async (token = "free") => {
    const { body, cache } = await call("GET", token, undefined, "/v1/me?tz=UTC");
    assert.equal(cache, "private, no-store");
    return [body.progress.lifetimeWorkoutMinutes, body.progress.lifetimeEstimatedCalories];
  };
  const play = async extra => assert.equal((await call("POST", "free", { kind: "song_play", song: "beatsaver:a", ...extra })).status, 201);
  assert.deepEqual(await totals(), [null, null]);
  await play({ durationSec: 90 });
  assert.deepEqual(await totals(), [1.5, null]);
  await play({ calories: 0 });
  assert.deepEqual(await totals(), [1.5, 0]);
  await play({ context: "workout", durationSec: 30, calories: 12 });
  for (const context of ["test", "replay", "preview"]) await play({ context, durationSec: 60, calories: 99 });
  await call("POST", "free", { kind: "playlist_play", playlist: "daily", durationSec: 120, calories: 12 });
  const at = "2020-01-01T00:00:00.000Z";
  await createLocalActivityStore({ root }).add({ kind: "song_play", athleteId: "a", at, id: at + "#old", durationSec: 60, calories: 3 });
  assert.deepEqual(await totals(), [3, 15]);
  assert.deepEqual(await totals("other"), [null, null]);
}));

test("Home credits final song scores once and distinguishes outage from zero", async () => boundary(async ({ call, activity }) => {
  const home = async (token) => {
    const { level, points } = (await call("GET", token, undefined, "/v1/me?tz=UTC")).body.progress;
    return [level, points];
  };
  assert.deepEqual(await home("free"), [1, 0]);
  for (const id of ["first", "first", "repeat"]) {
    const song = complete(id, { kind: "song_play", song: "beatsaver:a", score: { points: 1600000, combo: 17 } });
    assert.equal((await call("POST", "free", song)).status, 201);
  }
  await call("POST", "free", complete("summary", { score: { points: 3200000 } }));
  assert.deepEqual(await home("free"), [10, 3200000]);
  assert.deepEqual(await home("paid"), [10, 3200000]);
  assert.deepEqual(await home("other"), [1, 0]);
  const before = (await call("GET", "free")).body;
  assert.ok(before.achievements.find(a => a.id === "level-10").earnedAt);
  assert.equal(before.achievements.find(a => a.id === "level-25").earnedAt, null);
  activity.recent = async () => { throw Error("unavailable"); };
  assert.deepEqual(await home("free"), [null, null]);
  const degraded = await call("GET", "free");
  assert.equal(degraded.status, 200);
  assert.deepEqual(degraded.body, before);
}));

test("Existing scores earn permanent level badges without granting themes", async () => boundary(async ({ call, activity, root }) => {
  const at = "2025-01-02T01:02:03.000Z";
  await activity.add({ athleteId: "a", kind: "song_play", song: "beatsaver:a", id: at + "#old", at, completed: true, score: { points: 110639880 } });
  const view = (await call("GET", "free")).body;
  assert.equal(view.completedWorkouts, 0);
  assert.deepEqual(view.earnedThemeIds, []);
  assert.deepEqual(view.achievements.filter(a => a.id.startsWith('level-')).map(a => [a.requirement.level, a.earnedAt]), [10,25,50,75,100].map(level => [level, at]));
  assert.ok((await call("GET", "other")).body.achievements.every(a => !a.earnedAt));
  const fresh = createAchievements({ social: createLocalSocialStore({ root }) });
  assert.deepEqual((await fresh.view("a", "paid")).achievements.slice(4), view.achievements.slice(4));
  await fresh.forget("a");
  assert.ok((await fresh.view("a", "free")).achievements.every(a => !a.earnedAt));
}));

async function boundary(run, now = Date.now) {
  const root = await mkdtemp(join(tmpdir(), "achievement-http-"));
  const social = createLocalSocialStore({ root });
  const achievements = createAchievements({ social, now });
  const activity = createLocalActivityStore({ root });
  const identities = { free: { subject: "a", tier: "free", verified: true }, paid: { subject: "a", tier: "paid", verified: true }, other: { subject: "b", tier: "paid", verified: true }, admin: { subject: "admin-token", tier: "admin", verified: true } };
  const removed = [];
  const friends = createFriends({ social, removeAccount: async (id) => { removed.push(id); } });
  const graph = createFriendGraph({ social });
  const athletes = createLocalAthleteStore({ root });
  const api = createApi({ pipeline: /** @type {any} */ ({}), activity, achievements, friends, graph,
    tiers: /** @type {any} */ (athletes),
    resolveIdentity: async (token) => {
      if (token !== "goal") return identities[token] ?? null;
      const athlete = await athletes.findOrCreateByIdentity("goal");
      return { subject: athlete.athleteId, tier: athlete.tier, verified: true, prefs: athlete.prefs };
    },
  });
  const server = createServer(async (req, res) => {
    let raw = ""; for await (const chunk of req) raw += chunk;
    const url = new URL(req.url, "http://localhost");
    const out = await api.handle({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: /** @type {any} */ (req.headers), body: raw ? JSON.parse(raw) : undefined });
    res.writeHead(out.status, { "content-type": "application/json", ...out.headers }); res.end(JSON.stringify(out.body));
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
    const call = async (method, token, body, path = method === "GET" ? "/v1/me/achievements" : "/v1/activity") => {
      const r = await fetch(origin + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: r.status, cache: r.headers.get("cache-control"), body: await r.json() };
    };
    await run({ call, achievements, social, activity, root, removed });
  } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); await rm(root, { recursive: true, force: true }); }
}
const complete = (id, extra = {}) => ({ kind: "playlist_play", playlist: "synthetic-local-workout", completed: true, partial: false, completionId: id, context: "workout", ...extra });

test("Free earns at1/5; retries deduplicate; downgrade retains ownership; accounts isolated", async () => boundary(async ({ call, root }) => {
  assert.equal((await call("GET")).status, 401);
  assert.equal((await call("GET", "admin")).status, 401);
  assert.equal((await call("POST", null, complete("guest"))).status, 401);
  const first = await call("POST", "free", complete("run-1"));
  assert.equal(first.status, 201); assert.equal(first.body.achievements.counted, true);
  for (let i = 0; i < 3; i++) assert.equal((await call("POST", "free", complete("run-1"))).body.achievements.counted, false);
  let view = await call("GET", "free");
  assert.equal(view.body.completedWorkouts, 1); assert.ok(view.body.achievements[0].earnedAt); assert.equal(view.body.achievements[1].earnedAt, null);
  for (let i = 2; i <= 5; i++) assert.equal((await call("POST", "free", complete(`run-${i}`))).status, 201);
  view = await call("GET", "paid");
  assert.equal(view.cache, "private, no-store"); assert.equal(view.body.completedWorkouts, 5); assert.equal(view.body.canEquipRewards, true);
  const day = view.body.achievements[0].earnedAt.slice(5, 10);
  const seasonal = day >= "12-18" && day < "12-27" ? ["winter-holidays"]
    : day >= "12-28" || day < "01-03" ? ["new-years"] : [];
  assert.deepEqual(view.body.earnedThemeIds, ["frutiger-aero", ...seasonal]);
  const downgraded = await call("GET", "free"); assert.equal(downgraded.body.canEquipRewards, false); assert.deepEqual(downgraded.body.earnedThemeIds, view.body.earnedThemeIds);
  assert.equal((await call("GET", "other")).body.completedWorkouts, 0);
  const fresh = createAchievements({ social: createLocalSocialStore({ root }) });
  assert.equal((await fresh.view("a", "free")).completedWorkouts, 5, "survives service recreation");
}));

test("legacy/start/preview/Test/replay/abandon/song events cannot grant; malformed ID rejected", async () => boundary(async ({ call }) => {
  const variants = [{ completionId: undefined }, { completed: false }, { partial: true }, { context: "preview" }, { context: "test" }, { context: "replay" }, { context: undefined }, { kind: "song_play", song: "beatsaver:abc" }];
  for (let i = 0; i < variants.length; i++) assert.equal((await call("POST", "free", complete(`ignored-${i}`, variants[i]))).status, 201);
  assert.equal((await call("GET", "free")).body.completedWorkouts, 0);
  assert.equal((await call("POST", "free", complete("bad id"))).status, 400);
  assert.equal((await call("POST", "free", complete("x".repeat(129)))).status, 400);
}));

test("concurrent retry first-write-wins, annual UTC boundaries, no guessed grandfathering, delete", async () => boundary(async ({ achievements, social }) => {
  const event = (id, at) => ({ ...complete(id), at });
  const results = await Promise.all(Array.from({ length: 8 }, () => achievements.onActivity("holiday", event("same", "2026-12-18T00:00:00.000Z"))));
  assert.equal(results.filter((r) => r.counted).length, 1);
  await achievements.onActivity("holiday", event("same", "2026-12-27T00:00:00.000Z"));
  let v = await achievements.view("holiday", "paid"); assert.equal(v.completedWorkouts, 1); assert.equal(v.achievements[2].earnedAt, "2026-12-18T00:00:00.000Z");
  for (const [id, before, inside, end] of [
    ["winter-visitor", "2027-12-17T23:59:59.999Z", "2027-12-26T23:59:59.999Z", "2027-12-27T00:00:00.000Z"],
    ["midnight-mover", "2027-12-27T23:59:59.999Z", "2028-01-02T23:59:59.999Z", "2028-01-03T00:00:00.000Z"],
  ]) {
    for (const [at, earned] of [[before, false], [inside, true], [end, false]]) {
      await achievements.onActivity(at, event(at, at));
      assert.equal(Boolean((await achievements.view(at, "free")).achievements.find((a) => a.id === id).earnedAt), earned);
    }
  }
  assert.deepEqual(v.grandfathering, { status: "no_reliable_server_evidence" });
  await achievements.forget("holiday"); assert.equal((await achievements.view("holiday", "paid")).completedWorkouts, 0);
  assert.equal((await social.query("achievements#holiday", "")).length, 0);
}));

test("Seasonal awards use the first local completion date, including across New Year", async () => boundary(async ({ achievements, social, root, call }) => {
  const zone = "America/New_York";
  for (const [athlete, at, tz, themes] of [
    ["early", "2027-12-18T04:59:59.999Z", zone, []],
    ["east", "2027-12-17T15:00:00.000Z", "Asia/Tokyo", ["winter-holidays"]],
    ["last", "2027-12-27T04:59:59.999Z", zone, ["winter-holidays"]],
    ["gap", "2027-12-27T05:00:00.000Z", zone, []],
    ["start", "2027-12-27T15:00:00.000Z", "Asia/Tokyo", ["new-years"]],
    ["late", "2028-01-03T04:30:00.000Z", zone, ["new-years"]],
    ["after", "2028-01-03T05:30:00.000Z", zone, []],
    ["invalid", "2028-01-02T23:59:59.999Z", "bad/zone", ["new-years"]],
  ]) {
    const event = { ...complete("stable"), at };
    assert.equal((await achievements.onActivity(athlete, event, tz)).counted, true);
    assert.equal((await achievements.onActivity(athlete, event, "UTC")).counted, false);
    const fresh = createAchievements({ social: createLocalSocialStore({ root }) });
    assert.deepEqual((await fresh.view(athlete, "free")).earnedThemeIds, themes, athlete);
  }
  await social.putIfAbsent("achievements#legacy", "completion#old", { at: "2027-12-18T00:01:00.000Z" });
  assert.deepEqual((await achievements.view("legacy", "paid")).earnedThemeIds, ["winter-holidays"]);
  const response = await call("POST", "free", complete("local"), "/v1/activity?tz=Pacific%2FKiritimati");
  assert.equal(response.status, 201);
  const [row] = await social.query("achievements#a", "completion#");
  assert.equal(row.localDate, new Date(Date.parse(row.at) + 14 * 3600000).toISOString().slice(0, 10));
}));

test("GET without tz includes both recurring dates and the current or next UTC display range", async () => {
  let now = Date.parse("2028-01-02T23:59:59.999Z");
  await boundary(async ({ call }) => {
    const view = (await call("GET", "free")).body;
    assert.deepEqual(view.achievements.find(a => a.id === "winter-visitor").window, {
      fromDate: "12-18", toDate: "12-26", from: "2028-12-18T00:00:00.000Z", to: "2028-12-27T00:00:00.000Z",
    });
    assert.deepEqual(view.achievements.find(a => a.id === "midnight-mover").window, {
      fromDate: "12-28", toDate: "01-02", from: "2027-12-28T00:00:00.000Z", to: "2028-01-03T00:00:00.000Z",
    });
    now += 1;
    const next = (await call("GET", "free")).body;
    assert.equal(next.achievements.find(a => a.id === "midnight-mover").window.from, "2028-12-28T00:00:00.000Z");
  }, () => now);
});

test("both Friends-only resets retain awards; actual under13 account-removal path clears them", async () => boundary(async ({ call, removed }) => {
  assert.equal((await call("PUT", "free", { month: 1, year: 1990 }, "/v1/me/age")).status, 200);
  assert.equal((await call("POST", "free", complete("retained"))).status, 201);
  assert.equal((await call("DELETE", "free", undefined, "/v1/friends/me")).status, 200);
  assert.equal((await call("GET", "free")).body.completedWorkouts, 1);
  assert.equal((await call("DELETE", "admin", { reason: "synthetic moderation reset" }, "/v1/admin/athletes/a/social")).status, 200);
  assert.equal((await call("GET", "free")).body.completedWorkouts, 1, "social moderation must not remove account rewards");
  assert.deepEqual(removed, []);
  const year = new Date().getUTCFullYear();
  assert.equal((await call("PUT", "free", { month: 1, year: year - 5 }, "/v1/me/age")).status, 200);
  assert.deepEqual(removed, ["a"]);
  assert.equal((await call("GET", "free")).body.completedWorkouts, 0);
}));
