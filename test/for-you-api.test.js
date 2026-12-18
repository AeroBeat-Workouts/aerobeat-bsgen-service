// @ts-check
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createMusic } from "../src/domain/music.js";
import { ServiceError } from "../src/domain/errors.js";
import { createPlaylists } from "../src/domain/playlists.js";
import { createLocalPlaylistStore } from "../src/local/settings-picks.js";
import { createLocalActivityStore, createLocalPickStore, createLocalSettingsStore, createLocalSocialStore } from "../src/local/settings-picks.js";

suite("For You real local HTTP");

async function withServer(run, { blocked = new Set(), invalid = new Set(), count = 8 } = {}) {
  const root = await mkdtemp(join(tmpdir(), "for-you-http-"));
  const activity = createLocalActivityStore({ root });
  const picks = createLocalPickStore({ root });
  const settings = createLocalSettingsStore({ root });
  const store = createLocalPlaylistStore({ root });
  const playlists = createPlaylists({ store, settings, now: () => Date.parse("2026-12-06T12:00:00Z") });
  for (const [id, date, status] of [["released", "2026-12-01", "scheduled"], ["future", "2026-12-10", "scheduled"], ["draft", null, "draft"], ["removed", "2026-12-02", "removed"]]) {
    await store.put({ id, title: id, date, status, songs: [{ provider: "beatsaver", mapId: "1", title: "Public song" }], log: [{ by: "private-reviewer" }], ...(status === "removed" ? { removed: { previousStatus: "scheduled", at: "2026-12-03" } } : {}) });
    if (status === "scheduled") await store.setDay(date, id);
  }
  const calls = [];
  const catalog = Array.from({ length: count }, (_, i) => ({ provider: "beatsaver", mapId: (i + 1).toString(16) }));
  const info = new Map(catalog.map((ref, i) => [`beatsaver:${ref.mapId}`, {
    title: `Song ${i}`, artist: `Artist ${i}`, tags: [i < 4 ? "rock" : "electronic"], seconds: 300,
    nps: [2, 3, 4, 2.5][i % 4], npsDifficulty: "Expert", available: true, nsfw: false,
    beatSaverDownloads: i < 4 ? 10 : 100,
  }]));
  const identities = { free: { subject: "free", tier: "free", verified: true }, paid: { subject: "paid", tier: "paid", verified: true }, terminated: { subject: "terminated", tier: "paid", verified: true } };
  const pipeline = /** @type {any} */ ({
    async isTakenDown(ref) { return blocked.has(ref.mapId); },
    async storedBeatSaverChart(id, hash) {
      return { ready: !blocked.has(id) && hash === 'a'.repeat(40), beatsaverDifficulties: [] };
    },
    async hasSongCovers() { return true; },
    async lookup(ref) {
      if (blocked.has(ref.mapId)) throw new ServiceError("taken_down", "Removed map");
      return { hit: true, record: { packageSha256: "synthetic-local-chart", chartKey: "synthetic-local-chart" } };
    },
    async fetchPackage() { return new TextEncoder().encode(JSON.stringify({ charts: true })); },
    async submit(ref) { if (blocked.has(ref.mapId)) throw new ServiceError("taken_down", "Removed map"); return { state: "queued", jobId: "synthetic-local-job", chartKey: "synthetic-local-chart" }; },
    async jobStatus() { throw new Error("unexpected job read"); },
  });
  const isKnownPublicSong = async (ref) => {
    if (!catalog.some((song) => song.provider === ref.provider && song.mapId === ref.mapId)) return false;
    const cached = await activity.getSongInfo(`beatsaver:${ref.mapId}`);
    return cached?.available === true && cached.nsfw !== true;
  };
  const music = createMusic({
    social: createLocalSocialStore({ root }), picks, settings, pipeline,
    blobs: /** @type {any} */ ({}), files: /** @type {any} */ ({}),
    takedowns: { get: async (_provider, id) => blocked.has(id) ? { removed: true } : null },
    isKnownPublicSong,
  });
  const api = createApi({
    pipeline, activity, picks, settings, music, playlists, isKnownPublicSong,
    catalogMaps: async () => [...catalog, { provider: "upload", mapId: "private" }, { provider: "youtube", mapId: "private" }],
    fetchSongInfo: async (song) => { calls.push(song); return invalid.has(song.slice(10)) ? { ...info.get(song), nps: null } : info.get(song); },
    resolveIdentity: async (token) => identities[token] ?? null,
    dmca: /** @type {any} */ ({ accountStatus: async (athlete) => ({ terminated: athlete === "terminated" }) }),
  });
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const result = await api.handle({ method: req.method, path: req.url, headers: /** @type {any} */ (req.headers), body: raw ? JSON.parse(raw) : undefined });
    res.writeHead(result.status, { "content-type": "application/json", ...result.headers });
    res.end(result.body instanceof Uint8Array ? result.body : JSON.stringify(result.body));
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
    const call = async (method, path, token, body) => {
      const response = await fetch(`${origin}${path}`, { method,
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, cache: response.headers.get("cache-control"), body: await response.json() };
    };
    const get = (token) => call("GET", "/v1/workouts/for-you", token);
    await run({ get, call, activity, picks, info, calls, playlists, settings });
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

test("guest archive, released projection, legacy For You and public Library isolate private state", async () => {
  await withServer(async ({ call, picks, playlists, activity }) => {
    await picks.add("paid", "upload:private", "pick");
    await activity.putSongInfo("beatsaver:1", { available: true, nsfw: false });
    const originalList = picks.list, originalRecent = activity.recent;
    picks.list = async () => { throw new Error("guest read private picks"); };
    activity.recent = async () => { throw new Error("guest read private history"); };
    const archive = await call("GET", "/v1/playlists");
    assert.equal(archive.status, 200);
    assert.deepEqual(archive.body.playlists.map(p => p.id), ["removed", "released"]);
    assert.deepEqual(archive.body.playlists[0].songs, []);
    const released = await call("GET", "/v1/playlists/released");
    assert.equal(released.status, 200); assert.equal(released.body.log, undefined);
    for (const id of ["future", "draft"]) assert.equal((await call("GET", `/v1/playlists/${id}`)).status, 404);
    assert.equal(await playlists.isServed("beatsaver:1", null, "any"), true);
    const mine = await call("GET", "/v1/playlists/mine");
    assert.equal(mine.status, 200); assert.equal(mine.body.name, "For You");
    const library = await call("GET", "/v1/library");
    assert.equal(library.status, 200);
    assert.deepEqual(library.body.songs, Array.from({ length: 8 }, (_, i) => ({ song: `beatsaver:${i + 1}`, via: "catalog" })), "fresh public metadata fills missing cached song-info without private reads");
    assert.equal((await call("GET", "/v1/music")).status, 401);
    assert.equal((await call("GET", "/v1/maps/upload/private/audio")).status, 401);
    picks.list = originalList; activity.recent = originalRecent;
    assert.deepEqual((await call("GET", "/v1/library", "paid")).body.songs.map(s => s.song), ["upload:private"]);
    assert.equal((await call("GET", "/v1/library", "terminated")).status, 403);
  });
});

test('For You mirrors only exact opener covers and preserves ordering on a version miss', async () => {
  await withServer(async ({ get, activity, info }) => {
    for (const row of info.values()) row.sourceVersionHash = 'A'.repeat(40);
    const first = (await get()).body.workout;
    for (const song of first.songs) {
      const base = `https://api.aerobeat-workouts.com/v1/song-covers/beatsaver/${song.mapId}-${'a'.repeat(40)}`;
      assert.equal(song.cover, `${base}.256.png`);
      assert.deepEqual(song.coverVariants, { png: song.cover, ktx256: `${base}.256.ktx2`, ktx512: `${base}.512.ktx2` });
    }
    assert.equal(first.cover, first.songs[0].cover);
    assert.deepEqual(first.coverVariants, first.songs[0].coverVariants);
    const opener = `beatsaver:${first.songs[0].mapId}`;
    await activity.putSongInfo(opener, { ...await activity.getSongInfo(opener), sourceVersionHash: 'b'.repeat(40) });
    const next = (await get()).body.workout;
    assert.equal(next.cover, undefined);
    assert.equal(next.coverVariants, undefined);
    const { cover, coverVariants, ...plain } = first.songs[0];
    assert.deepEqual(next.songs, [plain, ...first.songs.slice(1)]);
  });
});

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

test("generated free workout saves a private ordered snapshot independent of later taste", async () => {
  await withServer(async ({ get, call, activity, picks }) => {
    const generated = await get("free");
    assert.equal(generated.body.state, "ready");
    const refs = generated.body.workout.songs.map(({ provider, mapId }) => ({ provider, mapId }));
    const saved = await call("POST", "/v1/music/playlists", "free", { title: generated.body.workout.title, songs: refs });
    assert.equal(saved.status, 201);
    assert.deepEqual(saved.body.songs, refs);
    assert.deepEqual(saved.body.shares, []);
    await activity.add({ athleteId: "free", at: new Date().toISOString(), id: "new-private-taste", schema: 3, kind: "song_play", song: "beatsaver:1", completed: true });
    assert.notDeepEqual((await get("free")).body.workout.songs, generated.body.workout.songs);
    const library = await call("GET", "/v1/music", "free");
    assert.equal(library.status, 200);
    assert.deepEqual(library.body.playlists[0].songs, refs);
    assert.equal(library.body.playlists[0].id, saved.body.id);
    assert.deepEqual((await call("GET", "/v1/music", "paid")).body.playlists, []);
    assert.deepEqual(await picks.list("free"), []);
    assert.equal(await picks.countedToday("free"), 0);
    assert.equal((await call("POST", "/v1/music/playlists", undefined, { title: "For You", songs: refs })).status, 401);
  });
});

test("public BeatSaver chart packages and picks are guest/free; private delivery stays gated", async () => {
  const blocked = new Set();
  await withServer(async ({ get, call, activity, picks, info }) => {
    const workout = (await get()).body.workout;
    const song = workout.songs[0];
    for (const token of [undefined, "free", "paid"]) {
      const chart = await call("GET", `/v1/maps/beatsaver/${song.mapId.toUpperCase()}/package`, token);
      assert.equal(chart.status, 200);
      assert.deepEqual(chart.body, { charts: true });
    }
    assert.equal((await call("GET", `/v1/maps/beatsaver/${song.mapId}/package`, "terminated")).status, 403);
    assert.equal((await call("GET", "/v1/maps/beatsaver/ffff/package")).status, 200, "a normally resolved public ref need not be in the recommendation catalog");
    info.set(`beatsaver:${song.mapId}`, { available: false });
    await activity.putSongInfo(`beatsaver:${song.mapId}`, { available: false });
    assert.equal((await call("GET", `/v1/maps/beatsaver/${song.mapId}/package`)).status, 403);
    info.set(`beatsaver:${song.mapId}`, { available: true, nsfw: true });
    await activity.putSongInfo(`beatsaver:${song.mapId}`, { available: true, nsfw: true });
    assert.equal((await call("GET", `/v1/maps/beatsaver/${song.mapId}/package`)).status, 403);
    await activity.putSongInfo(`beatsaver:${song.mapId}`, { available: true, nsfw: false });
    info.set(`beatsaver:${song.mapId}`, { available: true, nsfw: false });
    blocked.add(song.mapId.toLowerCase());
    assert.equal((await call("GET", `/v1/maps/beatsaver/${song.mapId}/package`)).status, 410);
    assert.equal((await call("POST", "/v1/picks", undefined, song)).status, 410);
    assert.ok((await call("GET", "/v1/library")).body.songs.every(row => row.song !== `beatsaver:${song.mapId}`));
    for (const provider of ["youtube", "upload"]) {
      assert.equal((await call("GET", `/v1/maps/${provider}/private/package`)).status, 403);
      assert.equal((await call("GET", `/v1/maps/${provider}/private/package`, "free")).status, 403);
    }
    assert.equal((await call("GET", "/v1/maps/youtube/private/audio")).status, 401);
    assert.equal((await call("GET", "/v1/maps/youtube/private/audio", "free")).status, 403);
    assert.equal((await call("POST", "/v1/picks", "free", { provider: "beatsaver", mapId: "2" })).status, 202, "ordinary Flow ignores the obsolete zero-allowance pick gate");
    assert.deepEqual((await picks.list("free")).map(row => row.song), ["beatsaver:2"]);
    assert.equal(await picks.countedToday("free"), 1, "legacy history count is retained but is not an admission cap");
  }, { blocked });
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

test("old plays cannot crowd valid popular fallback out of the probe pool", async () => {
  await withServer(async ({ get, activity, info }) => {
    const oldAt = new Date(Date.now() - 90 * 86_400_000).toISOString();
    for (let i = 1; i <= 24; i++) {
      const song = `beatsaver:${i.toString(16)}`;
      info.get(song).nps = null;
      await activity.add({ athleteId: "free", at: oldAt, id: `old-${i}`, schema: 3, kind: "song_play", song, completed: true });
    }
    await activity.putPopularity("30d", [25, 26, 27, 28].map((i) => ({ kind: "song", id: `beatsaver:${i.toString(16)}`, athletes: 100 })));
    const guest = await get();
    const athlete = await get("free");
    assert.equal(guest.body.state, "ready");
    assert.equal(athlete.body.state, "ready");
    assert.deepEqual(athlete.body.workout, guest.body.workout);
  }, { count: 28 });
});

test("a full library cannot hide subsequent completed-play taste", async () => {
  await withServer(async ({ get, activity, picks, calls }) => {
    for (let i = 1; i <= 24; i++) await picks.add("free", `beatsaver:${i.toString(16)}`, "pick");
    const before = await get("free");
    for (let i = 0; i < 10; i++) await activity.add({ athleteId: "free", at: new Date().toISOString(), id: `new-${i}`, schema: 3, kind: "song_play", song: "beatsaver:19", completed: true });
    const after = await get("free");
    assert.equal(after.body.state, "ready");
    assert.ok(calls.includes("beatsaver:19"), "recent-play identity competes before the24-probe cap");
    assert.notDeepEqual(after.body.workout.songs, before.body.workout.songs);
    assert.ok(after.body.workout.songs.some((song) => song.mapId === "19"));
  }, { count: 28 });
});

test("signed-in public picks remain in paid and free personal Library without song caps", async () => {
  await withServer(async ({ call, picks, settings }) => {
    await settings.set({ "tiers.free.dailyNewSongs": 0, "tiers.paid.dailyNewSongs": 1 });
    for (const token of ["paid", "free"]) {
      const before = await call("GET", "/v1/library", token);
      assert.equal(before.status, 200); assert.deepEqual(before.body.songs, []);
      for (const mapId of ["1", "2", "3"]) {
        const picked = await call("POST", "/v1/picks", token, { provider: "beatsaver", mapId });
        assert.equal(picked.status, 202); assert.equal(picked.body.counted, false);
      }
      const after = await call("GET", "/v1/library", token);
      assert.equal(after.status, 200);
      assert.deepEqual(after.body.songs.map(row => row.song), ["beatsaver:1", "beatsaver:2", "beatsaver:3"]);
      assert.deepEqual((await picks.list(token)).map(row => row.song), after.body.songs.map(row => row.song));
    }
    assert.equal((await call("POST", "/v1/picks", "free", { provider: "beatsaver", mapId: "ABC", via: "recommended" })).status, 202);
    const history = (await call("GET", "/v1/library", "free")).body.songs;
    assert.equal(history.at(-1).song, "beatsaver:abc"); assert.equal(history.at(-1).via, "recommended");
    assert.equal((await call("GET", "/v1/library", "paid")).body.songs.length, 3, "one account's pick must not enter another account's Library");
  });
});

test("metadata lookups are bounded on a large known catalog", async () => {
  await withServer(async ({ get, calls }) => {
    assert.equal((await get()).status, 200);
    assert.equal(calls.length, 24);
  }, { count: 80 });
});
