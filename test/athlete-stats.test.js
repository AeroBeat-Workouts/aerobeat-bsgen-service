// @ts-check
// Account "Your Progress": GET /v1/me/stats over real HTTP with the local store fakes.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createAchievements } from "../src/domain/achievements.js";
import { createAccounts } from "../src/domain/accounts.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createPlaylists } from "../src/domain/playlists.js";
import { athleteStats } from "../src/domain/athlete-stats.js";
import { createLocalActivityStore, createLocalPlaylistStore, createLocalSettingsStore, createLocalSocialStore } from "../src/local/settings-picks.js";

suite("athlete stats (Your Progress)");

// Sunday 2026-12-27 18:00 UTC = 10:00 Los Angeles, 2026-W52.
const NOW = Date.parse("2026-12-27T18:00:00Z");

async function boundary(run, { clock = NOW, extra = {} } = {}) {
  const root = await mkdtemp(join(tmpdir(), "athlete-stats-"));
  const social = createLocalSocialStore({ root });
  const settings = createLocalSettingsStore({ root });
  const activity = createLocalActivityStore({ root });
  const store = createLocalPlaylistStore({ root });
  const playlists = createPlaylists({ store, settings, now: () => clock });
  const achievements = createAchievements({ social, now: () => clock });
  const identities = { free: { subject: "a", tier: "free", verified: true }, paid: { subject: "a", tier: "paid", verified: true },
    other: { subject: "b", tier: "free", verified: true }, admin: { subject: "admin-token", tier: "admin", verified: true } };
  const api = createApi({ pipeline: /** @type {any} */ ({}), activity, achievements, playlists, settings, now: () => clock,
    resolveIdentity: async (token) => identities[token] ?? null, ...extra });
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const out = await api.handle({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: /** @type {any} */ (req.headers) });
    res.writeHead(out.status, { "content-type": "application/json", ...out.headers }); res.end(JSON.stringify(out.body));
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
    const get = async (token, query = "?tz=UTC", path = "/v1/me/stats") => {
      const r = await fetch(origin + path + query, { headers: token ? { authorization: `Bearer ${token}` } : {} });
      return { status: r.status, cache: r.headers.get("cache-control"), body: await r.json() };
    };
    // Stored events carry a server time; insert directly to place them in history.
    let n = 0;
    const add = (athleteId, at, e) => activity.add({ athleteId, at, id: `${at}#${n++}`, schema: 3, ...e });
    await run({ get, add, store, activity, root });
  } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); await rm(root, { recursive: true, force: true }); }
}

const song = (song, extra = {}) => ({ kind: "song_play", song, completed: true, partial: false, context: "workout", ...extra });
const workout = (playlist, completionId, extra = {}) => ({ kind: "playlist_play", playlist, completed: true, partial: false, context: "workout", completionId, ...extra });

test("empty athlete: nulls, zero counts, zero-filled weeks, private no-store", async () => boundary(async ({ get }) => {
  const r = await get("free");
  assert.equal(r.status, 200);
  assert.equal(r.cache, "private, no-store");
  assert.equal(r.body.totalWorkoutMinutes, null);
  assert.equal(r.body.workoutsCompleted, 0);
  assert.equal(r.body.currentStreakDays, 0);
  assert.equal(r.body.bestStreakDays, 0);
  assert.equal(r.body.favoritePlaylist, null);
  assert.equal(r.body.topGenre, null);
  assert.equal(r.body.weeklyMinutes.length, 12);
  assert.deepEqual(r.body.weeklyMinutes.at(-1), { week: "2026-W52", minutes: 0 });
  assert.deepEqual(r.body.weeklyMinutes[0], { week: "2026-W41", minutes: 0 });
  assert.ok(r.body.weeklyMinutes.every((w) => w.minutes === 0));
}));

test("minutes match /v1/me lifetime totals; retries dedupe by completionId", async () => boundary(async ({ get, add }) => {
  await add("a", "2026-12-21T12:00:00.000Z", song("beatsaver:1a", { durationSec: 120, completionId: "s1" }));
  await add("a", "2026-12-21T12:00:05.000Z", song("beatsaver:1a", { durationSec: 120, completionId: "s1" })); // retry
  await add("a", "2026-12-22T12:00:00.000Z", song("beatsaver:2b", { durationSec: 60 })); // legacy: no ID
  await add("a", "2026-12-22T12:05:00.000Z", song("beatsaver:2b", { durationSec: 999, context: "preview" }));
  await add("a", "2026-12-22T12:06:00.000Z", workout("daily-1", "w1", { durationSec: 999 })); // summary not counted in minutes
  await add("a", "2026-12-22T12:06:01.000Z", workout("daily-1", "w1", { durationSec: 999 })); // retry: one workout
  await add("a", "2026-12-23T12:00:00.000Z", workout("beatsaver:2b", "w2")); // one-song workout
  await add("a", "2026-12-23T12:00:00.000Z", workout("daily-1", "w3", { context: "replay" }));
  await add("a", "2026-12-23T12:00:00.000Z", workout("daily-1", "w4", { partial: true }));
  const stats = (await get("free")).body;
  const me = (await get("free", "?tz=UTC", "/v1/me")).body;
  assert.equal(stats.totalWorkoutMinutes, 3);
  assert.equal(stats.totalWorkoutMinutes, me.progress.lifetimeWorkoutMinutes);
  assert.equal(stats.workoutsCompleted, 2);
  assert.deepEqual(stats.weeklyMinutes.at(-1), { week: "2026-W52", minutes: 3 });
}));

test("streaks use the athlete's local days: Los Angeles vs UTC", async () => boundary(async ({ get, add }) => {
  // 2026-12-26 03:00Z is Dec 25 evening in Los Angeles; 2026-12-26 20:00Z is Dec 26 in both.
  await add("a", "2026-12-26T03:00:00.000Z", song("beatsaver:1a", { durationSec: 60 }));
  await add("a", "2026-12-26T20:00:00.000Z", song("beatsaver:1a", { durationSec: 60 }));
  const la = (await get("free", "?tz=America%2FLos_Angeles")).body;
  const utc = (await get("free", "?tz=UTC")).body;
  assert.equal(la.currentStreakDays, 2);
  assert.equal(la.bestStreakDays, 2);
  assert.equal(utc.currentStreakDays, 1, "both plays are Dec 26 in UTC; alive through yesterday");
  assert.equal(utc.bestStreakDays, 1);
}));

test("current streak alive if today or yesterday has a workout; best is all-time", async () => {
  const day = (d) => `2026-${d}T15:00:00.000Z`;
  const ev = (at, e) => ({ athleteId: "a", at, id: at, schema: 3, ...e });
  const old = ["03-01", "03-02", "03-03", "03-04", "03-05"].map((d) => ev(day(d), song("beatsaver:1a")));
  const run = async (events, now) => athleteStats({ events, timeZone: "UTC", now: Date.parse(now) });
  const yesterday = await run([...old, ev(day("12-25"), song("beatsaver:1a")), ev(day("12-26"), song("beatsaver:1a"))], "2026-12-27T18:00:00Z");
  assert.deepEqual([yesterday.currentStreakDays, yesterday.bestStreakDays], [2, 5]);
  const broken = await run([...old, ev(day("12-25"), song("beatsaver:1a"))], "2026-12-27T18:00:00Z");
  assert.deepEqual([broken.currentStreakDays, broken.bestStreakDays], [0, 5]);
  // Completed playlist workouts also mark the day; partial, abandoned and preview plays do not.
  const mixed = await run([ev(day("12-26"), workout("daily-1", "w1")), ev(day("12-27"), song("beatsaver:1a", { completed: false, partial: true })),
    ev(day("12-25"), song("beatsaver:1a", { context: "preview" }))], "2026-12-27T18:00:00Z");
  assert.deepEqual([mixed.currentStreakDays, mixed.bestStreakDays, mixed.workoutsCompleted], [1, 1, 1]);
  // Events after now (clock skew) are ignored.
  const future = await run([ev("2026-12-29T00:00:00.000Z", song("beatsaver:1a"))], "2026-12-27T18:00:00Z");
  assert.equal(future.bestStreakDays, 0);
});

test("favorite playlist: most completed plays, released title, single-song and private workouts excluded", async () => boundary(async ({ get, add, store }) => {
  assert.equal((await get("free")).body.favoritePlaylist, null);
  await store.put({ id: "winter", title: "Winter Nights", status: "scheduled", date: "2026-12-01", songs: [], log: [] });
  await store.put({ id: "future", title: "Unreleased Secret", status: "scheduled", date: "2027-02-01", songs: [], log: [] });
  for (const id of ["w1", "w2"]) await add("a", "2026-12-20T12:00:00.000Z", workout("winter", id));
  await add("a", "2026-12-20T12:00:00.000Z", workout("winter", "w2")); // retry
  for (const id of ["s1", "s2", "s3"]) await add("a", "2026-12-20T12:00:00.000Z", workout("beatsaver:1a", id));
  await add("a", "2026-12-20T12:00:00.000Z", workout("winter", "x1", { partial: true }));
  await add("b", "2026-12-20T12:00:00.000Z", workout("future", "b1"));
  await add("b", "2026-12-20T12:00:00.000Z", workout("future", "b2"));
  await add("b", "2026-12-20T12:00:00.000Z", workout("future", "b3"));
  assert.deepEqual((await get("free")).body.favoritePlaylist, { id: "winter", title: "Winter Nights", plays: 2 });
  // Only the caller's data; an unreleased playlist's title is not exposed.
  assert.deepEqual((await get("other")).body.favoritePlaylist, { id: "future", title: null, plays: 3 });
  // A private My Music playlist has no public title here.
  for (const id of ["m1", "m2", "m3"]) await add("a", "2026-12-21T12:00:00.000Z", workout("0123456789abcdef0123456789abcdef", id));
  assert.deepEqual((await get("free")).body.favoritePlaylist, { id: "0123456789abcdef0123456789abcdef", title: null, plays: 3 });
}));

test("favorite playlist removed after a copyright notice keeps the title other endpoints show", async () => boundary(async ({ get, add, store }) => {
  await store.put({ id: "gone", title: "Removed Mix", status: "removed", date: "2026-12-01", removed: { previousStatus: "scheduled", at: "2026-12-10T00:00:00Z" }, songs: [], log: [] });
  await add("a", "2026-12-20T12:00:00.000Z", workout("gone", "w1"));
  assert.deepEqual((await get("free")).body.favoritePlaylist, { id: "gone", title: "Removed Mix", plays: 1 });
  const all = (await get("free", "", "/v1/playlists")).body.playlists;
  assert.equal(all.find((p) => p.id === "gone")?.title, "Removed Mix");
}));

test("top genre counts cached BeatSaver genre tags only, never style tags", async () => boundary(async ({ get, add, activity }) => {
  let calls = 0;
  const getSongInfo = activity.getSongInfo;
  activity.getSongInfo = async (s) => { calls++; return getSongInfo(s); };
  await activity.putSongInfo("beatsaver:1a", { tags: ["fitness", "dance-style", "pop"] });
  await activity.putSongInfo("beatsaver:2b", { tags: ["fitness", "electronic", "ai"] });
  await activity.putSongInfo("beatsaver:3c", { tags: ["tech", "speed"] });
  await add("a", "2026-12-20T12:00:00.000Z", song("beatsaver:1a", { completionId: "p1" }));
  await add("a", "2026-12-20T12:00:01.000Z", song("beatsaver:1a", { completionId: "p1" })); // retry
  for (const id of ["e1", "e2"]) await add("a", "2026-12-20T12:00:00.000Z", song("beatsaver:2b", { completionId: id }));
  for (const id of ["t1", "t2", "t3"]) await add("a", "2026-12-20T12:00:00.000Z", song("beatsaver:3c", { completionId: id }));
  await add("a", "2026-12-20T12:00:00.000Z", song("beatsaver:4d")); // no cached metadata
  for (const id of ["v1", "v2", "v3"]) await add("a", "2026-12-20T12:00:00.000Z", song("beatsaver:1a", { completionId: id, context: "preview" }));
  assert.deepEqual((await get("free")).body.topGenre, { tag: "electronic", name: "Electronic", plays: 2 });
  assert.equal(calls, 4, "one cached lookup per distinct played song");
  // Only style tags: null.
  await add("b", "2026-12-20T12:00:00.000Z", song("beatsaver:3c"));
  assert.equal((await get("other")).body.topGenre, null);
}));

test("top genre makes no provider calls on this route", async () => {
  let fetched = 0;
  await boundary(async ({ get, add, activity }) => {
    await add("a", "2026-12-20T12:00:00.000Z", song("beatsaver:9f"));
    await activity.putSongInfo("beatsaver:8e", { tags: ["rock"] });
    await add("a", "2026-12-20T12:00:00.000Z", song("beatsaver:8e"));
    assert.deepEqual((await get("free")).body.topGenre, { tag: "rock", name: "Rock", plays: 1 });
  }, { extra: { fetchSongInfo: async () => { fetched++; return { tags: ["pop"] }; } } });
  assert.equal(fetched, 0);
});

test("weekly minutes: ISO weeks in the athlete's zone, oldest first; weeks param validated", async () => boundary(async ({ get, add }) => {
  // Monday 2026-12-21 05:00Z is still Sunday Dec 20 (W51) in Los Angeles, Monday (W52) in UTC.
  await add("a", "2026-12-21T05:00:00.000Z", song("beatsaver:1a", { durationSec: 600 }));
  await add("a", "2026-01-01T12:00:00.000Z", song("beatsaver:1a", { durationSec: 6000 })); // outside the window
  const utc = (await get("free", "?tz=UTC&weeks=2")).body.weeklyMinutes;
  assert.deepEqual(utc, [{ week: "2026-W51", minutes: 0 }, { week: "2026-W52", minutes: 10 }]);
  const la = (await get("free", "?tz=America%2FLos_Angeles&weeks=2")).body.weeklyMinutes;
  assert.deepEqual(la, [{ week: "2026-W51", minutes: 10 }, { week: "2026-W52", minutes: 0 }]);
  assert.equal((await get("free", "?tz=UTC&weeks=26")).body.weeklyMinutes.length, 26);
  assert.equal((await get("free", "?tz=UTC&weeks=26")).body.weeklyMinutes[0].week, "2026-W27");
  assert.equal((await get("free", "")).body.weeklyMinutes.length, 12, "default 12 weeks, default zone UTC");
  for (const bad of ["0", "27", "-1", "2.5", "abc", "", "100"]) {
    const r = await get("free", `?tz=UTC&weeks=${bad}`);
    assert.equal(r.status, 400, `weeks=${bad}`);
    assert.equal(r.body.code, "invalid_request");
  }
  const tz = await get("free", "?tz=Not%2FAZone");
  assert.equal(tz.status, 400);
  assert.equal(tz.body.code, "invalid_request");
}));

test("ISO week year boundary: 2027-01-01 is in 2026-W53", async () => {
  const r = await athleteStats({ events: [{ athleteId: "a", at: "2027-01-01T12:00:00.000Z", id: "x", schema: 3, ...song("beatsaver:1a", { durationSec: 90 }) }],
    timeZone: "UTC", now: Date.parse("2027-01-04T12:00:00Z"), weeks: 2 });
  assert.deepEqual(r.weeklyMinutes, [{ week: "2026-W53", minutes: 1.5 }, { week: "2027-W01", minutes: 0 }]);
});

test("sign-in required: anonymous, admin token and deleting accounts are unauthenticated; free tier not gated", async () => boundary(async ({ get, add }) => {
  await add("a", "2026-12-27T12:00:00.000Z", song("beatsaver:1a", { durationSec: 60 }));
  for (const token of [null, "admin", "unknown"]) {
    const r = await get(token);
    assert.equal(r.status, 401, String(token));
    assert.equal(r.body.code, "unauthenticated");
  }
  for (const token of ["free", "paid"]) assert.equal((await get(token)).body.totalWorkoutMinutes, 1);
}));

test("a pending account removal is refused through real account resolution", async () => {
  const root = await mkdtemp(join(tmpdir(), "athlete-stats-accounts-"));
  try {
    const athletes = createLocalAthleteStore({ root });
    const { resolveIdentity } = createAccounts({ athletes, adminToken: "admin-secret",
      identity: async (token) => (token === "id-token" ? { identity: "test:x", email: "x@example.test", emailVerified: true } : null) });
    await boundary(async ({ get }) => {
      assert.equal((await get("id-token")).status, 200);
      assert.equal((await get("admin-secret")).status, 401);
      const me = await athletes.findByIdentity("test:x");
      await athletes.prepareRemoval(me.athleteId);
      const r = await get("id-token");
      assert.equal(r.status, 401);
      assert.equal(r.body.code, "unauthenticated");
    }, { extra: { resolveIdentity } });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("stats is not Pro-gated while the existing trends route stays Pro-only", async () => {
  const friendActivity = /** @type {any} */ ({ trends: async () => ({ weeks: [] }) });
  await boundary(async ({ get }) => {
    assert.equal((await get("free")).status, 200);
    assert.equal((await get("free", "", "/v1/me/trends")).status, 403);
    assert.equal((await get("paid", "", "/v1/me/trends")).status, 200);
  }, { extra: { friendActivity } });
});

test("copyright-terminated accounts are refused like /v1/me", async () => {
  const dmca = /** @type {any} */ ({ accountStatus: async (a) => ({ terminated: a === "a" }) });
  await boundary(async ({ get }) => {
    for (const path of ["/v1/me/stats", "/v1/me"]) {
      const r = await get("free", "?tz=UTC", path);
      assert.equal(r.status, 403, path);
      assert.equal(r.body.code, "forbidden_tier");
    }
    assert.equal((await get("other")).status, 200);
  }, { extra: { dmca } });
});
