// @ts-check
// Combined playlist completion (aerobeat-web-ui-enm7) and the history grade fallback (aerobeat-web-ui-jc61).
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createLeaderboard } from "../src/domain/leaderboard.js";
import { createFriendActivity } from "../src/domain/friend-activity.js";
import { createAchievements } from "../src/domain/achievements.js";
import { normalizeEvent, popularity, communityTotals } from "../src/domain/activity.js";
import { combinedFinish, gradeFor } from "../src/domain/combined-finish.js";
import { historyPage } from "../src/domain/workout-history.js";
import { plan } from "../scripts/enm7-catchup.js";
import { createLocalActivityStore, createLocalSocialStore } from "../src/local/settings-picks.js";

suite("combined playlist completion (enm7)");

const DAILY = "daily-2026-12-30", OTHER = "daily-2026-12-29";
const SONGS = ["a1", "a2", "a3", "a4"].map((mapId) => ({ provider: "beatsaver", mapId, seconds: 100 }));
const playlistOf = (/** @type {string} */ id) => ({ id, title: `Mix ${id}`, status: "scheduled", date: id.slice(6), songs: SONGS });

/** @param {(h: any) => Promise<void>} check @param {{takenDown?: string[]}} [o] */
async function fixture(check, { takenDown = [] } = {}) {
  const root = await mkdtemp(join(tmpdir(), "combined-"));
  try {
    let clock = Date.parse("2026-12-30T15:00:00.000Z");
    const now = () => clock;
    const social = createLocalSocialStore({ root }), activity = createLocalActivityStore({ root });
    const playlists = { today: async () => "2026-12-30", get: async (/** @type {string} */ id) => (id.startsWith("daily-") ? playlistOf(id) : null),
      archive: async () => [playlistOf(DAILY), playlistOf(OTHER)], store: { all: async () => [playlistOf(DAILY), playlistOf(OTHER)] } };
    const leaderboard = createLeaderboard({ social, athletes: { get: async () => ({}) }, playlists, now });
    const friendActivity = createFriendActivity({ social: /** @type {any} */ (social), now });
    const achievements = createAchievements({ social, now });
    const pipeline = { isTakenDown: async (/** @type {any} */ s) => takenDown.includes(s.mapId) };
    const { handle } = createApi({ pipeline: /** @type {any} */ (pipeline), leaderboard, friendActivity, achievements, activity, playlists: /** @type {any} */ (playlists), now,
      resolveIdentity: async (/** @type {string} */ id) => (id ? /** @type {any} */ ({ subject: id, tier: id === "boss" ? "admin" : "paid", verified: true, roles: [], prefs: {} }) : null) });
    const call = (/** @type {string} */ method, /** @type {string} */ path, /** @type {string|null} */ id, /** @type {any} */ body, /** @type {any} */ query) =>
      handle({ method, path: `/v1/${path}`, body, query, headers: id ? { authorization: `Bearer ${id}` } : {} }).then((/** @type {any} */ r) => r);
    const post = async (/** @type {any} */ body, id = "a") => { clock += 60_000; const r = await call("POST", "activity", id, body); assert.equal(r.status, 201); return r; };
    const join = async (/** @type {string} */ id) => {
      await social.putProfile(id, { enabled: true, ageBand: "adult", handle: `Sky_${id}`, number: "1234", share: { bests: true, week: true, workouts: true } });
      assert.equal((await call("PUT", "me/leaderboard", id, { enabled: true })).status, 200);
    };
    const combined = async (id = "a") => (await activity.recent(id, "0")).filter((/** @type {any} */ e) => e.combined === true);
    const personal = async (playlist = DAILY, id = "a") => (await call("GET", `leaderboards/playlists/${playlist}`, id, null, { audience: "personal" })).body;
    await check({ social, activity, call, post, join, combined, personal });
  } finally { await rm(root, { recursive: true, force: true }); }
}

/** A finished in-playlist song as the client posts it (no partial:false). */
const play = (/** @type {string} */ runId, /** @type {number} */ n, /** @type {number} */ points, /** @type {any} */ extra = {}) => ({ kind: "song_play", song: `beatsaver:a${n}`,
  playlist: DAILY, runId, completionId: `${runId}-${n}`, completed: true, context: "workout", durationSec: 100, difficulty: { mode: "automatic" },
  score: { points, accuracy: 90, grade: "A" }, ...extra });
// As the client sends a partial end: no completionId and no context (only full runs carry them).
const partial = (/** @type {string} */ _runId, playlist = DAILY) => ({ kind: "playlist_play", playlist, completed: true, partial: true, score: { points: 1 }, durationSec: 60 });
const board = { mode: "flow", difficulty: 3, provider: "beatsaver" };

/** Run 1 plays songs 1–3, run 2 plays song 4; both end partial. */
async function split(/** @type {any} */ post, /** @type {any} */ extra = {}, points = [100, 200, 300, 400]) {
  for (const n of [1, 2, 3]) await post(play("r1", n, points[n - 1], extra));
  await post(partial("r1"));
  await post(play("r2", 4, points[3], extra));
  await post(partial("r2"));
}

test("split play: one combined finish with summed best points, a grade, a Recent entry and no history row", () => fixture(async ({ call, post, combined, personal }) => {
  await split(post);
  const [c, ...more] = await combined();
  assert.equal(more.length, 0);
  assert.deepEqual([c.kind, c.playlist, c.completed, c.partial, c.context, c.completionId], ["playlist_play", DAILY, true, false, "workout", `combined:${DAILY}`]);
  assert.deepEqual(c.score, { points: 1000, accuracy: 90, grade: "A" });
  assert.deepEqual([c.run.title, c.run.points, c.run.grade, c.run.songs.map((/** @type {any} */ s) => s.score)], [`Mix ${DAILY}`, 1000, "A", [100, 200, 300, 400]]);
  const mine = (await personal()).mine;
  assert.deepEqual([mine.points, mine.grade, mine.accuracy], [1000, "A", 90]);
  assert.ok((await call("GET", "library/recent", "a")).body.plays.some((/** @type {any} */ p) => p.kind === "playlist_play" && p.playlist === DAILY));
  const rows = (await call("GET", "me/history", "a")).body.items;
  assert.deepEqual(rows.map((/** @type {any} */ r) => r.id).sort(), ["r1", "r2"], "the two real runs only");
}));

test("all-S split play grades S; mixed grades use the accuracy band", () => fixture(async ({ post, combined }) => {
  await split(post, { score: { points: 100, accuracy: 93, grade: "S" } });
  assert.equal((await combined())[0].score.grade, "S");
  assert.deepEqual([gradeFor(59.9), gradeFor(60), gradeFor(79), gradeFor(89.9), gradeFor(94.9), gradeFor(95)], ["E", "D", "C", "B", "A", "A+"]);
}));

test("negatives: songs played alone, from another playlist, or 3 of 4 never complete it", () => fixture(async ({ post, combined }) => {
  for (const n of [1, 2, 3, 4]) await post({ ...play(`solo-${n}`, n, 100), playlist: `beatsaver:a${n}` });
  assert.equal((await combined()).length, 0, "song workouts");
  for (const n of [1, 2, 3]) await post(play("r1", n, 100));
  assert.equal((await combined()).length, 0, "3 of 4");
  await post({ ...play("o1", 4, 100), playlist: OTHER });
  assert.equal((await combined()).length, 0, "song 4 from another playlist with the same songs");
  await post(play("r2", 4, 100, { completed: false }));
  await post(play("r3", 4, 100, { partial: true }));
  assert.equal((await combined()).length, 0, "stopped or partial song");
}));

test("improvement: a better later play replaces it; a worse one doesn't; Friends feed keeps one entry", () => fixture(async ({ social, post, join, combined, personal }) => {
  await join("a");
  await split(post);
  await post(play("r3", 2, 150));
  await post(partial("r3"));
  assert.deepEqual((await combined()).map((/** @type {any} */ e) => e.score.points), [1000], "worse play: nothing new");
  await post(play("r4", 2, 500));
  const all = await combined();
  assert.deepEqual(all.map((/** @type {any} */ e) => e.score.points), [1300], "replaced: one combined finish per playlist");
  assert.equal((await personal()).mine.points, 1300);
  const summary = await social.get("ath#a", "summary");
  assert.equal(summary.recent.filter((/** @type {any} */ r) => r.playlist === DAILY && !r.partial).length, 1, "one feed entry per combined playlist");
  assert.equal(summary.bests[DAILY].points, 1300, "the best follows the improvement");
  const board = await personal();
  assert.deepEqual([board.mine.points, board.completionCount], [1300, 1], "the playlist's own Preview line counts the combined finish once (bb75)");
}));

test("exclusions: popularity, community, achievements, athlete stats and workout counts ignore it", () => fixture(async ({ call, post, combined, social }) => {
  await split(post);
  const [c] = await combined();
  assert.deepEqual(popularity([c]), []);
  assert.equal(communityTotals([c]).global.athletes, 0);
  const popular = (await call("GET", "playlists/popular", "a")).body.playlists.map((/** @type {any} */ p) => p.id);
  assert.deepEqual(popular, [DAILY, OTHER], "archive order kept: the combined finish adds no count");
  await post({ kind: "playlist_play", playlist: OTHER, completionId: "full", completed: true, partial: false, context: "workout", score: { points: 5 } }, "b");
  assert.deepEqual((await call("GET", "playlists/popular", "a")).body.playlists.map((/** @type {any} */ p) => p.id), [OTHER, DAILY], "a real full play still counts");
  assert.equal((await social.query("achievements#a", "completion#")).length, 0);
  assert.equal((await call("GET", "me/achievements", "a")).body.completedWorkouts, 0);
  const stats = (await call("GET", "me/stats", "a", null, { tz: "UTC" })).body;
  assert.deepEqual([stats.workoutsCompleted, stats.favoritePlaylist], [0, null]);
}));

test("DELETE: removing the run that held song 4 removes the combined finish; removing a replaced song rebuilds it", () => fixture(async ({ call, post, combined, personal }) => {
  await split(post);
  await post(play("r3", 2, 500));
  await post(partial("r3"));
  assert.deepEqual((await combined()).map((/** @type {any} */ e) => e.score.points), [1300]);
  const del = await call("DELETE", "me/history/r3", "a");
  assert.deepEqual([del.status, del.body.removed], [200, 1], "the run's song; the combined finish is not counted");
  assert.deepEqual((await combined()).map((/** @type {any} */ e) => e.score.points), [1000], "rebuilt from what remains");
  assert.equal((await call("DELETE", "me/history/r2", "a")).status, 200);
  assert.equal((await combined()).length, 0, "song 4 is gone, so no combined finish");
  assert.equal((await personal()).mine, null);
  assert.equal((await call("DELETE", `me/history/${encodeURIComponent(`combined:${DAILY}`)}`, "a")).status, 404, "not a history run of its own");
}));

test("Global: recorded only with board facts on every best play; without them the personal board still shows it", () => fixture(async ({ call, post, join, personal }) => {
  await join("a"); await join("b");
  const query = { mode: "flow", difficulty: "auto", provider: "beatsaver" };
  const top = async () => (await call("GET", `leaderboards/${DAILY}`, null, null, query)).body.rows.map((/** @type {any} */ r) => [r.handle, r.points]);
  await split(post, { board }, [100, 200, 300, 400]);
  assert.deepEqual(await top(), [["Sky_a#1234", 1000]]);
  await post(play("r3", 1, 900, { board }));
  await post(partial("r3"));
  assert.deepEqual(await top(), [["Sky_a#1234", 1800]], "an improvement replaces the Global best");
  await split((/** @type {any} */ body) => post(body, "b"));
  assert.deepEqual(await top(), [["Sky_a#1234", 1800]], "no board facts: Global skipped");
  assert.equal((await personal(DAILY, "b")).mine.points, 1000);
  assert.equal((await call("DELETE", "me/history/r3", "a")).status, 200);
  assert.deepEqual(await top(), [["Sky_a#1234", 1000]], "DELETE rebuilds the Global row too");
}));

test("taken-down songs don't count against completion (and Global is skipped)", () => fixture(async ({ post, combined }) => {
  for (const n of [1, 2]) await post(play("r1", n, 100, { board }));
  await post(partial("r1"));
  await post(play("r2", 3, 100, { board }));
  const [c] = await combined();
  assert.deepEqual([c.score.points, c.run.songs.length], [300, 3]);
}, { takenDown: ["a4"] }));

test("normalizeEvent keeps the grade of a completed in-playlist song and validates board facts", () => {
  const now = () => Date.parse("2026-12-30T00:00:00Z");
  const e = /** @type {any} */ (normalizeEvent(play("r1", 1, 100, { score: { points: 100, accuracy: 99, grade: "S", feverKept: true }, board }), "a", now));
  assert.deepEqual([e.score.grade, e.score.feverKept, e.finishAccuracy, e.board], ["S", true, true, board]);
  const stopped = /** @type {any} */ (normalizeEvent(play("r1", 1, 100, { partial: true, score: { points: 1, grade: "S" } }), "a", now));
  assert.deepEqual([stopped.score.grade, stopped.finishAccuracy], [undefined, undefined]);
  assert.equal(/** @type {any} */ (normalizeEvent(play("r1", 1, 100, { context: "preview" }), "a", now)).score.grade, undefined);
  for (const bad of [{ ...board, mode: "mixed" }, { ...board, difficulty: 6 }, { ...board, difficulty: "3" }, { ...board, provider: "upload" }, "x"]) {
    assert.equal(/** @type {any} */ (normalizeEvent(play("r1", 1, 100, { board: bad }), "a", now)).board, undefined);
  }
  assert.equal(/** @type {any} */ (normalizeEvent({ kind: "playlist_play", playlist: DAILY, board }, "a", now)).board, undefined, "song_play only");
  assert.throws(() => normalizeEvent({ kind: "playlist_play", playlist: DAILY, completionId: `combined:${DAILY}` }, "a", now), /reserved/);
});

test("combinedFinish builds the Global body record() expects: per-song levels and playlist order", () => {
  const at = (/** @type {number} */ i) => `2026-12-30T0${i}:00:00.000Z`;
  const ev = (/** @type {number} */ n, /** @type {any} */ b, /** @type {any} */ difficulty) => ({ kind: "song_play", song: `beatsaver:a${n}`, playlist: DAILY, runId: `r${n}`, completed: true, at: at(n),
    durationSec: 99.5, difficulty, finishAccuracy: true, score: { points: n * 10, accuracy: 80 }, board: b });
  const fixed = { mode: "fixed", level: "Hard" };
  const ends = /** @type {any[]} */ ([]);
  const r = /** @type {any} */ (combinedFinish([...ends, ...[4, 3, 2, 1].map((n) => ev(n, { mode: n === 1 ? "boxing" : "flow", difficulty: n, provider: "beatsaver" }, fixed))], playlistOf(DAILY)));
  assert.deepEqual(r.leaderboard.leaderboard, { mode: "boxing,flow,flow,flow", difficulty: "1,2,3,4", provider: "beatsaver,beatsaver,beatsaver,beatsaver",
    songs: [1, 2, 3, 4].map((n) => ({ id: `a${n}`, points: n * 10, difficulty: n })) });
  assert.deepEqual([r.leaderboard.durationSec, r.leaderboard.score.points, r.event.score.grade], [398, 100, "B"]);
  const mixed = [1, 2, 3, 4].map((n) => ev(n, board, n === 1 ? { mode: "automatic" } : fixed));
  assert.equal(/** @type {any} */ (combinedFinish([...ends, ...mixed], playlistOf(DAILY))).leaderboard.leaderboard.difficulty, "auto,3,3,3", "Automatic songs stay auto; fixed songs send their level");
  assert.equal(/** @type {any} */ (combinedFinish([...ends, ...mixed.map((e) => ({ ...e, difficulty: "Hard" }))], playlistOf(DAILY))).leaderboard, null, "older label-only difficulty: skip Global");
});

test("catch-up plan: per-athlete writes, already-saved finishes skipped, unprovable S counted; CLI dry run writes nothing", async () => {
  const ev = (/** @type {string} */ a, /** @type {number} */ n, /** @type {any} */ x = {}) => ({ athleteId: a, id: `${a}${n}`, at: `2026-12-30T0${n}:00:00.000Z`, kind: "song_play",
    song: `beatsaver:a${n}`, playlist: DAILY, runId: `run-${n}`, completed: true, finishAccuracy: true, score: { points: 10, accuracy: 100 }, ...x });
  const end = (/** @type {string} */ a, /** @type {number} */ n) => ({ athleteId: a, id: `${a}e${n}`, at: `2026-12-30T0${n}:30:00.000Z`, kind: "playlist_play", playlist: DAILY, completed: true, partial: true });
  const events = [...[1, 2, 3, 4].flatMap((n) => [ev("athlete-one", n), end("athlete-one", n)]),
    ...[1, 2, 3].flatMap((n) => [ev("athlete-two", n, { score: { points: 5, accuracy: 100, grade: "S" } }), end("athlete-two", n)])];
  const playlists = [playlistOf(DAILY), { ...playlistOf("daily-2026-10-01") }];
  const out = plan({ events, playlists, today: "2026-12-30" });
  assert.equal(out.released, 1, "last 30 days only");
  assert.deepEqual(out.rows.map((r) => [r.athleteId, r.writes.length, r.unproven]), [["athlete-one", 1, 4]]);
  const saved = { ...out.rows[0].writes[0].event, athleteId: "athlete-one", at: "2026-12-30T09:00:00.000Z", id: "c" };
  assert.equal(plan({ events: [...events, saved], playlists, today: "2026-12-30" }).rows[0].writes.length, 0, "already written");
  const dir = await mkdtemp(join(tmpdir(), "enm7-catchup-"));
  try {
    await writeFile(join(dir, "events.json"), JSON.stringify(events));
    await writeFile(join(dir, "playlists.json"), JSON.stringify(playlists));
    const { stdout } = await promisify(execFile)(process.execPath, ["scripts/enm7-catchup.js", "--events", join(dir, "events.json"), "--playlists", join(dir, "playlists.json"), "--today", "2026-12-30"]);
    assert.match(stdout, /dry run/);
    assert.match(stdout, /combined finishes 1/);
    assert.doesNotMatch(stdout, /athlete-one/, "athlete ids are hashed");
    const store = join(dir, "store");
    const args = ["scripts/enm7-catchup.js", "--events", join(dir, "events.json"), "--playlists", join(dir, "playlists.json"), "--today", "2026-12-30", "--write", "--store", store];
    assert.match((await promisify(execFile)(process.execPath, args)).stdout, /WRITE/);
    const written = await createLocalActivityStore({ root: store }).recent("athlete-one", "0");
    assert.deepEqual(written.map((/** @type {any} */ e) => [e.kind, e.combined, e.completionId, e.score.points]), [["playlist_play", true, `combined:${DAILY}`, 40]], "only the combined finish");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

suite("workout history grade fallback (jc61)");

test("a single-song finish without run or grade takes its song_play's grade and accuracy", () => {
  const base = { athleteId: "a", completionId: "c1", context: "workout", completed: true, partial: false };
  const events = [
    { ...base, id: "e1", at: "2026-12-30T10:00:00.000Z", kind: "song_play", song: "beatsaver:ab1", finishAccuracy: true, score: { points: 900, accuracy: 96.5, grade: "A+" } },
    { ...base, id: "e2", at: "2026-12-30T10:01:00.000Z", kind: "playlist_play", playlist: "beatsaver:ab1", score: { points: 900 } },
  ];
  const [row] = historyPage(events).items;
  assert.deepEqual([row.kind, row.grade, row.accuracy, row.points], ["song", "A+", 96.5, 900]);
  const summarized = historyPage([events[0], { ...events[1], run: { points: 900, grade: "A" } }]).items[0];
  assert.equal(summarized.grade, "A", "a stored run grade still wins");
});

test("a partial run's summary gives its history row a grade and counts nowhere else", () => fixture(async ({ call, post, join, social, personal }) => {
  await join("a");
  await post({ ...play("p1", 1, 400, { playlist: OTHER }), completionId: "p1-1" });
  const run = { title: "Ended Early", grade: "A", accuracy: 91, points: 400, songs: [{ song: "beatsaver:a1", score: 400, grade: "A", accuracy: 91 }] };
  // jc61b needs the run's completionId on the partial finish to group it with its songs.
  await post({ ...partial("p1", OTHER), completionId: "p1", score: { points: 400 }, run, leaderboard: { mode: "flow", difficulty: "auto", provider: "beatsaver", songs: [] } });
  const [row] = (await call("GET", "me/history", "a")).body.items;
  assert.deepEqual([row.id, row.kind, row.grade, row.accuracy, row.title], ["p1", "playlist", "A", 91, "Ended Early"]);
  assert.equal((await personal(OTHER)).mine, null, "no personal playlist best");
  assert.equal((await call("GET", "me/achievements", "a")).body.completedWorkouts, 0, "no completion");
  assert.deepEqual((await social.get("ath#a", "summary")).bests, {}, "no friends' best");
  assert.deepEqual((await call("GET", `leaderboards/${OTHER}`, null, null, { mode: "flow", difficulty: "auto", provider: "beatsaver" })).body.rows, [], "no Global row");
  assert.deepEqual((await call("GET", "playlists/popular", "a")).body.playlists.map((/** @type {any} */ p) => p.id), [DAILY, OTHER], "no popularity count");
}));

test("one uninterrupted run gets no combined finish (nor does one partial run: accepted gap); older plays without runId count", () => fixture(async ({ social, call, post, join, combined, personal }) => {
  await join("a");
  for (const n of [1, 2, 3, 4]) await post(play("full", n, 100));
  assert.equal((await combined()).length, 0, "not before the run's own finish");
  await post({ kind: "playlist_play", playlist: DAILY, completionId: "full", completed: true, partial: false, context: "workout", durationSec: 400, score: { points: 400 } });
  assert.equal((await combined()).length, 0);
  const body = (await personal());
  assert.deepEqual([body.mine.points, body.completionCount], [400, 1]);
  assert.equal((await social.get("ath#a", "summary")).recent.filter((/** @type {any} */ r) => r.playlist === DAILY).length, 1, "one Friends feed entry");
  assert.equal((await call("GET", "library/recent", "a")).body.plays.filter((/** @type {any} */ p) => p.kind === "playlist_play").length, 1);
  for (const n of [1, 2, 3, 4]) await post(play("rewound", n, 200), "b");
  await post(partial("rewound"), "b");
  assert.equal((await combined("b")).length, 0, "known gap: one partial run that finished every song spans one run");
  const solo = [1, 2, 3, 4].map((n) => ({ kind: "song_play", song: `beatsaver:a${n}`, playlist: DAILY, completed: true, id: `old${n}`, at: `2026-12-30T0${n}:00:00.000Z`, score: { points: 1 } }));
  assert.equal(/** @type {any} */ (combinedFinish(solo, playlistOf(DAILY))).event.score.points, 4, "each older play is its own run");
}));

test("a full replay after a split play: its finish removes the mid-run copy; no lower combined copy, one feed entry", () => fixture(async ({ social, call, post, join, combined, personal }) => {
  await join("a");
  await split(post, { board });
  assert.deepEqual((await combined()).map((/** @type {any} */ e) => e.score.points), [1000]);
  for (const n of [1, 2, 3, 4]) await post(play("full", n, 500, { board }));
  assert.deepEqual((await combined()).map((/** @type {any} */ e) => e.score.points), [1900], "mid-run: songs 1–3 of this run plus song 4 of r2 span 2 runs");
  await post({ kind: "playlist_play", playlist: DAILY, completionId: "full", completed: true, partial: false, context: "workout", durationSec: 400, score: { points: 2000 },
    leaderboard: { mode: "flow", difficulty: "auto", provider: "beatsaver", songs: SONGS.map((s) => ({ id: s.mapId, points: 500, difficulty: 3 })) } });
  assert.deepEqual((await combined()).map((/** @type {any} */ e) => e.score.points), [], "the full finish beats the mid-run copy: removed");
  const top = (await call("GET", `leaderboards/${DAILY}`, null, null, { mode: "flow", difficulty: "auto", provider: "beatsaver" })).body.rows.map((/** @type {any} */ r) => r.points);
  assert.deepEqual(top, [2000], "Global keeps only the real run");
  const summary = await social.get("ath#a", "summary");
  assert.equal(summary.recent.filter((/** @type {any} */ r) => r.playlist === DAILY && !r.partial && r.points === 2000).length, 1, "one feed entry for the full run");
  assert.equal(summary.bests[DAILY].points, 2000);
  assert.equal((await personal()).mine.points, 2000);
  assert.equal((await call("DELETE", "me/history/full", "a")).status, 200);
  assert.deepEqual((await combined()).map((/** @type {any} */ e) => e.score.points), [1000], "the split play still completes it");
  assert.equal((await personal()).mine.points, 1000);
}));

test("best plays of two runs combine even when both ran full; DELETE of an unrelated run keeps an unchanged combined finish as it is", () => fixture(async ({ call, post, combined }) => {
  const full = async (/** @type {string} */ run, /** @type {number[]} */ points) => {
    for (const n of [1, 2, 3, 4]) await post(play(run, n, points[n - 1], { board }));
    await post({ kind: "playlist_play", playlist: DAILY, completionId: run, completed: true, partial: false, context: "workout", durationSec: 400, score: { points: points.reduce((a, b) => a + b, 0) } });
  };
  await full("f1", [500, 100, 100, 100]);
  await full("f2", [100, 500, 500, 500]);
  const [c, ...more] = await combined();
  assert.deepEqual([c.score.points, more.length], [2000, 0], "the 2-run rule: best of f1 song 1 and f2 songs 2–4");
  await full("f3", [1, 1, 1, 1]);
  assert.equal((await call("DELETE", "me/history/f3", "a")).status, 200);
  assert.deepEqual((await combined()).map((/** @type {any} */ e) => [e.id, e.at]), [[c.id, c.at]], "same points: not re-dated");
}));

test("a full finish that removes the mid-run copy keeps itself in Friends even when the store lags", () => fixture(async ({ social, activity, post, join, combined }) => {
  await join("a");
  await split(post, { board });
  for (const n of [1, 2, 3, 4]) await post(play("full", n, 500, { board }));
  assert.equal((await combined()).length, 1);
  const recent = activity.recent;
  // Eventually consistent read: the last write is not visible yet.
  activity.recent = async (/** @type {string} */ a, /** @type {string} */ since) => (await recent(a, since)).slice(0, -1);
  await post({ kind: "playlist_play", playlist: DAILY, completionId: "full", completed: true, partial: false, context: "workout", durationSec: 400, score: { points: 2000 } });
  activity.recent = recent;
  assert.equal((await combined()).length, 0);
  const summary = await social.get("ath#a", "summary");
  assert.equal(summary.bests[DAILY].points, 2000);
  assert.equal(summary.recent.filter((/** @type {any} */ r) => r.playlist === DAILY && r.points === 2000).length, 1);
}));

test("plays saved before enm7 (no grade, no finishAccuracy) still give the combined finish an accuracy grade, never S", () => {
  const ev = (/** @type {number} */ n, /** @type {number} */ accuracy) => ({ kind: "song_play", song: `beatsaver:a${n}`, playlist: DAILY, runId: n < 4 ? "r1" : "r2", completed: true,
    at: `2026-12-30T0${n}:00:00.000Z`, score: { points: n * 10, accuracy } });
  const r = /** @type {any} */ (combinedFinish([1, 2, 3, 4].map((n) => ev(n, n === 4 ? 100 : 96)), playlistOf(DAILY)));
  assert.deepEqual([r.event.score.grade, r.event.score.accuracy], ["A+", 97]);
  const stopped = /** @type {any} */ (combinedFinish([1, 2, 3, 4].map((n) => ({ ...ev(n, 99), completed: n !== 2 })), playlistOf(DAILY)));
  assert.equal(stopped, null, "a stopped song never counts");
});

test("admin catch-up: dry run counts hashed athletes and writes nothing; write saves once, through the normal path; others are refused", () => fixture(async ({ activity, call, combined, personal }) => {
  // Plays stored before the deploy: written straight to the store, so no combined finish exists yet.
  const at = (/** @type {number} */ n) => `2026-12-30T1${n}:00:00.000Z`;
  for (const [n, runId] of [[1, "r1"], [2, "r1"], [3, "r1"], [4, "r2"]]) await activity.add(/** @type {any} */ ({ athleteId: "a", id: `${at(n)}#x${n}`, at: at(n), schema: 3,
    kind: "song_play", song: `beatsaver:a${n}`, playlist: DAILY, runId, completed: true, durationSec: 100, score: { points: n * 100, accuracy: 96 } }));
  assert.equal((await call("POST", "admin/enm7-catchup", "a", {})).status, 403, "athletes can't run it");
  const dry = (await call("POST", "admin/enm7-catchup", "boss", {})).body;
  assert.deepEqual([dry.dryRun, dry.athletes, dry.combined, dry.written, dry.rows[0].grades], [true, 1, 1, 0, ["A+"]]);
  assert.match(dry.rows[0].athlete, /^[0-9a-f]{10}$/, "athletes are hashed, never raw ids");
  assert.equal((await combined()).length, 0, "a dry run writes nothing");
  const other = (await call("POST", "admin/enm7-catchup", "boss", { write: true, athletes: ["0000000000"] })).body;
  assert.equal(other.written, 0, "the write is limited to the listed hashes");
  const wrote = (await call("POST", "admin/enm7-catchup", "boss", { write: true, athletes: [dry.rows[0].athlete] })).body;
  assert.equal(wrote.written, 1);
  assert.deepEqual([(await combined()).length, (await personal()).mine.points, (await personal()).mine.grade], [1, 1000, "A+"]);
  assert.equal((await call("POST", "admin/enm7-catchup", "boss", { write: true })).body.written, 0, "running it again writes nothing more");
}));

test("jc61: a partial finish that names its run gives that run's history row its grade", () => fixture(async ({ call, post }) => {
  await post(play("r1", 1, 100));
  await post({ ...partial("r1"), runId: "r1", run: { title: "Mix", grade: "B", accuracy: 85, points: 100, songs: [{ song: "beatsaver:a1", score: 100, grade: "A" }] } });
  const rows = (await call("GET", "me/history", "a")).body.items;
  assert.deepEqual(rows.map((/** @type {any} */ r) => [r.id, r.kind, r.grade]), [["r1", "playlist", "B"]], "one run row, graded from the partial summary");
  const del = await call("DELETE", "me/history/r1", "a");
  assert.equal(del.status, 200);
  assert.equal((await call("GET", "me/history", "a")).body.items.length, 0, "DELETE removes the partial finish with its run");
}));
