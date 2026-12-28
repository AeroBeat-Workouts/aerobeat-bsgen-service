// @ts-check
// Friends slice 4: summaries on activity, shared views, feed, reactions, news, weekly card, trends.
import assert from "node:assert/strict";
const { suite, test } = process.env.NODE_TEST_CONTEXT ? await import("node:test") : await import("../scripts/run-tests.js");
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSocialStore, createLocalSettingsStore, createLocalActivityStore } from "../src/local/settings-picks.js";
import { createFriends } from "../src/domain/friends.js";
import { createFriendGraph } from "../src/domain/friend-graph.js";
import { createFriendActivity, applyEvent, weekOf, when, workoutId } from "../src/domain/friend-activity.js";
import { createApi } from "../src/api/handler.js";

async function harness() {
  const root = await mkdtemp(join(tmpdir(), "fact-"));
  const social = createLocalSocialStore({ root }), settings = createLocalSettingsStore({ root }), activity = createLocalActivityStore({ root });
  const friends = createFriends({ social }), graph = createFriendGraph({ social, settings });
  const friendActivity = createFriendActivity({ social, score: async (a) => (a === "b" ? 61 : 40), playlistTitle: async (id) => (id === "winter" ? "Winter Nights" : null) });
  const who = Object.fromEntries(["a", "b", "c", "t"].map((x) => [x, { subject: x, tier: x === "a" ? "paid" : "free", verified: true }]));
  const api = createApi({ pipeline: /** @type {any} */ ({}), friends, graph, friendActivity, activity, settings, resolveIdentity: async (tk) => /** @type {any} */ (who)[tk ?? ""] ?? null });
  const call = async (/** @type {string} */ method, /** @type {string} */ path, /** @type {string} */ tok, /** @type {any} */ body) => {
    const r = await api.handle({ method, path, headers: { authorization: `Bearer ${tok}` }, body });
    return { status: r.status, body: /** @type {any} */ (r.body) };
  };
  const setup = async (/** @type {string} */ x, year = 1990) => {
    const r = await call("PUT", "/v1/me/age", x, { month: 1, year });
    await call("PUT", "/v1/friends/me", x, { handle: `${x}_athlete` });
    return r.body.profile.code;
  };
  const befriend = async (/** @type {string} */ x, /** @type {string} */ y) => {
    await call("POST", "/v1/friends/requests", x, { code: (await call("GET", "/v1/friends/me", y)).body.code });
    await call("POST", `/v1/friends/requests/${x}/accept`, y);
  };
  const play = (/** @type {string} */ x, /** @type {any} */ e) => call("POST", "/v1/activity", x, e);
  const full = (/** @type {string} */ x, /** @type {string} */ pl, /** @type {number} */ points, extra = {}) => play(x, { kind: "playlist_play", playlist: pl, completed: true, durationSec: 1200, score: { points }, ...extra });
  return { call, setup, befriend, play, full, social };
}

if (!process.env.NODE_TEST_CONTEXT) suite("friend-activity");

test("weeks and 'when' never expose times", () => {
  assert.equal(weekOf("2026-12-01"), "2026-W49");
  assert.equal(weekOf("2027-01-01"), "2026-W53");
  const now = Date.parse("2026-12-03T15:00:00Z"); // Thursday
  assert.equal(when("2026-12-03", now), "today");
  assert.equal(when("2026-11-30", now), "this week");
  assert.equal(when("2026-11-29", now), "earlier");
});

test("summary: streak, weekly minutes, best only from full non-partial plays", () => {
  let s = null;
  const ev = (/** @type {string} */ at, /** @type {any} */ x) => ({ at, id: `${at}#x`, athleteId: "a", ...x });
  s = applyEvent(s, ev("2026-12-01T12:00:00Z", { kind: "song_play", song: "beatsaver:1", durationSec: 180, completed: true }));
  s = applyEvent(s, ev("2026-12-02T12:00:00Z", { kind: "song_play", song: "beatsaver:2", durationSec: 120, completed: true }));
  assert.equal(s.streakDays, 2);
  assert.equal(s.weeks["2026-W49"].minutes, 5);
  s = applyEvent(s, ev("2026-12-02T13:00:00Z", { kind: "playlist_play", playlist: "winter", completed: true, partial: true, score: { points: 90000 } }));
  assert.equal(s.bests.winter, undefined, "partial runs don't set bests");
  s = applyEvent(s, ev("2026-12-02T14:00:00Z", { kind: "playlist_play", playlist: "winter", completed: true, score: { points: 40000 } }));
  assert.deepEqual(s.bests.winter, { points: 40000, day: "2026-12-02" });
  s = applyEvent(s, ev("2026-12-04T12:00:00Z", { kind: "song_play", song: "beatsaver:3", durationSec: 60, completed: true }));
  assert.equal(s.streakDays, 1, "missed a day");
});

test("friends see shared categories only, never calories, ratings, input or times", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b"); await h.befriend("a", "b");
  await h.play("b", { kind: "song_play", song: "beatsaver:1", durationSec: 180, completed: true, calories: 30, input: "vr", mode: "boxing", score: { points: 5000 } });
  await h.full("b", "winter", 48200);
  const v = (await h.call("GET", "/v1/friends/view", "a")).body;
  const card = v.cards[0];
  assert.equal(card.handle.split("#")[0], "b_athlete");
  assert.equal(card.streakDays, 1); assert.equal(card.week.songs, 1); assert.equal(card.bests.winter.points, 48200);
  assert.equal(card.score, 61);
  assert.equal(card.workouts.length, 2);
  const text = JSON.stringify(v);
  assert.ok(!/\d{4}-\d\d-\d\dT\d\d:/.test(text), "no timestamps (workout ids are opaque)");
  for (const k of ["calories", "input", "\"at\"", "\"day\"", "ratings", "email", "T12:"]) assert.ok(!text.includes(k), `leaked ${k}`);
  assert.ok(["today", "this week", "earlier"].includes(card.workouts[0].when));
  await h.call("PUT", "/v1/friends/me", "b", { share: { workouts: false, bests: false, score: false } });
  const v2 = (await h.call("GET", "/v1/friends/view", "a")).body.cards[0];
  assert.equal(v2.workouts, undefined); assert.equal(v2.bests, undefined); assert.equal(v2.score, undefined);
  assert.equal(v2.streakDays, 1);
});

test("private mixes and uploads keep owner history and credit without sharing identifiers", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b"); await h.befriend("a", "b");
  const mix = "for-you-11111111-1111-4111-8111-111111111111";
  const upload = "upload:upload-22222222-2222-4222-8222-222222222222";
  for (const key of [mix, upload, "winter"]) {
    await h.full("a", key, 100); await h.full("b", key, 200);
  }
  await h.play("b", { kind: "song_play", song: upload, completed: true, durationSec: 180 });
  // A prior summary must be safe even if the owner never posts again.
  const summary = /** @type {any} */ (await h.social.get("ath#b", "summary"));
  summary.recent.push({ id: "older", song: upload, day: "2026-01-01", minutes: 2, points: 10 });
  await h.social.put("ath#b", "summary", summary);

  const card = (await h.call("GET", "/v1/friends/view", "a")).body.cards[0];
  assert.deepEqual(Object.keys(card.bests), ["winter"]);
  assert.deepEqual(card.workouts.map((/** @type {any} */ r) => r.playlist), ["winter"]);
  assert.equal(card.week.minutes, 3); assert.equal(card.streakDays, 1);
  const feed = (await h.call("GET", "/v1/friends/feed", "a")).body.items;
  assert.deepEqual(feed.filter((/** @type {any} */ r) => !r.self).map((/** @type {any} */ r) => r.playlist), ["winter"]);
  const own = (await h.call("GET", "/v1/friends/feed", "b")).body.items.filter((/** @type {any} */ r) => r.self);
  assert.equal(own.filter((/** @type {any} */ r) => r.song === upload).length, 2);
  for (const key of [mix, upload]) {
    assert.ok(own.some((/** @type {any} */ r) => r.playlist === key));
    const board = (await h.call("GET", `/v1/friends/playlist/${encodeURIComponent(key)}`, "a")).body;
    assert.equal(board.mine.points, 100); assert.deepEqual(board.friends, []);
  }
  const news = (await h.call("GET", "/v1/friends/news", "a")).body.lines;
  assert.deepEqual(news.flatMap((/** @type {any} */ l) => l.playlist ?? []), ["winter"]);
  assert.equal((await h.call("PUT", "/v1/friends/feed/b/older/reaction", "a", { emoji: "fire" })).status, 404);
});

test("birthday stays out of friend profiles, cards, feeds and community", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b"); await h.befriend("a", "b");
  assert.equal((await h.call("PUT", "/v1/me/age", "b", { month: 2, day: 29, year: 2000 })).status, 200);
  await h.full("b", "winter", 48200);
  assert.deepEqual((await h.call("GET", "/v1/me", "b")).body.birthday, { month: 2, day: 29 });
  for (const path of ["/v1/friends/me", "/v1/friends", "/v1/friends/view", "/v1/friends/feed", "/v1/community"]) {
    const r = await h.call("GET", path, "a");
    assert.equal(r.status, 200, path);
    assert.ok(!/"(?:birthday|month|year)":/.test(JSON.stringify(r.body)), path);
  }
  const ownProfile = await h.call("GET", "/v1/friends/me", "b");
  assert.equal(ownProfile.status, 200);
  assert.equal(ownProfile.body.birthday, undefined);
});

test("weight stays out of friend profiles, cards, feeds and community", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b"); await h.befriend("a", "b");
  assert.equal((await h.call("PUT", "/v1/me/weight", "b", { value: 83.4, unit: "kg", consent: true })).status, 200);
  await h.full("b", "winter", 48200);
  assert.deepEqual((await h.call("GET", "/v1/me", "b")).body.weight, { kg: 83.4, unit: "kg" });
  for (const path of ["/v1/friends/me", "/v1/friends", "/v1/friends/view", "/v1/friends/feed", "/v1/community"]) {
    const r = await h.call("GET", path, "a");
    assert.equal(r.status, 200, path);
    assert.ok(!/weight|83\.4/i.test(JSON.stringify(r.body)), path);
  }
  assert.ok(!/weight|83\.4/i.test(JSON.stringify((await h.call("GET", "/v1/friends/me", "b")).body)));
});

test("teen's score is never shown", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("t", 2011); await h.befriend("t", "a");
  await h.play("t", { kind: "song_play", song: "beatsaver:1", durationSec: 60, completed: true });
  assert.equal((await h.call("GET", "/v1/friends/view", "a")).body.cards[0].score, undefined);
});

test("weekly card: self first, then most recent play; group total; no ranks", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b"); await h.setup("c");
  await h.befriend("a", "b"); await h.befriend("a", "c");
  await h.play("c", { kind: "song_play", song: "x", durationSec: 600, completed: true });
  await h.play("b", { kind: "song_play", song: "x", durationSec: 120, completed: true });
  await h.play("a", { kind: "song_play", song: "x", durationSec: 60, completed: true });
  const w = (await h.call("GET", "/v1/friends/view", "a")).body.week;
  assert.equal(w.total, 13);
  assert.equal(w.rows[0].self, true);
  assert.ok(!JSON.stringify(w).match(/rank|position|place/));
});

test("playlist view: my best and friends' bests on that playlist", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b"); await h.befriend("a", "b");
  await h.full("a", "winter", 40000); await h.full("b", "winter", 48200); await h.full("b", "other", 9);
  const r = (await h.call("GET", "/v1/friends/playlist/winter", "a")).body;
  assert.equal(r.mine.points, 40000);
  assert.deepEqual(r.friends.map((/** @type {any} */ f) => f.points), [48200]);
});

test("news: friend beat your best, group total, streak", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b"); await h.befriend("a", "b");
  await h.full("a", "winter", 40000); await h.full("b", "winter", 48200);
  // Weekly minutes count song plays (a playlist play's songs are posted as song_play too).
  await h.play("a", { kind: "song_play", song: "x", durationSec: 1200, completed: true });
  await h.play("b", { kind: "song_play", song: "x", durationSec: 1200, completed: true });
  const lines = (await h.call("GET", "/v1/friends/news", "a")).body.lines;
  assert.equal(lines[0].kind, "group_week"); assert.equal(lines[0].minutes, 40);
  assert.ok(lines.some((/** @type {any} */ l) => l.kind === "friend_beat_your_best" && l.title === "Winter Nights" && l.handle.startsWith("b_athlete#")));
  const lb = (await h.call("GET", "/v1/friends/news", "b")).body.lines;
  assert.ok(lb.some((/** @type {any} */ l) => l.kind === "you_beat_friend_best"));
});

test("feed and reactions: friends only, one per workout, five emoji, removed with the friend", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b"); await h.setup("c");
  await h.befriend("a", "b");
  const id = workoutId((await h.play("b", { kind: "song_play", song: "beatsaver:1", durationSec: 180, completed: true })).body.id);
  const feed = (await h.call("GET", "/v1/friends/feed", "a")).body.items;
  assert.equal(feed.length, 1); assert.equal(feed[0].id, id);
  const path = `/v1/friends/feed/b/${encodeURIComponent(id)}/reaction`;
  assert.equal((await h.call("PUT", path, "a", { emoji: "poop" })).status, 400);
  assert.equal((await h.call("PUT", path, "a", { emoji: "high_five" })).body.reaction, "high_five");
  assert.equal((await h.call("PUT", path, "a", { emoji: "fire" })).body.reaction, "fire");
  assert.equal((await h.call("PUT", path, "c", { emoji: "fire" })).status, 404, "not a friend");
  const a2 = (await h.call("GET", "/v1/friends/feed", "a")).body.items[0];
  assert.deepEqual(a2.counts, { fire: 1 }); assert.equal(a2.mine, "fire");
  const own = (await h.call("GET", "/v1/friends/feed", "b")).body.items[0];
  assert.equal(own.self, true); assert.deepEqual(own.reactions.map((/** @type {any} */ r) => r.emoji), ["fire"]);
  assert.match(own.reactions[0].handle, /^a_athlete#/);
  await h.call("DELETE", "/v1/friends/a", "b");
  assert.equal((await h.call("GET", "/v1/friends/feed", "b")).body.items[0].reactions.length, 0);
  assert.equal((await h.call("GET", "/v1/friends/feed", "a")).body.items.length, 0);
});

test("trends: paid only", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b");
  await h.play("a", { kind: "song_play", song: "x", durationSec: 600, completed: true, score: { points: 10 } });
  const t = (await h.call("GET", "/v1/me/trends", "a")).body;
  assert.equal(t.weeks.length, 1); assert.equal(t.weeks[0].minutes, 10);
  assert.equal((await h.call("GET", "/v1/me/trends", "b")).status, 403);
});

test("plays without a friends profile don't create summaries", async () => {
  const h = await harness();
  await h.play("c", { kind: "song_play", song: "x", durationSec: 60, completed: true });
  assert.equal(await h.social.get("ath#c", "summary"), null);
});

test("activity v3: playlist start then finish (with partial) sets bests through the real route", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b"); await h.befriend("a", "b");
  await h.play("b", { kind: "playlist_play", playlist: "winter" });                                   // start
  await h.play("b", { kind: "playlist_play", playlist: "winter", completed: true, partial: true, durationSec: 1200, score: { points: 90000 } });
  assert.equal((await h.call("GET", "/v1/friends/playlist/winter", "a")).body.friends.length, 0, "partial run is no best");
  await h.play("b", { kind: "playlist_play", playlist: "winter", completed: true, partial: false, durationSec: 1200, score: { points: 48200 } });
  assert.equal((await h.call("GET", "/v1/friends/playlist/winter", "a")).body.friends[0].points, 48200);
  const feed = (await h.call("GET", "/v1/friends/feed", "a")).body.items;
  assert.equal(feed.filter((/** @type {any} */ i) => i.playlist === "winter").length, 2, "start events don't appear; finishes do");
});

test("self-service delete: all friends data gone, both sides, even with Friends off", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b"); await h.befriend("a", "b");
  const ev = (await h.play("b", { kind: "song_play", song: "x", durationSec: 60, completed: true })).body.id;
  const { workoutId } = await import("../src/domain/friend-activity.js");
  await h.call("PUT", `/v1/friends/feed/b/${encodeURIComponent(workoutId(ev))}/reaction`, "a", { emoji: "heart" });
  await h.call("PUT", "/v1/friends/me", "a", { enabled: false });
  assert.equal((await h.call("DELETE", "/v1/friends/me", "a")).status, 200);
  const left = await h.social.getProfile("a");
  assert.deepEqual([left.ageBand, left.enabled, left.handle, left.code], ["adult", false, undefined, undefined], "only the age band stays");
  assert.equal((await h.call("GET", "/v1/friends", "b")).body.friends.length, 0);
  assert.equal((await h.social.query("ath#b", "react#")).length, 0, "reaction given removed");
  assert.equal((await h.call("PUT", "/v1/me/age", "a", { month: 1, year: 1990 })).status, 200, "age may be corrected after Friends deletion");
  const corrected = await h.social.getProfile("a");
  assert.deepEqual([corrected.enabled, corrected.handle, corrected.code], [false, undefined, undefined], "age correction does not restore deleted Friends data");
});

test("self-service delete removes unexpired invite links", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("b");
  const inv = (await h.call("POST", "/v1/friends/invites", "a")).body.token;
  await h.call("DELETE", "/v1/friends/me", "a");
  assert.equal(await h.social.get(`invite#${inv}`, "invite"), null);
  await h.call("POST", "/v1/friends/requests", "b", { invite: inv });
  assert.equal((await h.call("GET", "/v1/friends", "b")).body.outgoing.length, 0);
});
