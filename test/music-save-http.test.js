// @ts-check
// Genuine loopback HTTP, product handler/domain and local file stores. Synthetic only.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createMusic } from "../src/domain/music.js";
import { createLocalSocialStore, createLocalPickStore, createLocalSettingsStore, createLocalActivityStore } from "../src/local/settings-picks.js";

suite("private playlist save HTTP");

async function withServer(run) {
  const root = await mkdtemp(join(tmpdir(), "music-save-http-"));
  const social = createLocalSocialStore({ root }), picks = createLocalPickStore({ root });
  const settings = createLocalSettingsStore({ root }), activity = createLocalActivityStore({ root });
  const removed = new Set();
  const catalog = new Set(["abc", "def", "bad", "123"]);
  await activity.putSongInfo("beatsaver:abc", { available: true, nsfw: false });
  await activity.putSongInfo("beatsaver:def", { available: true, nsfw: false });
  await activity.putSongInfo("beatsaver:bad", { available: false });
  const probes = [];
  const music = createMusic({ social, picks, settings,
    blobs: /** @type {any} */ ({}), files: /** @type {any} */ ({}),
    pipeline: { submit: async () => { throw new Error("Save must not generate"); }, jobStatus: async () => { throw new Error("unexpected job read"); } },
    takedowns: { get: async (provider, id) => removed.has(`${provider}:${id}`) ? { removed: true } : null },
    isKnownPublicSong: async (ref) => {
      probes.push(ref);
      if (!catalog.has(ref.mapId)) return false;
      const info = await activity.getSongInfo(`beatsaver:${ref.mapId}`);
      return info?.available === true && info.nsfw !== true;
    },
  });
  const identities = { free: { subject: "free", tier: "free", verified: true }, paid: { subject: "paid", tier: "paid", verified: true }, admin: { subject: "admin", tier: "admin", verified: true }, terminated: { subject: "terminated", tier: "paid", verified: true } };
  const api = createApi({ pipeline: /** @type {any} */ ({}), music, picks, settings,
    resolveIdentity: async (token) => identities[token] ?? null,
    dmca: /** @type {any} */ ({ accountStatus: async (a) => ({ terminated: a === "terminated" }) }),
  });
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const result = await api.handle({ method: req.method, path: req.url, headers: /** @type {any} */ (req.headers), body: raw ? JSON.parse(raw) : undefined });
    res.writeHead(result.status, { "content-type": "application/json", ...result.headers });
    res.end(JSON.stringify(result.body));
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
    const call = async (method, path, token = "free", body = undefined) => {
      const response = await fetch(`${origin}${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      return { status: response.status, body: await response.json() };
    };
    const save = (token = "free", songs = [{ provider: "beatsaver", mapId: "ABC" }], extra = {}) => call("POST", "/v1/music/playlists", token, { title: "Synthetic private save", songs, ...extra });
    await run({ call, save, social, picks, settings, activity, removed, music, probes });
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await rm(root, { recursive: true, force: true });
  }
}

test("Create retains direct video on one song and can remove it without changing song identity", async () => {
  await withServer(async ({ call, save }) => {
    const song = { provider: "beatsaver", mapId: "abc" };
    const video = "https://media.example.org/song.mp4";
    const saved = await save("free", [{ ...song, video }]);
    assert.equal(saved.status, 201);
    assert.deepEqual((await call("GET", "/v1/music")).body.playlists[0].songs, [{ ...song, video }]);
    const path = `/v1/music/playlists/${saved.body.id}`;
    const cleared = await call("PUT", path, "free", { songs: [song] });
    assert.deepEqual(cleared.body.songs, [song]);
    for (const invalid of ["http://media.example.org/a.mp4", "https://www.youtube.com/watch?v=NU9JoFKlaZ0", 123]) {
      assert.equal((await save("free", [{ ...song, video: invalid }])).status, 400);
    }
  });
});

test("known public Save/readback preserves order, creates no picks and supports legacy manual size", async () => {
  await withServer(async ({ call, save, picks }) => {
    const songs = [{ provider: "beatsaver", mapId: "DEF" }, { provider: "beatsaver", mapId: "ABC" }];
    const saved = await save("free", songs);
    assert.equal(saved.status, 201);
    assert.deepEqual(saved.body.songs, songs.map((s) => ({ ...s, mapId: s.mapId.toLowerCase() })));
    assert.deepEqual(saved.body.shares, []);
    const view = await call("GET", "/v1/music");
    assert.deepEqual(view.body.playlists[0], saved.body);
    assert.equal(view.body.limits.maxPlaylists, 5);
    assert.equal(view.body.limits.maxSongs, 0);
    assert.equal(view.body.limits.maxBytes, 0);
    assert.deepEqual(await picks.list("free"), []);
    assert.equal(await picks.countedToday("free"), 0);
    assert.equal((await save("free", Array(10).fill(songs[0]))).status, 201, "manual playlists are not restricted to the composer song count/duration");
    assert.equal((await call("POST", "/v1/music/playlists", null, saved.body)).status, 401);
    assert.equal((await save("terminated")).status, 403);
  });
});

test("Free fifth succeeds, sixth denies despite tier spoof; deletion frees a slot; incoming shares do not count", async () => {
  await withServer(async ({ save, call, settings, social, music }) => {
    await settings.set({ "music.free.maxPlaylists": 1000 });
    const first = await save();
    for (let i = 1; i < 5; i++) assert.equal((await save()).status, 201);
    // An actual shared-in record, not an owned mpl# row.
    await social.put("ath#paid", "friend#free", {}); await social.put("ath#free", "friend#paid", {});
    const shared = await music.createPlaylist("paid", "paid", { title: "Shared", songs: [] });
    await music.setShares("paid", "paid", shared.id, { friends: ["free"] });
    const view = await call("GET", "/v1/music");
    assert.equal(view.body.playlists.length, 5);
    assert.equal(view.body.sharedWithMe.length, 1);
    assert.equal((await save("free", [], { tier: "admin", paid: true })).status, 429);
    assert.equal((await call("DELETE", `/v1/music/playlists/${first.body.id}`)).status, 200);
    assert.equal((await save()).status, 201);
    assert.equal((await call("PUT", `/v1/music/playlists/${shared.id}`, "free", { title: "Steal" })).status, 404);
    assert.equal((await call("PUT", `/v1/music/playlists/${first.body.id}/shares`, "free", { friends: ["paid"] })).status, 403);
  });
});

test("Pro and Admin have unlimited counts despite obsolete settings; other caps remain", async () => {
  await withServer(async ({ save, call, settings, social }) => {
    await settings.set({ "music.paid.maxPlaylists": 1, "music.admin.maxPlaylists": 1, "music.maxPlaylistSongs": 2 });
    for (const [tier, oldCap] of [["paid", 50], ["admin", 1000]]) {
      // Seed previous owned records rather than issuing a thousand identical requests.
      for (let i = 0; i < oldCap; i++) await social.put(`ath#${tier}`, `mpl#old${i}`, { id: `old${i}`, owner: tier, title: "Old", songs: [], shares: [] });
      assert.equal((await save(tier)).status, 201, `${tier} beyond old count cap`);
      const view = await call("GET", "/v1/music", tier);
      assert.equal(view.body.limits.maxPlaylists, null);
      assert.equal(view.body.playlists.length, oldCap + 1);
      assert.equal((await save(tier, Array(3).fill({ provider: "beatsaver", mapId: "abc" })) ).status, 429, "per-playlist song cap unchanged");
    }
  });
});

test("unknown, unavailable, uncached, NSFW and removed public refs deny; private paths stay owned/picked", async () => {
  await withServer(async ({ save, call, picks, social, activity, removed, probes }) => {
    for (const mapId of ["ffff", "bad", "123", "not-an-id"]) assert.equal((await save("paid", [{ provider: "beatsaver", mapId }])).status, 400);
    await activity.putSongInfo("beatsaver:abc", { available: true, nsfw: true });
    assert.equal((await save("paid")).status, 400);
    await activity.putSongInfo("beatsaver:abc", { available: true, nsfw: false });
    await picks.add("paid", "beatsaver:abc", "pick");
    removed.add("beatsaver:abc");
    assert.equal((await save("paid")).status, 410, "even a prior pick cannot save a removed reference");
    const before = probes.length;
    for (const provider of ["upload", "youtube", "friend"]) assert.equal((await save("paid", [{ provider, mapId: "private" }])).status, 400);
    assert.equal(probes.length, before, "private identities never reach public callback");
    await social.put("ath#paid", "music#private", { sha: "private", state: "ready", source: "youtube" });
    const own = await save("paid", [{ provider: "upload", mapId: "private" }]);
    assert.equal(own.status, 201, "owner upload/relayed YouTube path preserved");
    await social.put("ath#paid", "music#private", { sha: "private", state: "ready", retainedObjectKey: "dmca-retained/private" });
    assert.equal((await save("paid", [{ provider: "upload", mapId: "private" }])).status, 400, "quarantine remains denied");
    await picks.add("paid", "youtube:ownpicked", "pick");
    assert.equal((await save("paid", [{ provider: "youtube", mapId: "ownpicked" }])).status, 201, "legacy picked provider path preserved");
    assert.equal((await call("GET", "/v1/music", "free")).body.playlists.length, 0);
  });
});
