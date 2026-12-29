// @ts-check
// Workout history removal (aerobeat-web-ui-bfbg.50): leaderboards, Friends summary and the
// removed-run tombstone follow DELETE /v1/me/history/<id>.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createLeaderboard } from "../src/domain/leaderboard.js";
import { createFriendActivity, rebuildFriendSummary, applyEvent, workoutId } from "../src/domain/friend-activity.js";
import { createAchievements } from "../src/domain/achievements.js";
import { createLocalActivityStore, createLocalSocialStore } from "../src/local/settings-picks.js";

suite("workout history removal: boards, Friends, tombstone");

/** @param {(h: any) => Promise<void>} check */
async function fixture(check) {
  const root = await mkdtemp(join(tmpdir(), "history-boards-"));
  try {
    let clock = Date.parse("2026-12-17T15:00:00.000Z");
    const now = () => clock;
    const social = createLocalSocialStore({ root }), activity = createLocalActivityStore({ root });
    const playlists = { today: async () => "2026-12-17", get: async (/** @type {string} */ id) => ({ status: "scheduled",
      date: "2026-12-17", songs: [{ mapId: "abc", seconds: 100 }, { id: "def", seconds: 100 }], id }) };
    const leaderboard = createLeaderboard({ social, athletes: { get: async () => ({}) }, playlists, now });
    const friendActivity = createFriendActivity({ social: /** @type {any} */ (social), now });
    const achievements = createAchievements({ social, now });
    const { handle } = createApi({ pipeline: /** @type {any} */ ({}), leaderboard, friendActivity, achievements, activity, now,
      resolveIdentity: async (/** @type {string} */ id) => (id ? /** @type {any} */ ({ subject: id, tier: "paid", verified: true, roles: [], prefs: {} }) : null) });
    const call = (/** @type {string} */ method, /** @type {string} */ path, /** @type {string|null} */ id, /** @type {any} */ body, /** @type {any} */ query) =>
      handle({ method, path: `/v1/${path}`, body, query, headers: id ? { authorization: `Bearer ${id}` } : {} }).then((/** @type {any} */ r) => r);
    const post = async (/** @type {string} */ id, /** @type {any} */ body) => { clock += 60_000; const r = await call("POST", "activity", id, body); assert.equal(r.status, 201); return r; };
    const remove = async (/** @type {string} */ id, /** @type {string} */ run) => { const r = await call("DELETE", `me/history/${encodeURIComponent(run)}`, id); assert.equal(r.status, 200); return r.body; };
    const join = async (/** @type {string} */ id) => {
      await social.putProfile(id, { enabled: true, ageBand: "adult", handle: `Sky_${id}`, number: "1234", share: { bests: true, week: true, workouts: true } });
      assert.equal((await call("PUT", "me/leaderboard", id, { enabled: true })).status, 200);
    };
    await check({ social, activity, call, post, remove, join, now });
  } finally { await rm(root, { recursive: true, force: true }); }
}

const song = (/** @type {string} */ completionId, /** @type {number} */ points, /** @type {any} */ extra = {}) => ({ kind: "song_play", song: "beatsaver:570", completed: true,
  partial: false, context: "workout", completionId, durationSec: 120, score: { points }, leaderboard: { id: "570" }, ...extra });
const playlistRun = (/** @type {string} */ completionId, /** @type {number} */ points) => ({ kind: "playlist_play", playlist: "daily", completionId, context: "workout",
  durationSec: 200, completed: true, partial: false, score: { points }, leaderboard: { mode: "flow", difficulty: "auto", provider: "aerobeat,beatsaver",
    songs: [{ id: "abc", difficulty: 2, points }, { id: "def", difficulty: 3, points: 0 }] } });
const query = { mode: "flow", difficulty: "auto", provider: "aerobeat,beatsaver" };

test("song boards: best, latest and global are rebuilt from the athlete's remaining runs, then removed", () => fixture(async ({ social, post, remove, join, call }) => {
  await join("a"); await join("b");
  await post("a", song("s1", 100, { score: { points: 100, grade: "S", accuracy: 99 } }));
  await post("a", song("s2", 50, { score: { points: 50, grade: "B", accuracy: 80 } }));
  await post("a", song("s3", 70));
  await post("b", song("b1", 999));
  const row = (/** @type {string} */ sk) => social.get("song#570", sk);
  assert.equal((await row("best#a")).points, 100);
  await remove("a", "s1");
  const best = await row("best#a");
  assert.equal(best.points, 70, "next best remaining run");
  assert.equal(best.grade, undefined, "details come from the winning run, not the removed one");
  assert.equal((await row("global#a")).points, 70);
  assert.equal((await row("latest#a")).points, 70, "latest was not the removed run: unchanged");
  await remove("a", "s3");
  assert.deepEqual([(await row("best#a")).points, (await row("latest#a")).points, (await row("global#a")).points], [50, 50, 50]);
  assert.equal((await row("best#a")).grade, "B");
  await remove("a", "s2");
  for (const sk of ["best#a", "latest#a", "global#a"]) assert.equal(await row(sk), null, `${sk} gone with the last run`);
  assert.deepEqual(await social.listFinishes("song", "a"), [], "finish rows removed");
  assert.equal((await row("best#b")).points, 999, "other athletes untouched");
  const global = await call("GET", "leaderboards/songs/570", "a", null, { audience: "global" });
  assert.deepEqual(global.body.rows.map((/** @type {any} */ r) => r.points), [999]);
}));

test("playlist global board: the removed finish goes and the best is rebuilt from the same epoch", () => fixture(async ({ social, post, remove, join, call }) => {
  await join("a"); await join("b");
  await post("a", playlistRun("p1", 500));
  await post("a", playlistRun("p2", 200));
  await post("b", playlistRun("q1", 300));
  const top = async () => (await call("GET", "leaderboards/daily", null, null, query)).body.rows.map((/** @type {any} */ r) => r.points);
  assert.deepEqual(await top(), [500, 300]);
  await remove("a", "p1");
  assert.deepEqual(await top(), [300, 200]);
  assert.deepEqual((await social.listFinishes("global", "a")).map((/** @type {any} */ f) => f.completionId), ["p2"]);
  await remove("a", "p2");
  assert.deepEqual(await top(), [300]);
  assert.deepEqual(await social.listFinishes("global", "a"), []);
  assert.equal((await social.query("global#daily#flow#auto#aerobeat,beatsaver", "best#a#")).length, 0, "no best left");
}));

test("radio station boards drop only this athlete's play rows of the removed run", () => fixture(async ({ social }) => {
  const leaderboard = createLeaderboard({ social, athletes: { get: async () => ({}) }, playlists: {} });
  await social.putIfAbsent("station#lofi", "play#a#radio:lofi:2026-12-17:3", { athleteId: "a", durationSec: 60 });
  await social.putIfAbsent("station#lofi", "play#a#radio:lofi:2026-12-17:4", { athleteId: "a", durationSec: 60 });
  await social.putIfAbsent("station#lofi", "play#b#radio:lofi:2026-12-17:3", { athleteId: "b", durationSec: 60 });
  await leaderboard.forgetRun("a", [{ kind: "song_play", context: "radio", stationId: "lofi", completionId: "radio:lofi:2026-12-17:3" }], []);
  assert.deepEqual((await social.query("station#lofi", "play#")).map((/** @type {any} */ r) => r.sk).sort(), ["play#a#radio:lofi:2026-12-17:4", "play#b#radio:lofi:2026-12-17:3"]);
}));

test("older finish rows without stored data: rebuild from remaining song events, never invent an epoch", () => fixture(async ({ social, post, remove, join }) => {
  await join("a");
  await post("a", song("new", 100));
  // A pre-bfbg.50 finish: its row has only the id; its own song_play event is still stored.
  await post("a", song("old", 60, { leaderboard: undefined }));
  await social.put("song-finish#a", "run#old", {});
  await remove("a", "new");
  const best = await social.get("song#570", "best#a");
  assert.equal(best.points, 60, "best refilled from the older run's event");
  assert.equal(best.epoch, null, "its sharing epoch was never stored");
  assert.equal(await social.get("song#570", "global#a"), null, "so Global is not refilled");
}));

test("Friends summary is rebuilt from the remaining events and reactions on the removed workout go", () => fixture(async ({ social, activity, post, remove, join }) => {
  await join("a");
  await post("a", song("s1", 100));
  await post("a", song("s2", 50));
  await post("a", playlistRun("p1", 400));
  const events = await activity.recent("a", "0");
  const s1 = events.find((/** @type {any} */ e) => e.completionId === "s1");
  await social.put("ath#a", `react#${workoutId(s1.id)}#b`, { emoji: "fire" });
  const keep = events.find((/** @type {any} */ e) => e.completionId === "s2");
  await social.put("ath#a", `react#${workoutId(keep.id)}#b`, { emoji: "heart" });
  const before = await social.get("ath#a", "summary");
  assert.equal(before.recent.length, 3);
  await remove("a", "s1");
  await remove("a", "p1");
  const after = await social.get("ath#a", "summary");
  assert.deepEqual(after, rebuildFriendSummary(await activity.recent("a", "0")), "same fold as onActivity over what remains");
  assert.deepEqual(after.recent.map((/** @type {any} */ r) => r.points), [50]);
  assert.deepEqual(after.bests, {}, "playlist best removed with its only run");
  assert.equal(Object.values(after.weeks)[0].minutes, 2);
  assert.deepEqual((await social.query("ath#a", "react#")).map((/** @type {any} */ r) => r.emoji), ["heart"]);
}));

test("rebuildFriendSummary equals folding the same events one by one, in time order", () => {
  const ev = (/** @type {number} */ min, /** @type {any} */ x) => ({ id: `2026-12-0${min}T10:00:00.000Z#x`, at: `2026-12-0${min}T10:00:00.000Z`, durationSec: 60, completed: true, ...x });
  const list = [ev(1, { kind: "song_play", song: "beatsaver:1", score: { points: 5 } }), ev(2, { kind: "song_play", song: "beatsaver:2" }),
    ev(3, { kind: "playlist_play", playlist: "daily", partial: false, score: { points: 9 } }), ev(4, { kind: "capture" })];
  assert.deepEqual(rebuildFriendSummary([...list].reverse()), list.reduce((s, e) => applyEvent(s, e), null));
  assert.equal(rebuildFriendSummary([]).streakDays, 0);
});

test("tombstone: a later post of the removed completionId returns 201 and credits nothing", () => fixture(async ({ social, activity, post, remove, join, call }) => {
  await join("a");
  await post("a", song("run-1", 300));
  await post("a", playlistRun("run-1", 300));
  assert.equal((await social.query("achievements#a", "completion#")).length, 1);
  await remove("a", "run-1");
  const retry = await post("a", playlistRun("run-1", 300));
  assert.ok(retry.body.id, "accepted like any post");
  await post("a", song("run-1", 300));
  assert.deepEqual(await activity.recent("a", "0"), [], "no event stored");
  assert.equal((await social.query("achievements#a", "completion#")).length, 0, "no completion row");
  assert.equal((await social.query("achievements#a", "day#")).length, 0, "no day row");
  assert.equal(await social.get("song#570", "best#a"), null, "no song board row");
  assert.deepEqual((await call("GET", "leaderboards/daily", null, null, query)).body.rows, [], "no playlist board row");
  assert.equal(await social.get("ath#a", "summary").then((/** @type {any} */ s) => s.recent.length), 0, "no Friends feed item");
  // Other runs are unaffected, and an event without a completionId never needs a tombstone.
  await post("a", song("run-2", 10));
  await post("a", { ...song("x", 10), completionId: undefined });
  assert.equal((await activity.recent("a", "0")).length, 2);
}));

test("local stores: finish rows list/remove per athlete; tombstones per athlete and run, cleared with the account", () => fixture(async ({ social, activity }) => {
  await social.recordSong("song#570", "a", "s1", 40, "2026-12-01T00:00:00.000Z", "e", { grade: "A" });
  await social.recordGlobal("global#daily#x", "a", "p1", 90, "e");
  await social.recordGlobal("global#daily#x", "b", "p1", 70, "e");
  assert.deepEqual(await social.listFinishes("song", "a"), [{ board: "song#570", points: 40, achievedAt: "2026-12-01T00:00:00.000Z", epoch: "e", grade: "A", completionId: "s1" }]);
  assert.deepEqual(await social.listFinishes("global", "a"), [{ board: "global#daily#x", points: 90, epoch: "e", completionId: "p1" }]);
  await social.removeFinish("song", "a", "s1");
  await social.removeFinish("global", "a", "p1");
  assert.deepEqual([await social.listFinishes("song", "a"), await social.listFinishes("global", "a")], [[], []]);
  assert.equal((await social.listFinishes("global", "b")).length, 1, "another athlete's same run id stays");
  await activity.forgetRunId("a", "r");
  assert.deepEqual([await activity.isRunForgotten("a", "r"), await activity.isRunForgotten("b", "r"), await activity.isRunForgotten("a", "q")], [true, false, false]);
  await activity.remove("a");
  assert.equal(await activity.isRunForgotten("a", "r"), false, "account deletion clears tombstones");
}));

test("runId: a 3-song run plus its playlist finish is one history row, and DELETE removes all 4 events", () => fixture(async ({ social, activity, post, remove, join, call }) => {
  await join("a");
  for (const [i, points] of [[1, 100], [2, 200], [3, 0]]) await post("a", song(`song-${i}`, points, { runId: "run-9", song: `beatsaver:57${i}`, leaderboard: { id: `57${i}` } }));
  await post("a", playlistRun("run-9", 300));
  await post("a", song("other", 5, { leaderboard: undefined }));
  assert.equal((await activity.recent("a", "0")).filter((/** @type {any} */ e) => e.runId === "run-9").length, 3, "runId stored on each song_play");
  const page = (await call("GET", "me/history", "a")).body;
  assert.deepEqual(page.items.map((/** @type {any} */ r) => [r.id, r.kind, r.songs.length]), [["other", "song", 1], ["run-9", "playlist", 3]]);
  assert.deepEqual((await social.listFinishes("song", "a")).map((/** @type {any} */ f) => f.completionId).sort(), ["song-1", "song-2", "song-3"], "each song keeps its own leaderboard finish");
  assert.equal((await remove("a", "run-9")).removed, 4);
  assert.deepEqual((await activity.recent("a", "0")).map((/** @type {any} */ e) => e.completionId), ["other"]);
  for (const id of ["571", "572", "573"]) assert.equal(await social.get(`song#${id}`, "best#a"), null, `song#${id} row removed`);
  assert.deepEqual(await social.listFinishes("song", "a"), []);
  assert.deepEqual(await social.listFinishes("global", "a"), []);
  // A late retry of one of the run's songs carries the run id: accepted, credits nothing.
  await post("a", song("song-1", 100, { runId: "run-9", song: "beatsaver:571", leaderboard: { id: "571" } }));
  assert.equal((await activity.recent("a", "0")).length, 1);
  assert.equal(await social.get("song#571", "best#a"), null);
}));

test("runId is validated like completionId and kept only on song_play", async () => {
  const { normalizeEvent } = await import("../src/domain/activity.js");
  const now = () => Date.parse("2026-12-01T00:00:00Z");
  assert.equal(normalizeEvent({ kind: "song_play", song: "beatsaver:1", runId: "r-1.x:y_z" }, "a", now).runId, "r-1.x:y_z");
  for (const runId of ["bad id!", "", 7, "x".repeat(129)]) assert.throws(() => normalizeEvent({ kind: "song_play", song: "beatsaver:1", runId }, "a", now), /runId/);
  assert.equal(normalizeEvent({ kind: "playlist_play", playlist: "daily", runId: "r" }, "a", now).runId, undefined, "the finish uses completionId");
});
