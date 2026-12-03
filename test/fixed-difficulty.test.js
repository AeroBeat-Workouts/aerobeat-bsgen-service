// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createLocalActivityStore, createLocalRatingStore } from "../src/local/settings-picks.js";
import { createAccounts } from "../src/domain/accounts.js";
import { createApi } from "../src/api/handler.js";
import { normalizeEvent, communityTotals } from "../src/domain/activity.js";
import { applyEvent, weekOf } from "../src/domain/friend-activity.js";
import { applyPlay, ratingView } from "../src/domain/rating.js";
import { FIXED_LEVELS, normalizeDifficulty } from "../src/domain/difficulty.js";

const fixed = { mode: "fixed", level: "Hard" };
const play = { kind: "song_play", song: "beatsaver:1", ratingKey: "flow-vr", durationSec: 180, completed: true,
  sections: [{ stars: 4, notes: 30, s: 0.95 }], score: { points: 4000 }, calories: 25, hits: 30 };
async function harness() {
  const root = await mkdtemp(join(tmpdir(), "fixed-"));
  const athletes = createLocalAthleteStore({ root }), activity = createLocalActivityStore({ root }), ratings = createLocalRatingStore({ root });
  const accounts = createAccounts({ athletes, identity: async (t) => t ? { identity: "test:amy", emailVerified: true } : null });
  const me = await accounts.resolveIdentity("same-token");
  let summary = null, writes = 0;
  const api = createApi({ pipeline: /** @type {any} */ ({}), ...accounts, activity,
    ratings: { get: ratings.get, put: async (...args) => { writes++; await ratings.put(...args); } },
    friendActivity: /** @type {any} */ ({ onActivity: async (e) => { summary = applyEvent(summary, e); } }) });
  const call = async (method, path, body, token = "same-token") => {
    const r = await api.handle({ method, path, body, headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { status: r.status, body: /** @type {any} */ (r.body) };
  };
  return { call, athletes, activity, ratings, id: me.subject, summary: () => summary, writes: () => writes };
}

suite("fixed difficulty");
test("difficulty validation, defaults and legacy chart labels", () => {
  assert.deepEqual(normalizeDifficulty(undefined), { mode: "automatic" });
  for (const level of FIXED_LEVELS) assert.deepEqual(normalizeDifficulty({ mode: "fixed", level }), { mode: "fixed", level });
  for (const bad of [null, [], "Hard", {}, { mode: "fixed" }, { mode: "fixed", level: "expert" }, { mode: "other" }]) {
    assert.throws(() => normalizeDifficulty(bad), { code: "invalid_request" });
  }
  assert.deepEqual(normalizeEvent(play, "a", () => 0).difficulty, { mode: "automatic" });
  assert.equal(normalizeEvent({ ...play, difficulty: "ExpertPlus" }, "a", () => 0).difficulty, "ExpertPlus");
});
test("fixed domain play returns the exact record without rating or blend changes", () => {
  const rec = applyPlay(null, play, { now: 0, playSeconds30d: { "flow-vr": 180 } }).record;
  const snapshot = structuredClone(rec);
  const out = applyPlay(rec, { ...play, difficulty: fixed, rating: { R: 10 } }, { now: 99e9, playSeconds30d: { "boxing-vr": 1000 } });
  assert.equal(out.record, rec); assert.deepEqual(rec, snapshot);
  assert.equal(out.before, null); assert.equal(out.after, null);
});
test("authoritative account gates fixed activity; spoofed tier ignored; downgrade is immediate", async () => {
  const h = await harness();
  const event = { ...play, difficulty: fixed, tier: "paid", paid: true };
  assert.equal((await h.call("POST", "/v1/activity", event, "")).status, 401);
  assert.equal((await h.call("POST", "/v1/activity", event)).status, 403);
  assert.equal((await h.activity.recent(h.id, "1970")).length, 0);
  await h.athletes.setTier(h.id, "paid");
  const me = (await h.call("GET", "/v1/me")).body;
  assert.equal(me.tier, "paid"); assert.equal(me.paid, undefined);
  assert.equal((await h.call("POST", "/v1/activity", event)).status, 201);
  await h.athletes.setTier(h.id, "admin");
  assert.equal((await h.call("POST", "/v1/activity", event)).status, 403, "entitlement is exactly paid, not an admin role");
  await h.athletes.setTier(h.id, "free");
  assert.equal((await h.call("POST", "/v1/plays", event)).status, 403);
  assert.equal((await h.call("POST", "/v1/activity", { ...play, difficulty: { mode: "automatic" } })).status, 201);
});
test("fixed records exercise and returns current rating unchanged, excluded from future blend weights", async () => {
  const h = await harness(); await h.athletes.setTier(h.id, "paid");
  await h.call("POST", "/v1/activity", play);
  const before = await h.ratings.get(h.id), count = h.writes();
  const result = await h.call("POST", "/v1/activity", { ...play, durationSec: 600, difficulty: fixed, rating: { R: 10 }, sections: [{ stars: 10, notes: 10000, s: 1 }] });
  assert.equal(result.status, 201); assert.deepEqual(result.body.rating, ratingView(before));
  assert.deepEqual(await h.ratings.get(h.id), before); assert.equal(h.writes(), count);
  const events = await h.activity.recent(h.id, "1970"), e = events.find((x) => x.difficulty?.mode === "fixed");
  assert.ok(e); assert.equal(e.calories, 25); assert.deepEqual(e.score, play.score); assert.equal(e.rating, undefined);
  assert.equal(h.summary().streakDays, 1);
  const w = h.summary().weeks[weekOf(e.at.slice(0, 10))];
  assert.equal(w.minutes, 13); assert.equal(w.songs, 2); assert.equal(h.summary().recent.length, 2);
  assert.deepEqual(communityTotals(events).global, { athletes: 1, plays: 2, minutes: 13, punches: 0, hits: 60 });
  await h.call("POST", "/v1/activity", { ...play, difficulty: { mode: "automatic" } });
  assert.equal((await h.ratings.get(h.id)).playSeconds30d["flow-vr"], 360, "fixed minutes never enter a later Automatic blend");
});
test("fixed play without sections returns the current empty rating without creating a record", async () => {
  const h = await harness(); await h.athletes.setTier(h.id, "paid");
  const result = await h.call("POST", "/v1/activity", { kind: "song_play", song: "beatsaver:1", difficulty: fixed, durationSec: 120 });
  assert.equal(result.status, 201); assert.deepEqual(result.body.rating, ratingView(null));
  assert.equal(await h.ratings.get(h.id), null); assert.equal(h.writes(), 0);
});
test("missing and legacy string activity keep Automatic rating updates; malformed objects reject", async () => {
  const h = await harness();
  for (const difficulty of [undefined, "Hard", { mode: "automatic" }]) {
    assert.equal((await h.call("POST", "/v1/activity", { ...play, difficulty })).status, 201);
  }
  assert.equal(h.writes(), 3); assert.equal((await h.ratings.get(h.id)).ratings["flow-vr"].sections, 3);
  assert.equal((await h.call("POST", "/v1/activity", { ...play, difficulty: { mode: "fixed", level: "nope" } })).status, 400);
});
