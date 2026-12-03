// @ts-check
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createLocalActivityStore, createLocalPickStore, createLocalSettingsStore } from "../src/local/settings-picks.js";

suite("For You real local HTTP");

async function withServer(run, { blocked = new Set(), invalid = new Set(), count = 8 } = {}) {
  const root = await mkdtemp(join(tmpdir(), "for-you-http-"));
  const activity = createLocalActivityStore({ root });
  const picks = createLocalPickStore({ root });
  const settings = createLocalSettingsStore({ root });
  const calls = [];
  const catalog = Array.from({ length: count }, (_, i) => ({ provider: "beatsaver", mapId: (i + 1).toString(16) }));
  const info = new Map(catalog.map((ref, i) => [`beatsaver:${ref.mapId}`, {
    title: `Song ${i}`, artist: `Artist ${i}`, tags: [i < 4 ? "rock" : "electronic"], seconds: 300,
    nps: [2, 3, 4, 2.5][i % 4], npsDifficulty: "Expert", available: true, nsfw: false,
    beatSaverDownloads: i < 4 ? 10 : 100,
  }]));
  const identities = { free: { subject: "free", tier: "free", verified: true }, paid: { subject: "paid", tier: "paid", verified: true }, terminated: { subject: "terminated", tier: "paid", verified: true } };
  const api = createApi({
    pipeline: /** @type {any} */ ({ async isTakenDown(ref) { return blocked.has(ref.mapId); } }), activity, picks, settings,
    catalogMaps: async () => [...catalog, { provider: "upload", mapId: "private" }, { provider: "youtube", mapId: "private" }],
    fetchSongInfo: async (song) => { calls.push(song); return invalid.has(song.slice(10)) ? { ...info.get(song), nps: null } : info.get(song); },
    resolveIdentity: async (token) => identities[token] ?? null,
    dmca: /** @type {any} */ ({ accountStatus: async (athlete) => ({ terminated: athlete === "terminated" }) }),
  });
  const server = createServer(async (req, res) => {
    const result = await api.handle({ method: req.method, path: req.url, headers: /** @type {any} */ (req.headers) });
    res.writeHead(result.status, { "content-type": "application/json", ...result.headers });
    res.end(JSON.stringify(result.body));
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
    const get = async (token) => {
      const response = await fetch(`${origin}/v1/workouts/for-you`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
      return { status: response.status, cache: response.headers.get("cache-control"), body: await response.json() };
    };
    await run({ get, activity, info, calls });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await rm(root, { recursive: true, force: true });
  }
}

function valid(workout) {
  assert.ok(workout.songs.length >= 3 && workout.songs.length <= 4);
  assert.ok(workout.totalSeconds >= 900 && workout.totalSeconds <= 1500);
  const nps = workout.songs.map((song) => song.nps);
  assert.ok(nps.every((n) => n <= 6));
  assert.ok(nps.filter((n) => n < nps[0]).length <= 1);
  assert.ok(nps.at(-1) < Math.max(...nps));
  for (let i = 1; i < nps.length; i++) assert.ok(nps[i] <= nps[i - 1] + 1.6);
  assert.ok(workout.songs.every((song) => song.provider === "beatsaver"));
}

test("guest, free and paid get a valid public workout; warm reads use provider cache", async () => {
  await withServer(async ({ get, calls }) => {
    for (const token of [undefined, "free", "paid"]) {
      const r = await get(token);
      assert.equal(r.status, 200);
      assert.equal(r.cache, "private, no-store");
      assert.equal(r.body.state, "ready");
      assert.equal(r.body.basis, "popular-fallback");
      valid(r.body.workout);
    }
    assert.equal(calls.length, 8, "one fresh metadata fetch per known map, not per athlete");
    assert.ok(calls.every((song) => song.startsWith("beatsaver:")));
  });
});

test("more completed plays change personal taste without changing guest fallback", async () => {
  await withServer(async ({ get, activity }) => {
    const before = await get("free");
    const guest = await get();
    await activity.add({ athleteId: "free", at: new Date().toISOString(), id: "owned-play", schema: 3, kind: "song_play", song: "beatsaver:1", completed: true });
    const after = await get("free");
    assert.equal(before.body.basis, "popular-fallback");
    assert.equal(after.body.basis, "taste");
    assert.notDeepEqual(after.body.workout.songs, before.body.workout.songs);
    assert.deepEqual((await get()).body, guest.body, "private taste cannot influence a guest response");
  });
});

test("current account standing and removed/unknown metrics remain enforced", async () => {
  const blocked = new Set(["1"]);
  await withServer(async ({ get }) => {
    assert.equal((await get("terminated")).status, 403);
    const ready = await get("free");
    assert.equal(ready.status, 200);
    assert.ok(ready.body.workout.songs.every((song) => !["1", "2"].includes(song.mapId)));
    for (const id of ["3", "4", "5", "6", "7", "8"]) blocked.add(id);
    const empty = await get("free");
    assert.equal(empty.body.state, "insufficient_catalog");
    assert.equal(empty.body.workout, null);
  }, { blocked, invalid: new Set(["2"]) });
});

test("metadata lookups are bounded on a large known catalog", async () => {
  await withServer(async ({ get, calls }) => {
    assert.equal((await get()).status, 200);
    assert.equal(calls.length, 24);
  }, { count: 80 });
});
