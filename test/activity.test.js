// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSettingsStore, createLocalPickStore, createLocalPlaylistStore, createLocalActivityStore } from "../src/local/settings-picks.js";
import { createPlaylists } from "../src/domain/playlists.js";
import { createApi } from "../src/api/handler.js";

async function harness() {
  const root = await mkdtemp(join(tmpdir(), "act-"));
  const settings = createLocalSettingsStore({ root }), picks = createLocalPickStore({ root });
  const store = createLocalPlaylistStore({ root });
  const playlists = createPlaylists({ store, settings });
  const activity = createLocalActivityStore({ root });
  const record = { chartKey: "k", packageSha256: "s", stars: [2] };
  const pipeline = /** @type {any} */ ({ async submit() { return { state: "done", record }; }, async lookup() { return { hit: true, record }; }, async fetchPackage() { return new Uint8Array([1]); } });
  const who = { p1: { subject: "p1", tier: "paid", verified: true }, p2: { subject: "p2", tier: "paid", verified: true }, f: { subject: "f", tier: "free", verified: true } };
  const info = { "beatsaver:edm1": { tags: ["electronic"], bpm: 128, artist: "A" } };
  const api = createApi({ pipeline, settings, picks, playlists, activity, fetchSongInfo: async (s) => /** @type {any} */ (info)[s] ?? null, resolveIdentity: async (t) => /** @type {any} */ (who)[t ?? ""] ?? null });
  const call = (method, path, tok, body) => api.handle({ method, path, headers: tok ? { authorization: `Bearer ${tok}` } : {}, body });
  const today = await playlists.today();
  const day = (n) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const add = async (id, n, songs) => { await store.put({ id, title: id, songs, status: "scheduled", date: day(n), log: [] }); await store.setDay(day(n), id); };
  await add("rock", -3, [{ provider: "beatsaver", mapId: "r1", tags: ["rock"], bpm: 100, artist: "R" }]);
  await add("edm", -2, [{ provider: "beatsaver", mapId: "e2", tags: ["electronic"], bpm: 130, artist: "A" }]);
  await add("newest", -1, [{ provider: "beatsaver", mapId: "n1", tags: ["pop"], bpm: 110 }]);
  return { call, activity, api };
}

suite("activity");

test("events are validated and stored; unknown kinds are refused", async () => {
  const h = await harness();
  assert.equal((await h.call("POST", "/v1/activity", "p1", { kind: "song_play", song: "beatsaver:x", mode: "boxing", input: "vr", durationSec: 200, score: { points: 1000, bogus: 5 } })).status, 201);
  assert.equal((await h.call("POST", "/v1/activity", "p1", { kind: "teleport" })).status, 400);
  assert.equal((await h.call("POST", "/v1/activity", undefined, { kind: "song_play", song: "x" })).status, 401);
  const [e] = await h.activity.recent("p1", "2000");
  assert.deepEqual([e.mode, e.input, e.durationSec, e.score], ["boxing", "vr", 200, { points: 1000 }]);
});

test("For You: Recommended follows taste, Popular from what athletes play, New To You unplayed", async () => {
  const h = await harness();
  await h.call("POST", "/v1/activity", "p2", { kind: "playlist_play", playlist: "rock" });
  await h.call("POST", "/v1/activity", "f", { kind: "playlist_play", playlist: "rock" });
  await h.call("POST", "/v1/activity", "p1", { kind: "song_play", song: "beatsaver:edm1" });
  await h.call("POST", "/v1/activity", "p1", { kind: "playlist_play", playlist: "newest" });
  const r = await h.call("GET", "/v1/playlists/mine", "p1");
  assert.equal(r.status, 200);
  const b = /** @type {any} */ (r.body); const by = Object.fromEntries(b.playlists.map((x) => [x.slot, x.playlist?.id]));
  assert.equal(b.name, "For You");
  assert.equal(by.recommended, "edm", "electronic taste");
  assert.equal(by.popular, "rock", "only playlist anyone played");
  assert.equal(by.new_to_you, "edm", "newest not yet played");
  assert.equal((await h.call("GET", "/v1/playlists/mine", "f")).status, 200);
  assert.equal((await h.call("GET", "/v1/playlists/mine", undefined)).status, 200);
  const pop = /** @type {any} */ ((await h.call("GET", "/v1/stats/popular", "p1")).body);
  assert.equal(pop.playlists[0].id, "rock");
});

test("community totals: weekly athletes per playlist, punches and minutes, global and regional", async () => {
  const h = await harness();
  await h.call("POST", "/v1/activity", "p1", { kind: "song_play", song: "beatsaver:1", playlist: "edm", durationSec: 180, punches: 300, region: "US", mode: "boxing" });
  await h.call("POST", "/v1/activity", "p2", { kind: "song_play", song: "beatsaver:2", playlist: "edm", durationSec: 120, punches: 200, region: "CA" });
  await h.call("POST", "/v1/activity", "f", { kind: "playlist_play", playlist: "rock", region: "US" });
  const r = /** @type {any} */ ((await h.call("GET", "/v1/community", undefined)).body);
  assert.deepEqual(r.global, { athletes: 3, plays: 2, minutes: 5, punches: 500, hits: 500 });
  const q = /** @type {any} */ ((await h.api.handle({ method: "GET", path: "/v1/community", query: { playlist: "edm", region: "US" }, headers: {} })).body);
  assert.equal(q.playlist.athletes, 2); assert.equal(q.region.hidden, true, "under the 50-athlete floor");
  const sq = /** @type {any} */ ((await h.api.handle({ method: "GET", path: "/v1/community", query: { song: "beatsaver:1" }, headers: {} })).body);
  assert.deepEqual(sq.song, { id: "beatsaver:1", athletes: 1, plays: 1, minutes: 3, punches: 300, hits: 300 });
});

test("region floor: a country with 50+ athletes is shown", async () => {
  const { communityTotals } = await import("../src/domain/activity.js");
  const ev = Array.from({ length: 50 }, (_, i) => ({ athleteId: `a${i}`, kind: "song_play", region: "DE", durationSec: 60, hits: 10 }));
  assert.equal(/** @type {any} */ (communityTotals(/** @type {any} */ (ev))).regions.DE.athletes, 50);
  assert.equal(/** @type {any} */ (communityTotals(/** @type {any} */ (ev.slice(1)))).regions.DE, undefined);
});
