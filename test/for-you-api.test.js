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

async function withServer(run, { blocked = new Set(), invalid = new Set(), count = 8, snapshot = false } = {}) {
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
    nps: [2, 3, 4, 2.5][i % 4], npsDifficulty: "Expert", available: true, nsfw: false, explicit: false,
    beatSaverDownloads: i < 4 ? 10 : 100,
  }]));
  let now = Date.parse("2026-12-06T12:00:00Z");
  const nextDay = () => { now += 86_400_000; };
  const identities = {
    free: { subject: "free", tier: "free", verified: true },
    dev: { subject: "dev", tier: "free", roles: ["dev"], verified: true },
    paid: { subject: "paid", tier: "paid", verified: true },
    admin: { subject: "admin", tier: "admin", verified: true },
    service: { subject: "admin-token", tier: "admin", verified: true },
    terminated: { subject: "terminated", tier: "paid", verified: true },
  };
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
  const songs = {};
  if (snapshot) for (const [id, row] of info) {
    row.sourceVersionHash = 'a'.repeat(40);
    songs[id] = { ...row, provider: 'beatsaver', mapId: id.slice(10), artistKeys: [row.artist],
      genres: row.tags, styles: [], popularity: 1 / parseInt(id.slice(10), 16) };
  }
  const api = createApi({
    readRecsSnapshot: snapshot ? async date => ({ schemaVersion: 1, date, builtAt: new Date(now).toISOString(), songs, artists: {}, genres: {} }) : undefined,
    pipeline, activity, picks, settings, music, playlists, isKnownPublicSong, forYouNow: () => now,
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
    await run({ get, call, activity, picks, info, calls, playlists, settings, nextDay });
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

for (const snapshot of [false, true]) {
  const version = snapshot ? 'v2' : 'v1';
  for (const [label, rating] of Object.entries({
    flagged: { explicit: true, nsfw: true }, legacyFlagged: { nsfw: true },
    unknownFlagged: { explicit: 'unknown', nsfw: true }, explicitOnly: { explicit: true },
    explicit: { explicit: true, nsfw: false }, conflict: { explicit: false, nsfw: true },
  })) {
    test(`${version} rejects ${label} rating before saving`, async () => {
      await withServer(async ({ get, activity, info, calls, nextDay }) => {
        // All three songs are needed for a 15-minute workout.
        info.get('beatsaver:3').nps = 2.5;
        const { explicit, nsfw, ...song } = info.get('beatsaver:1');
        info.set('beatsaver:1', { ...song, ...rating });
        const check = async () => {
          assert.equal((await get('paid')).body.state, 'insufficient_catalog');
          assert.equal((await activity.getMixes('paid')).length, 0);
        };
        await check();
        assert.equal(calls.length, 3);
        if (!snapshot) {
          await check(); // warm cache
          assert.equal(calls.length, 3);
          nextDay();
          await check(); // expired cache
          assert.equal(calls.length, 6);
        }
        info.set('beatsaver:1', { ...song, explicit, nsfw });
        nextDay();
        valid((await get('paid')).body.workout);
      }, { count: 3, snapshot });
    });
  }

  for (const flags of [{}, { nsfw: false }]) {
    test(`${version} accepts legacy rows with nsfw=${flags.nsfw} for generation and replay`, async () => {
      await withServer(async ({ get, info, activity }) => {
        for (const song of info.values()) {
          delete song.explicit;
          delete song.nsfw;
          Object.assign(song, flags);
        }
        const { workout } = (await get('paid')).body;
        valid(workout);
        const id = `beatsaver:${workout.songs[0].mapId}`;
        await activity.putSongInfo(id, flags);
        assert.equal((await get('paid')).body.workout.id, workout.id);
        for (const block of [{ explicit: true }, { nsfw: true }, { available: false }]) {
          await activity.putSongInfo(id, { ...flags, ...block });
          assert.deepEqual((await get('paid')).body.mixes, []);
        }
        await activity.putSongInfo(id, flags);
        assert.equal((await get('paid')).body.workout.id, workout.id);
      }, { snapshot });
    });
  }

  test(`${version} builds and reopens an unrated mix but hides it when flagged explicit`, async () => {
    await withServer(async ({ get, activity, info }) => {
      for (const song of info.values()) {
        song.explicit = 'unknown';
        delete song.nsfw;
      }
      const { workout } = (await get('paid')).body;
      valid(workout);
      assert.equal((await get('paid')).body.workout.id, workout.id);
      const id = `beatsaver:${workout.songs[0].mapId}`;
      const row = await activity.getSongInfo(id);
      assert.equal(row.explicit, 'unknown');
      assert.equal(row.nsfw, undefined);
      await activity.putSongInfo(id, { ...row, explicit: true, nsfw: true });
      const reopened = (await get('paid')).body;
      assert.equal(reopened.workout, null);
      assert.deepEqual(reopened.mixes, []);
      await activity.putSongInfo(id, row);
      assert.equal((await get('paid')).body.workout.id, workout.id);
    }, { snapshot });
  });
}

test('v2 accepts live ExpertPlus at 6 NPS but not above it', async () => {
  await withServer(async ({ get, activity, info }) => {
    info.get('beatsaver:1').nps = 4.5;
    const peak = info.get('beatsaver:2');
    Object.assign(peak, { npsDifficulty: 'ExpertPlus', nps: 6.001 });
    info.get('beatsaver:3').nps = 5;
    assert.equal((await get('paid')).body.state, 'insufficient_catalog');
    assert.equal((await activity.getMixes('paid')).length, 0);
    peak.nps = 6;
    const { workout } = (await get('paid')).body;
    valid(workout);
    assert.equal(workout.algorithmVersion, 'for-you-v2');
    const song = workout.songs.find(s => s.mapId === '2');
    assert.equal(song.npsDifficulty, 'ExpertPlus');
    assert.equal(song.nps, 6);
  }, { count: 3, snapshot: true });
});

test('v2 checks live versions, persists private reasons and excludes the previous mix', async () => {
  await withServer(async ({ get, activity, info, calls, nextDay, picks }) => {
    assert.equal((await get('free')).status, 403);
    assert.equal(calls.length, 0);
    picks.list = async () => [{ song: 'beatsaver:4', addedAt: '2026-12-05T12:00:00Z', via: 'pick' }];
    info.get('beatsaver:1').sourceVersionHash = 'b'.repeat(40);
    info.get('beatsaver:2').nsfw = true;
    info.get('beatsaver:3').available = false;
    const first = await get('paid');
    assert.equal(first.status, 200);
    const { workout } = first.body;
    valid(workout);
    assert.equal(workout.algorithmVersion, 'for-you-v2');
    assert.equal(workout.basis, 'taste');
    assert.equal(workout.cover, workout.songs[0].coverVariants.png);
    assert.ok(workout.songs.every(s => !['1','2','3'].includes(s.mapId) && !('reason' in s)));
    const saved = (await activity.getMixes('paid'))[0];
    assert.ok(saved.songs.every(s => s.reason));
    assert.deepEqual(saved.songs.filter(s => s.discovery).map(s => s.mapId), ['4']);
    assert.ok(first.body.mixes.flatMap(m => m.songs).every(s => !('discovery' in s)));
    assert.ok(workout.songs.every(s => !('discovery' in s)));
    assert.deepEqual((await get('paid')).body, first.body);
    assert.equal(calls.length, 12);
    nextDay();
    const second = (await get('paid')).body;
    valid(second.workout);
    assert.equal(second.mixes.length, 2);
    assert.ok(second.workout.songs.every(s => !workout.songs.some(t => s.mapId === t.mapId)));
  }, { count: 20, snapshot: true });
});

test('For You mirrors only exact opener covers and preserves ordering on a version miss', async () => {
  await withServer(async ({ get, activity, info }) => {
    for (const row of info.values()) row.sourceVersionHash = 'A'.repeat(40);
    const first = (await get("paid")).body.workout;
    for (const song of first.songs) {
      const base = `https://api.aerobeat-workouts.com/v1/song-covers/beatsaver/${song.mapId}-${'a'.repeat(40)}`;
      assert.equal(song.cover, `${base}.256.png`);
      assert.deepEqual(song.coverVariants, { png: song.cover, ktx256: `${base}.256.ktx2`, ktx512: `${base}.512.ktx2` });
    }
    assert.equal(first.cover, first.songs[0].cover);
    assert.deepEqual(first.coverVariants, first.songs[0].coverVariants);
    const opener = `beatsaver:${first.songs[0].mapId}`;
    const { cover, coverVariants, ...plain } = first.songs[0];
    for (const sourceVersionHash of ['b'.repeat(40), undefined]) {
      await activity.putSongInfo(opener, { ...await activity.getSongInfo(opener), sourceVersionHash });
      const { workout: next, mixes } = (await get("paid")).body;
      assert.equal(next.id, first.id);
      assert.equal(next.cover, undefined);
      assert.equal(next.coverVariants, undefined);
      assert.deepEqual(next.songs, [plain, ...first.songs.slice(1)]);
      assert.deepEqual(mixes, [next]);
    }
  });
});

test("For You requires Pro or admin; private mixes share only the provider cache", async () => {
  await withServer(async ({ get, calls }) => {
    assert.equal((await get()).status, 401);
    assert.equal((await get("service")).status, 401);
    for (const token of ["free", "dev"]) assert.equal((await get(token)).status, 403);
    assert.equal(calls.length, 0);
    const ids = new Set();
    for (const token of ["paid", "admin"]) {
      const r = await get(token);
      assert.equal(r.status, 200);
      assert.equal(r.cache, "private, no-store");
      assert.equal(r.body.state, "ready");
      assert.equal(r.body.basis, "popular-fallback");
      valid(r.body.workout);
      assert.deepEqual(r.body.mixes, [r.body.workout]);
      assert.equal(r.body.workout.date, "2026-12-06");
      assert.ok(typeof r.body.workout.id === "string" && r.body.workout.id.length > 0);
      assert.ok(!r.body.workout.id.includes(token));
      ids.add(r.body.workout.id);
    }
    assert.equal(ids.size, 2);
    assert.equal(calls.length, 8, "one fresh metadata fetch per known map, not per athlete");
    assert.ok(calls.every((song) => song.startsWith("beatsaver:")));
  });
});

test("first open fixes the daily mix; only the latest seven opened mixes replay newest first", async () => {
  await withServer(async ({ get, activity, nextDay }) => {
    const opened = [];
    for (const day of [6, 7, 9, 10, 11, 12, 13, 14]) {
      if (day === 9) nextDay(); // No open on the eighth, so no backfilled mix.
      const { body } = await get("paid");
      assert.equal(body.state, "ready");
      valid(body.workout);
      assert.equal(body.workout.date, `2026-12-${String(day).padStart(2, "0")}`);
      assert.ok(!opened.some(mix => mix.id === body.workout.id));
      const previous = new Set(opened[0]?.songs.map(song => song.mapId));
      assert.ok(body.workout.songs.every(song => !previous.has(song.mapId)));
      opened.unshift(body.workout);
      assert.deepEqual(body.mixes, opened.slice(0, 7));
      if (day === 6) {
        await activity.add({ athleteId: "paid", at: "2026-12-06T11:59:00Z", id: "owned-play", schema: 3, kind: "song_play", song: "beatsaver:1", completed: true });
        assert.deepEqual((await get("paid")).body, body);
      }
      nextDay();
    }
    assert.equal((await activity.getMixes("paid")).length, 7);
  }, { count: 40 });
});

test("generated Pro workout saves a private ordered snapshot independent of later mixes", async () => {
  await withServer(async ({ get, call, nextDay, picks }) => {
    const generated = await get("paid");
    assert.equal(generated.body.state, "ready");
    const refs = generated.body.workout.songs.map(({ provider, mapId }) => ({ provider, mapId }));
    const saved = await call("POST", "/v1/music/playlists", "paid", { title: generated.body.workout.title, songs: refs });
    assert.equal(saved.status, 201);
    assert.deepEqual(saved.body.songs, refs);
    assert.deepEqual(saved.body.shares, []);
    nextDay();
    assert.notDeepEqual((await get("paid")).body.workout.songs, generated.body.workout.songs);
    const library = await call("GET", "/v1/music", "paid");
    assert.equal(library.status, 200);
    assert.deepEqual(library.body.playlists[0].songs, refs);
    assert.equal(library.body.playlists[0].id, saved.body.id);
    assert.deepEqual((await call("GET", "/v1/music", "free")).body.playlists, []);
    assert.deepEqual(await picks.list("paid"), []);
    assert.equal(await picks.countedToday("paid"), 0);
    assert.equal((await call("POST", "/v1/music/playlists", undefined, { title: "For You", songs: refs })).status, 401);
  });
});

test("public BeatSaver chart packages and picks are guest/free; private delivery stays gated", async () => {
  const blocked = new Set();
  await withServer(async ({ get, call, activity, picks, info }) => {
    const workout = (await get("paid")).body.workout;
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
    const ready = await get("paid");
    assert.equal(ready.status, 200);
    assert.ok(ready.body.workout.songs.every((song) => !["1", "2"].includes(song.mapId)));
    for (const id of ["3", "4", "5", "6", "7", "8"]) blocked.add(id);
    const empty = await get("paid");
    assert.equal(empty.body.state, "insufficient_catalog");
    assert.equal(empty.body.workout, null);
    assert.deepEqual(empty.body.mixes, []);
  }, { blocked, invalid: new Set(["2"]) });
});

test("a takedown hides the entire prior mix without changing today's mix", async () => {
  const blocked = new Set();
  await withServer(async ({ get, nextDay }) => {
    const first = (await get("paid")).body.workout;
    nextDay();
    const { workout, mixes } = (await get("paid")).body;
    assert.deepEqual(mixes, [workout, first]);
    blocked.add(first.songs[1].mapId);
    const replay = await get("paid");
    assert.deepEqual(replay.body.workout, workout);
    assert.deepEqual(replay.body.mixes, [workout]);
  }, { blocked });
});

test("old plays cannot crowd valid popular fallback out of the probe pool", async () => {
  await withServer(async ({ get, activity, info }) => {
    const oldAt = "2026-09-06T12:00:00Z";
    for (let i = 1; i <= 24; i++) {
      const song = `beatsaver:${i.toString(16)}`;
      info.get(song).nps = null;
      await activity.add({ athleteId: "paid", at: oldAt, id: `old-${i}`, schema: 3, kind: "song_play", song, completed: true });
    }
    await activity.putPopularity("30d", [25, 26, 27, 28].map((i) => ({ kind: "song", id: `beatsaver:${i.toString(16)}`, athletes: 100 })));
    const baseline = await get("admin");
    const athlete = await get("paid");
    assert.equal(baseline.body.state, "ready");
    assert.equal(athlete.body.state, "ready");
    assert.equal(athlete.body.basis, "popular-fallback");
    assert.deepEqual(athlete.body.workout.songs, baseline.body.workout.songs);
  }, { count: 28 });
});

test("a full library cannot hide subsequent completed-play taste", async () => {
  await withServer(async ({ get, activity, picks, calls, nextDay }) => {
    for (let i = 1; i <= 24; i++) await picks.add("paid", `beatsaver:${i.toString(16)}`, "pick");
    const before = await get("paid");
    for (let i = 0; i < 10; i++) await activity.add({ athleteId: "paid", at: "2026-12-06T12:01:00Z", id: `new-${i}`, schema: 3, kind: "song_play", song: "beatsaver:19", completed: true });
    nextDay();
    const after = await get("paid");
    assert.equal(after.body.state, "ready");
    assert.equal(after.body.basis, "taste");
    assert.ok(calls.includes("beatsaver:19"), "recent-play identity competes before the 24-probe cap");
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
    assert.equal((await get("paid")).status, 200);
    assert.equal(calls.length, 24);
  }, { count: 80 });
});
