// @ts-check
// Workout history (aerobeat-web-ui-bfbg.50): run records, GET /v1/me/history, DELETE one run.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalActivityStore, createLocalPlaylistStore, createLocalRatingStore, createLocalSettingsStore, createLocalSocialStore } from "../src/local/settings-picks.js";
import { createPlaylists } from "../src/domain/playlists.js";
import { createAchievements } from "../src/domain/achievements.js";
import { createApi } from "../src/api/handler.js";
import { normalizeEvent } from "../src/domain/activity.js";
import { applyPlay, replayRatings } from "../src/domain/rating.js";
import { historyPage } from "../src/domain/workout-history.js";

async function harness(start = "2026-12-01T10:00:00.000Z", tz = undefined, withPlaylists = false) {
  const root = await mkdtemp(join(tmpdir(), "history-"));
  let clock = Date.parse(start);
  const playlistStore = withPlaylists ? createLocalPlaylistStore({ root }) : undefined;
  const playlists = playlistStore ? createPlaylists({ store: playlistStore, settings: createLocalSettingsStore({ root }), now: () => clock }) : undefined;
  const social = createLocalSocialStore({ root });
  const activity = createLocalActivityStore({ root }), ratings = createLocalRatingStore({ root });
  const who = { a: { subject: "a", tier: "free", verified: true }, b: { subject: "b", tier: "free", verified: true }, admin: { subject: "admin-token", tier: "admin", verified: true } };
  const api = createApi({ pipeline: /** @type {any} */ ({}), activity, ratings, playlists, social: undefined, achievements: createAchievements({ social, now: () => clock }),
    now: () => clock,
    resolveIdentity: async (t) => t && /** @type {any} */ (who)[t] ? { .../** @type {any} */ (who)[t], roles: [], prefs: {} } : null });
  const call = (/** @type {string} */ method, /** @type {string} */ path, /** @type {string | null} */ tok, /** @type {any} */ body, /** @type {any} */ query) =>
    api.handle({ method, path, query, headers: tok ? { authorization: `Bearer ${tok}` } : {}, body }).then((r) => /** @type {any} */ (r));
  const post = async (/** @type {any} */ body, tok = "a", stepMs = 60_000) => { clock += stepMs; return call("POST", "/v1/activity", tok, body, tz ? { tz } : undefined); };
  const history = (/** @type {any} */ query = {}, tok = "a") => call("GET", "/v1/me/history", tok, undefined, query);
  return { call, post, history, social, ratings, activity, playlistStore, setClock: (/** @type {string} */ iso) => { clock = Date.parse(iso); } };
}

const song = (/** @type {string} */ key, /** @type {any} */ extra = {}) => ({ kind: "song_play", song: key, completed: true, partial: false, context: "workout", mode: "flow", input: "webcam", durationSec: 180, ...extra });
const finish = (/** @type {string} */ completionId, /** @type {any} */ extra = {}) => ({ kind: "playlist_play", playlist: "daily-2026-12-01", completed: true, partial: false, context: "workout", completionId, ...extra });
const summary = (/** @type {any} */ extra = {}) => ({ title: "Morning Burn", mode: "boxing", input: "vr", grade: "A", accuracy: 91.5, feverKept: true, points: 12000, durationSec: 900, calories: 120,
  songs: [{ song: "beatsaver:AB1", title: "Neon Lights", artist: "Synth Kid", score: 6000, grade: "A", accuracy: 90, hits: 300, misses: 20 },
    { song: "beatsaver:ab2", title: "Slow Burn", artist: "Echo", score: 6000, grade: "S", accuracy: 93, hits: 310, misses: 8 }], ...extra });
const rated = (/** @type {number} */ s, /** @type {any} */ extra = {}) => song("beatsaver:1", { ratingKey: "flow-vr", durationSec: 200, sections: Array.from({ length: 12 }, () => ({ stars: 5, notes: 16, s })), ...extra });

suite("workout history");

test("run summary is stored on a finished playlist_play, bounded, and ignored elsewhere", () => {
  const now = () => Date.parse("2026-12-01T00:00:00Z");
  const e = /** @type {any} */ (normalizeEvent(finish("r1", { run: summary({ title: "x".repeat(300), mode: "dance", junk: 1, songs: [...summary().songs, { song: "not a key" }] }) }), "a", now));
  assert.equal(e.run.title.length, 200);
  assert.equal(e.run.mode, undefined, "unknown mode dropped");
  assert.equal(e.run.junk, undefined, "unknown fields ignored");
  assert.equal(e.run.songs.length, 2, "invalid song entries dropped");
  assert.equal(e.run.songs[0].song, "beatsaver:ab1", "song keys are canonical");
  assert.equal(normalizeEvent(finish("r1", { partial: true, completed: false, run: summary() }), "a", now).run, undefined, "only a completed run");
  assert.equal(normalizeEvent(finish("r1", { partial: true, run: summary() }), "a", now).run?.grade, "A", "a completed partial run keeps its summary (jc61)");
  assert.equal(normalizeEvent(song("beatsaver:1", { run: summary() }), "a", now).run, undefined, "not on song_play");
  assert.equal(normalizeEvent(song("beatsaver:1", { completionId: "r1" }), "a", now).completionId, "r1", "song_play keeps its run id");
  assert.throws(() => normalizeEvent(song("beatsaver:1", { completionId: "bad id!" }), "a", now), /completionId/);
});

test("rows group by completionId, single songs stand alone, newest first, nulls not invented", async () => {
  const h = await harness();
  await h.post(song("beatsaver:ab1", { completionId: "run-1", score: { points: 6000, accuracy: 90, grade: "A" }, hits: 300 }));
  await h.post(song("beatsaver:ab2", { completionId: "run-1", score: { points: 6000, accuracy: 93, grade: "S" } }));
  await h.post(finish("run-1", { run: summary(), score: { points: 12000 } }));
  await h.post(song("beatsaver:c3", { score: { points: 4000 } }));
  await h.post(song("beatsaver:c3", { completed: false, partial: true }));
  await h.post({ kind: "playlist_play", playlist: "loose" });
  const r = await h.history();
  assert.equal(r.status, 200);
  assert.equal(r.headers["cache-control"], "private, no-store");
  const [partial, single, run] = r.body.items;
  assert.equal(r.body.items.length, 3, "one run row + one row per standalone song_play; no row for a bare playlist_play");
  assert.equal(r.body.nextCursor, null);
  assert.deepEqual([run.kind, run.id, run.title, run.mode, run.input, run.grade, run.accuracy, run.feverKept, run.points, run.durationSec, run.calories],
    ["playlist", "run-1", "Morning Burn", "boxing", "vr", "A", 91.5, true, 12000, 900, 120]);
  assert.deepEqual(run.songs.map((/** @type {any} */ s) => s.title), ["Neon Lights", "Slow Burn"]);
  assert.equal(single.kind, "song");
  assert.deepEqual([single.title, single.points, single.mode, single.input, single.durationSec, single.grade, single.accuracy, single.calories], [null, 4000, "flow", "webcam", 180, null, null, null]);
  assert.deepEqual(single.songs, [{ song: "beatsaver:c3", title: null, artist: null, score: 4000, grade: null, accuracy: null, hits: null, misses: null }]);
  assert.equal(partial.id.length > 10, true, "a single song row is keyed by its event id");
  assert.ok(r.body.items[0].at > r.body.items[1].at && r.body.items[1].at > r.body.items[2].at);
});

test("a run without a stored summary derives songs and totals from its events", async () => {
  const h = await harness();
  await h.post(song("beatsaver:ab1", { completionId: "run-x", score: { points: 100 }, calories: 10 }));
  await h.post(song("beatsaver:ab2", { completionId: "run-x", score: { points: 50 } }));
  await h.post(song("beatsaver:ab2", { completionId: "run-x", score: { points: 50 } }), "a", 1000);
  const [row] = (await h.history()).body.items;
  assert.deepEqual([row.id, row.kind, row.title, row.points, row.durationSec, row.calories, row.songs.length], ["run-x", "song", null, 150, 360, null, 2],
    "retried songs count once; a missing calorie value makes the total unknown");
});

test("cursor paging is stable: no skips, no repeats, also across equal timestamps", async () => {
  const h = await harness();
  for (let i = 0; i < 7; i++) await h.post(song(`beatsaver:${i + 10}`, { completionId: `r${i}` }), "a", i % 2 ? 0 : 60_000);
  const seen = []; let cursor; let pages = 0;
  do {
    const page = (await h.history({ limit: "3", ...(cursor ? { cursor } : {}) })).body;
    assert.ok(page.items.length <= 3);
    seen.push(...page.items.map((/** @type {any} */ x) => x.id)); cursor = page.nextCursor; pages++;
    // A new workout arriving between pages never shifts the remaining pages.
    if (pages === 1) await h.post(song("beatsaver:99", { completionId: "late" }));
  } while (cursor);
  assert.equal(pages, 3);
  assert.deepEqual([...seen].sort(), ["r0", "r1", "r2", "r3", "r4", "r5", "r6"]);
  assert.equal(new Set(seen).size, 7);
  assert.equal((await h.history({ limit: "500" })).body.items.length, 8, "limit is capped at 50, not rejected");
  for (const bad of [{ limit: "0" }, { limit: "x" }, { cursor: "!!" }, { from: "2026-13-40" }, { to: "yesterday" }]) assert.equal((await h.history(bad)).status, 400, JSON.stringify(bad));
});

test("q, from/to (inclusive days), mode, input and grade filter rows", async () => {
  const h = await harness();
  h.setClock("2026-12-01T23:00:00.000Z");
  await h.post(finish("run-1", { run: summary() }));
  h.setClock("2026-12-03T00:30:00.000Z");
  await h.post(song("beatsaver:feed", { mode: "flow", input: "webcam" }));
  h.setClock("2026-12-05T12:00:00.000Z");
  await h.post(finish("run-2", { run: summary({ title: "Evening Flow", mode: "flow", input: "webcam", grade: "S", songs: [{ song: "beatsaver:ab9", title: "Starlight" }] }) }));
  const ids = async (/** @type {any} */ q) => (await h.history(q)).body.items.map((/** @type {any} */ r) => r.id);
  assert.deepEqual(await ids({ q: "MORNING" }), ["run-1"], "run title, case-insensitive");
  assert.deepEqual(await ids({ q: "starl" }), ["run-2"], "song title");
  assert.deepEqual(await ids({ q: "beatsaver:fe" }), [(await h.history({ q: "feed" })).body.items[0].id], "song key");
  assert.equal((await ids({ q: "feed" })).length, 1);
  assert.deepEqual(await ids({ from: "2026-12-01", to: "2026-12-01" }), ["run-1"]);
  assert.equal((await ids({ from: "2026-12-02", to: "2026-12-04" })).length, 1);
  assert.deepEqual(await ids({ from: "2026-12-05" }), ["run-2"]);
  assert.deepEqual(await ids({ mode: "boxing" }), ["run-1"]);
  assert.equal((await ids({ input: "webcam" })).length, 2);
  assert.deepEqual(await ids({ grade: "S" }), ["run-2"]);
  assert.deepEqual(await ids({ mode: "flow", grade: "A" }), []);
});

test("history is signed-in only; admin-token and guests are refused; athletes are isolated", async () => {
  const h = await harness();
  await h.post(song("beatsaver:1", { completionId: "mine" }));
  assert.equal((await h.history({}, "admin")).status, 401);
  assert.equal((await h.call("GET", "/v1/me/history", null)).status, 401);
  assert.equal((await h.call("DELETE", "/v1/me/history/mine", "admin")).status, 401);
  assert.deepEqual((await h.history({}, "b")).body.items, []);
  const other = await h.call("DELETE", "/v1/me/history/mine", "b");
  assert.deepEqual([other.status, other.body.code], [404, "provider_not_found"], "another athlete's run is not found");
  assert.equal((await h.history()).body.items.length, 1);
});

test("delete removes the run: rating replays, stats and weekly goal drop, badges stay, repeat is 404", async () => {
  const h = await harness();
  for (let i = 0; i < 4; i++) await h.post(rated(1, { completionId: `good-${i}` }));
  await h.post(finish("good-0"));
  const good = (await h.call("GET", "/v1/rating", "a")).body.ratings["flow-vr"].R;
  h.setClock("2026-12-02T10:00:00.000Z");
  await h.post(rated(0.3, { completionId: "bad" }));
  await h.post(finish("bad", { run: summary() }));
  const lowered = (await h.call("GET", "/v1/rating", "a")).body.ratings["flow-vr"].R;
  assert.ok(lowered < good, "the poor run lowered R");
  const stats = async () => (await h.call("GET", "/v1/me/stats", "a", undefined, { tz: "UTC" })).body;
  const before = await stats();
  assert.equal(before.workoutsCompleted, 2);
  const view = async () => (await h.call("GET", "/v1/me/achievements", "a")).body;
  assert.equal((await view()).completedWorkouts, 2);
  await h.social.putIfAbsent("achievements#a", "level#10", { at: "2026-12-02T10:01:00.000Z" });
  const days = async () => (await h.social.query("achievements#a", "day#")).length;
  assert.equal(await days(), 2);

  const del = await h.call("DELETE", "/v1/me/history/bad", "a");
  assert.equal(del.status, 200);
  assert.equal(del.body.removed, 2, "the song and its playlist finish");
  assert.ok(Math.abs(del.body.rating.ratings["flow-vr"].R - good) < 1e-9, `R restored (${del.body.rating.ratings["flow-vr"].R} vs ${good})`);
  assert.equal((await h.call("GET", "/v1/rating", "a")).body.ratings["flow-vr"].R, del.body.rating.ratings["flow-vr"].R, "stored");
  const after = await stats();
  assert.equal(after.workoutsCompleted, before.workoutsCompleted - 1);
  assert.ok(after.totalWorkoutMinutes < before.totalWorkoutMinutes);
  assert.equal((await view()).completedWorkouts, 1, "completion# row removed");
  assert.equal(await days(), 1, "the run's day no longer marked");
  assert.ok(await h.social.get("achievements#a", "level#10"), "earned badges stay");
  assert.deepEqual((await h.history()).body.items.map((/** @type {any} */ r) => r.id), ["good-0", "good-3", "good-2", "good-1"], "a run sorts by its playlist finish");

  const again = await h.call("DELETE", "/v1/me/history/bad", "a");
  assert.deepEqual([again.status, again.body.code], [404, "provider_not_found"]);
  // A retried POST of the removed run answers 201 but is dropped by the tombstone.
  assert.equal((await h.post(finish("bad"))).status, 201);
  assert.equal((await view()).completedWorkouts, 1, "the tombstoned retry is not counted again");
});

test("deleting runs never takes back an earned achievement or theme", async () => {
  const h = await harness("2026-12-20T10:00:00.000Z");
  for (let i = 1; i <= 5; i++) await h.post(finish(`run-${i}`));
  const view = async () => (await h.call("GET", "/v1/me/achievements", "a")).body;
  const earned = async () => Object.fromEntries((await view()).achievements.filter((/** @type {any} */ x) => x.id in want).map((/** @type {any} */ x) => [x.id, x.earnedAt]));
  /** @type {Record<string, any>} */ const want = { "first-steps": null, aero: null, "winter-visitor": null };
  const before = await earned();
  assert.ok(before.aero && before["first-steps"] && before["winter-visitor"]);
  assert.deepEqual((await view()).earnedThemeIds.sort(), ["frutiger-aero", "winter-holidays"]);

  assert.equal((await h.call("DELETE", "/v1/me/history/run-5", "a")).status, 200, "the run that earned Aero");
  assert.deepEqual(await earned(), before, "Aero keeps its first earned time");
  assert.deepEqual((await view()).earnedThemeIds.sort(), ["frutiger-aero", "winter-holidays"], "and its theme");
  assert.equal((await view()).completedWorkouts, 4, "only the count drops");

  for (let i = 1; i <= 4; i++) assert.equal((await h.call("DELETE", `/v1/me/history/run-${i}`, "a")).status, 200);
  assert.deepEqual(await earned(), before, "First Steps and Winter Visitor stay after every run is gone");
  assert.deepEqual([(await view()).completedWorkouts, (await view()).earnedThemeIds.sort()], [0, ["frutiger-aero", "winter-holidays"]]);
  assert.equal((await h.social.get("achievements#a", "award#aero")).at, before.aero, "insert-only award rows");
});

test("deleting a single-song row keeps a day another play still marks; last rated run removes the rating", async () => {
  const h = await harness();
  await h.post(rated(1));
  await h.post(song("beatsaver:2"));
  const [plain, ratedRow] = (await h.history()).body.items;
  assert.equal((await h.call("DELETE", `/v1/me/history/${encodeURIComponent(ratedRow.id)}`, "a")).body.removed, 1);
  assert.equal((await h.social.query("achievements#a", "day#")).length, 1, "the other song still marks the day");
  assert.equal(await h.ratings.get("a"), null, "no rated play remains");
  const last = await h.call("DELETE", `/v1/me/history/${encodeURIComponent(plain.id)}`, "a");
  assert.deepEqual([last.status, last.body.rating.ratings["flow-vr"]], [200, null]);
  assert.equal((await h.social.query("achievements#a", "day#")).length, 0);
});

test("replayRatings: removing a near-zero or poor run restores the prior R; a claim is the starting point", () => {
  let t = Date.parse("2026-12-01T10:00:00Z");
  const ev = (/** @type {number} */ s) => { t += 60_000; return normalizeEvent(rated(s), "a", () => t); };
  const goods = [ev(1), ev(1), ev(0.9)], nearZero = ev(0.002), poor = ev(0.3);
  /** @type {any} */ let live = null;
  for (const e of [...goods, nearZero, poor]) live = applyPlay(live, e, { now: Date.parse(e.at), playSeconds30d: {} }).record;
  const prior = /** @type {any} */ (replayRatings(goods, t)).ratings["flow-vr"].R;
  assert.ok(live.ratings["flow-vr"].R < prior, "the poor run lowered R");
  assert.equal(/** @type {any} */ (replayRatings([...goods, poor], t)).ratings["flow-vr"].R, live.ratings["flow-vr"].R, "replay matches live application");
  assert.equal(/** @type {any} */ (replayRatings([...goods, nearZero], t)).ratings["flow-vr"].R, prior, "removing the poor run restores R");
  assert.equal(/** @type {any} */ (replayRatings(goods, t)).ratings["flow-vr"].R, prior, "removing the near-zero run too");
  assert.deepEqual(/** @type {any} */ (replayRatings(goods, t)).playSeconds30d, { "flow-vr": 600 });
  assert.equal(replayRatings([nearZero], t), null, "a near-zero song alone creates no rating");
  const seed = { "boxing-vr": { R: 5, sigma: 0.5, sections: 3, updatedAt: "2026-11-30T00:00:00.000Z" } };
  const claimed = /** @type {any} */ (replayRatings([], t, /** @type {any} */ ({ ratings: {}, playSeconds30d: {}, claimedAt: "2026-11-30T00:00:00.000Z", claimSeed: seed })));
  assert.equal(claimed.ratings["boxing-vr"].R, 5);
  assert.equal(claimed.claimedAt, "2026-11-30T00:00:00.000Z", "the claim cannot be repeated after a removal");
});

test("historyPage is a pure function over stored events", () => {
  const base = { athleteId: "a", kind: "song_play", song: "beatsaver:1", completed: true, partial: false };
  const events = [{ ...base, at: "2026-12-01T00:00:00.000Z", id: "2026-12-01T00:00:00.000Z#a" }, { ...base, at: "2026-12-01T00:00:00.000Z", id: "2026-12-01T00:00:00.000Z#b", context: "preview" },
    { ...base, at: "2026-12-02T00:00:00.000Z", id: "x", loadFailed: true }, { athleteId: "a", kind: "capture", at: "2026-12-03T00:00:00.000Z", id: "c" }];
  assert.deepEqual(historyPage(events).items.map((r) => r.id), ["2026-12-01T00:00:00.000Z#a"], "previews, failed loads and captures are not history");
});

test("a failure partway through DELETE leaves the run in place, so a retry completes it", async () => {
  const h = await harness();
  await h.post(rated(1, { completionId: "keep" }));
  await h.post(rated(0.3, { completionId: "drop" }));
  await h.post(finish("drop"));
  const put = h.ratings.put;
  h.ratings.put = async () => { throw new Error("synthetic storage failure"); };
  assert.equal((await h.call("DELETE", "/v1/me/history/drop", "a")).status, 500);
  assert.equal((await h.history()).body.items.length, 2, "events are removed last");
  h.ratings.put = put;
  const retry = await h.call("DELETE", "/v1/me/history/drop", "a");
  assert.deepEqual([retry.status, retry.body.removed], [200, 2]);
  assert.equal((await h.call("GET", "/v1/me/achievements", "a")).body.completedWorkouts, 0);
});

test("day rows follow the athlete's zone when DELETE passes the same tz as POST", async () => {
  const h = await harness("2026-12-02T03:00:00.000Z", "America/New_York");
  await h.post(song("beatsaver:1", { completionId: "late" }));   // Dec 1 evening in New York, Dec 2 in UTC
  h.setClock("2026-12-02T06:00:00.000Z");
  await h.post(song("beatsaver:2", { completionId: "early" }));  // Dec 2 01:00 in New York
  assert.equal((await h.social.query("achievements#a", "day#")).length, 2);
  // "early" shares a UTC day with "late" but not a New York day, so only the zone decides.
  await h.call("DELETE", "/v1/me/history/early", "a", undefined, { tz: "America/New_York" });
  const days = await h.social.query("achievements#a", "day#");
  assert.equal(days.length, 1, "New York Dec 2 removed; Dec 1 kept although it is the same UTC day");
  assert.ok(days[0].at.startsWith("2026-12-02T03"));
});

test("from/to refuse impossible calendar days", async () => {
  const h = await harness();
  assert.equal((await h.history({ from: "2026-02-31" })).status, 400);
  assert.equal((await h.history({ from: "2026-02-28" })).status, 200);
});

test("AR runs are recorded and filter by input=ar (aerobeat-web-ui-kp69)", async () => {
  const h = await harness();
  assert.equal((await h.post(song("beatsaver:a1", { input: "ar", completionId: "ar-run" }))).status, 201);
  assert.equal((await h.post(finish("ar-run", { run: summary({ input: "ar" }) }))).status, 201);
  await h.post(song("beatsaver:w1", { completionId: "cam-run" }));
  assert.equal((await h.post(song("beatsaver:x", { input: "hologram" }))).status, 400, "unknown inputs are still refused");
  const ids = async (/** @type {any} */ q) => (await h.history(q)).body.items.map((/** @type {any} */ r) => [r.id, r.input]);
  assert.deepEqual(await ids({ input: "ar" }), [["ar-run", "ar"]]);
  assert.deepEqual(await ids({ input: "webcam" }), [["cam-run", "webcam"]]);
});

test("rows without a summary are named from stored playlist titles and cached song info; unknown stays null (aerobeat-web-ui-7ok0)", async () => {
  const h = await harness("2026-12-20T10:00:00.000Z", undefined, true);
  const store = /** @type {any} */ (h.playlistStore);
  await store.put({ id: "winter", title: "Winter Nights", cover: "https://cdn.example/winter.webp", status: "scheduled", date: "2026-12-01", songs: [], log: [] });
  await store.put({ id: "future", title: "Unreleased Secret", status: "scheduled", date: "2027-02-01", songs: [], log: [] });
  await store.put({ id: "gone", title: "Removed Mix", cover: "https://cdn.example/gone.webp", status: "removed", date: "2026-12-01", removed: { previousStatus: "scheduled", at: "2026-12-10T00:00:00Z" }, songs: [], log: [] });
  await h.activity.putSongInfo("beatsaver:ab1", { title: "Neon Lights", artist: "Synth Kid", tags: ["pop"] });
  await h.activity.putSongInfo("beatsaver:c3", { title: "Solo Song", artist: "Lone" });
  await h.activity.putSongInfo("beatsaver:t1", { title: "Cached Title", artist: "Cached Artist" });
  // Playlist run without a stored summary (older client / partial run data).
  await h.post(song("beatsaver:ab1", { completionId: "run-w" }));
  await h.post(song("beatsaver:zz9", { completionId: "run-w" }));
  await h.post(finish("run-w", { playlist: "winter" }));
  // Unreleased playlist: its title must not leak.
  await h.post(song("beatsaver:ab1", { completionId: "run-f" }));
  await h.post(finish("run-f", { playlist: "future" }));
  // Removed after a copyright notice: title as on the public card, but no cover art.
  await h.post(song("beatsaver:ab1", { completionId: "run-g" }));
  await h.post(finish("run-g", { playlist: "gone" }));
  // Single song with cached info, and one with none.
  await h.post(song("beatsaver:c3"));
  await h.post(song("beatsaver:nope"));
  // A stored run summary keeps its own names; the cache never overwrites them.
  await h.post(song("beatsaver:t1", { completionId: "run-s" }));
  await h.post(finish("run-s", { playlist: "winter", run: summary({ title: "My Own Title", songs: [{ song: "beatsaver:t1", title: "Summary Song", artist: "Summary Artist" }] }) }));
  const rows = Object.fromEntries((await h.history()).body.items.map((/** @type {any} */ r) => [r.songs[0].song === "beatsaver:nope" ? "unknown" : r.songs[0].song === "beatsaver:c3" ? "single" : r.id, r]));
  assert.deepEqual([rows["run-w"].kind, rows["run-w"].title, rows["run-w"].cover], ["playlist", "Winter Nights", "https://cdn.example/winter.webp"]);
  assert.deepEqual(rows["run-w"].songs.map((/** @type {any} */ s) => [s.song, s.title, s.artist]), [["beatsaver:ab1", "Neon Lights", "Synth Kid"], ["beatsaver:zz9", null, null]]);
  assert.deepEqual([rows["run-f"].title, rows["run-f"].cover, rows["run-f"].songs[0].title], [null, null, "Neon Lights"], "an unreleased playlist stays unnamed");
  assert.deepEqual([rows["run-g"].title, rows["run-g"].cover], ["Removed Mix", null], "a removed playlist keeps its title, not its cover");
  assert.deepEqual([rows.single.kind, rows.single.title, rows.single.songs[0].artist], ["song", "Solo Song", "Lone"]);
  assert.deepEqual([rows.unknown.title, rows.unknown.cover, rows.unknown.songs[0].title, rows.unknown.songs[0].artist], [null, null, null, null], "nothing is made up");
  assert.deepEqual([rows["run-s"].title, rows["run-s"].songs[0].title, rows["run-s"].songs[0].artist, rows["run-s"].cover], ["My Own Title", "Summary Song", "Summary Artist", "https://cdn.example/winter.webp"]);
});
