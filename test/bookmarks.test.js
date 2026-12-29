// @ts-check
// Account bookmarks API (aerobeat-web-ui-8ok2) over the durable local social store.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createApi } from "../src/api/handler.js";
import { createBookmarks, parseBookmarkId, MAX_BOOKMARKS } from "../src/domain/bookmarks.js";
import { createAccountData } from "../src/domain/account-data.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalUsageStore } from "../src/local/usage-store.js";
import { createLocalSocialStore, createLocalActivityStore, createLocalRatingStore, createLocalPickStore, createLocalKv } from "../src/local/settings-picks.js";
import { createFriends } from "../src/domain/friends.js";
import { createFriendGraph } from "../src/domain/friend-graph.js";
import { createFriendActivity } from "../src/domain/friend-activity.js";
import { createAchievements } from "../src/domain/achievements.js";
import { createGhosts } from "../src/domain/ghosts.js";

suite("Account bookmarks API");

const HASH = "0123456789abcdef0123456789abcdef01234567";
const song = (extra = {}) => ({ provider: "beatsaver", mapId: "ignored", versionHash: HASH.toUpperCase(), name: "Map", songName: "Song", artist: "Artist", mapper: "Mapper",
  seconds: 180, bpm: 128, cover: "https://cdn.example.test/c.png", coverVariants: { png: "https://cdn.example.test/c.256.png", ktx256: "https://cdn.example.test/c.256.ktx2", evil: "https://x.test" },
  beatsaverDifficulties: ["Expert", 3], previewUrl: "https://eu.cdn.beatsaver.com/preview.mp3", secret: "drop-me", ...extra });

async function boundary(run) {
  const root = await mkdtemp(join(tmpdir(), "bookmarks-"));
  let clock = Date.parse("2026-12-29T12:00:00.000Z");
  const now = () => clock;
  const social = createLocalSocialStore({ root });
  const bookmarks = createBookmarks({ social, now });
  const identities = { a: { subject: "a", tier: "free", verified: true }, b: { subject: "b", tier: "paid", verified: true }, admin: { subject: "admin-token", tier: "admin", verified: true } };
  const api = createApi({ pipeline: /** @type {any} */ ({}), bookmarks, resolveIdentity: async (t) => identities[/** @type {keyof typeof identities} */ (t)] ?? null });
  const call = async (method, token, path = "", body = undefined) => {
    const out = await api.handle({ method, path: `/v1/me/bookmarks${path}`, headers: token ? { authorization: `Bearer ${token}` } : {}, body });
    return { status: out.status, cache: out.headers?.["cache-control"], body: /** @type {any} */ (out.body) };
  };
  try { await run({ call, social, bookmarks, tick: (ms = 1000) => { clock += ms; } }); }
  finally { await rm(root, { recursive: true, force: true }); }
}

test("add, idempotent re-add keeps the first time and refreshes song facts, delete is idempotent", async () => boundary(async ({ call, tick }) => {
  const put = await call("PUT", "a", "/beatsaver%3A1A2B", { song: song() });
  assert.equal(put.status, 200);
  assert.equal(put.cache, "private, no-store");
  assert.deepEqual(put.body, { id: "beatsaver:1a2b", kind: "song", at: "2026-12-29T12:00:00.000Z", song: {
    provider: "beatsaver", mapId: "1a2b", versionHash: HASH, name: "Map", songName: "Song", artist: "Artist", mapper: "Mapper", seconds: 180, bpm: 128,
    cover: "https://cdn.example.test/c.png", coverVariants: { png: "https://cdn.example.test/c.256.png", ktx256: "https://cdn.example.test/c.256.ktx2" },
    beatsaverDifficulties: ["Expert", 3], previewUrl: "https://eu.cdn.beatsaver.com/preview.mp3" } });
  tick();
  assert.equal((await call("PUT", "a", "/daily-2026-12-29")).status, 200);
  tick();
  const again = await call("PUT", "a", "/beatsaver:1a2b", { song: { name: "Renamed", songName: "x".repeat(5000) } });
  assert.equal(again.body.at, "2026-12-29T12:00:00.000Z", "re-add keeps the earliest at");
  assert.deepEqual(again.body.song, { provider: "beatsaver", mapId: "1a2b", name: "Renamed", songName: "x".repeat(200) }, "facts refreshed and bounded");
  assert.equal((await call("PUT", "a", "/beatsaver:1a2b")).body.song.name, "Renamed", "a re-add without facts keeps the stored ones");
  for (const junk of [{}, { provider: "beatsaver", mapId: "1a2b", junk: 1, name: 5 }, { beatsaverDifficulties: [] }, { beatsaverDifficulties: ["x".repeat(30), ""] }, { name: "", artist: "  " }, { cover: "http://insecure.test/c.png" }, { versionHash: HASH }, { seconds: 0, bpm: 0 }]) {
    assert.equal((await call("PUT", "a", "/beatsaver:1a2b", { song: junk })).body.song.name, "Renamed", `an empty or junk song keeps the stored facts: ${JSON.stringify(junk)}`);
  }
  const list = await call("GET", "a");
  assert.equal(list.cache, "private, no-store");
  assert.deepEqual(list.body.items.map((i) => [i.id, i.kind]), [["daily-2026-12-29", "playlist"], ["beatsaver:1a2b", "song"]], "newest first");
  assert.ok(!("song" in list.body.items[0]), "playlists carry no song facts");
  for (let i = 0; i < 2; i++) {
    const del = await call("DELETE", "a", "/beatsaver%3A1A2B");
    assert.equal(del.status, 200, "delete succeeds even when already gone");
  }
  assert.deepEqual((await call("GET", "a")).body.items.map((i) => i.id), ["daily-2026-12-29"]);
}));

test("bad ids return 400 and write nothing", async () => boundary(async ({ call }) => {
  for (const id of ["merge", "beatsaver:", "beatsaver:xyz", "beatsaver:12345678901234567", "youtube:abcdefghijk", "upload:aa", "has space", ".", "..", "a#b", "x".repeat(129), "%E0%A4%A"]) {
    assert.equal((await call("PUT", "a", `/${id.includes("%") ? id : encodeURIComponent(id)}`)).status, 400, id);
  }
  assert.equal((await call("PUT", "a", "/ok", "not-an-object")).status, 400);
  assert.deepEqual((await call("GET", "a")).body.items, []);
  assert.equal((await call("POST", "a", "/merge", { items: "nope" })).status, 400);
  assert.equal((await call("PATCH", "a", "/ok")).status, 400);
  assert.throws(() => parseBookmarkId(5), /string/);
  assert.equal(parseBookmarkId("for-you-3f2a").kind, "playlist");
}));

test("guests and admin tokens get 401; athlete B cannot see or delete A's bookmarks", async () => boundary(async ({ call }) => {
  for (const token of [null, "admin", "unknown"]) {
    assert.equal((await call("GET", token)).status, 401);
    assert.equal((await call("PUT", token, "/beatsaver:1")).status, 401);
    assert.equal((await call("DELETE", token, "/beatsaver:1")).status, 401);
    assert.equal((await call("POST", token, "/merge", { items: [] })).status, 401);
  }
  await call("PUT", "a", "/beatsaver:1", { song: song() });
  await call("PUT", "a", "/playlist-a");
  assert.deepEqual((await call("GET", "b")).body.items, []);
  await call("DELETE", "b", "/beatsaver:1");
  await call("POST", "b", "/merge", { items: [{ id: "beatsaver:2" }] });
  assert.deepEqual((await call("GET", "a")).body.items.map((i) => i.id).sort(), ["beatsaver:1", "playlist-a"]);
  assert.deepEqual((await call("GET", "b")).body.items.map((i) => i.id), ["beatsaver:2"]);
}));

test("merge is a union: only adds, never deletes or overwrites facts, keeps the earliest time, skips bad ids", async () => boundary(async ({ call, tick }) => {
  await call("PUT", "a", "/server-only");
  tick();
  await call("PUT", "a", "/beatsaver:aa", { song: song({ name: "Old" }) });
  tick();
  const merged = await call("POST", "a", "/merge", { items: [
    { id: "beatsaver:AA", at: "2026-12-01T00:00:00.000Z", song: { name: "New" } },
    { id: "device-playlist", at: "2026-12-20T00:00:00.000Z" },
    { id: "beatsaver:bb", at: "2099-01-01T00:00:00.000Z", song: { name: "Filled" } }, // future: server time instead
    { id: "server-only", song: { name: "ignored for playlists" } },
    { id: "beatsaver:bb", at: "garbage" },
    { id: "bad id" }, { id: 7 }, null,
  ] });
  assert.equal(merged.status, 200);
  assert.equal(merged.cache, "private, no-store");
  const byId = Object.fromEntries(merged.body.items.map((i) => [i.id, i]));
  assert.deepEqual(Object.keys(byId).sort(), ["beatsaver:aa", "beatsaver:bb", "device-playlist", "server-only"]);
  assert.equal(byId["beatsaver:aa"].at, "2026-12-01T00:00:00.000Z", "an earlier device time wins");
  assert.equal(byId["beatsaver:aa"].song.name, "Old", "merge never replaces stored song facts (stale devices)");
  assert.equal(byId["beatsaver:bb"].at, "2026-12-29T12:00:02.000Z");
  assert.equal(byId["beatsaver:bb"].song.name, "Filled");
  assert.ok(!("song" in byId["server-only"]));
  assert.equal(byId["server-only"].at, "2026-12-29T12:00:00.000Z", "rows not in the upload survive");
  assert.deepEqual(merged.body, (await call("GET", "a")).body, "merge returns the GET shape");
  const sorted = [...merged.body.items].sort((x, y) => y.at.localeCompare(x.at));
  assert.deepEqual(merged.body.items, sorted);
  assert.equal((await call("POST", "a", "/merge", { items: [{ id: "server-only", at: "2027-01-01T00:00:00.000Z" }] })).body.items.find((i) => i.id === "server-only").at,
    "2026-12-29T12:00:00.000Z", "a later device time does not move an existing row");
  await call("PUT", "a", "/beatsaver:cc");
  const filled = await call("POST", "a", "/merge", { items: [{ id: "beatsaver:cc", song: { name: "From device" } }] });
  assert.equal(filled.body.items.find((i) => i.id === "beatsaver:cc").song.name, "From device", "merge fills facts a row lacks");
}));

test("each athlete keeps at most 500 bookmarks", async () => boundary(async ({ call, social }) => {
  const over = { items: Array.from({ length: MAX_BOOKMARKS + 1 }, (_, i) => ({ id: `p-${i}` })) };
  const tooMany = await call("POST", "a", "/merge", over);
  assert.equal(tooMany.status, 400);
  assert.match(tooMany.body.message, /at most 500/);
  for (let i = 0; i < MAX_BOOKMARKS - 1; i++) await social.put("bookmarks#a", `b#p-${i}`, { id: `p-${i}`, kind: "playlist", at: "2026-12-01T00:00:00.000Z" });
  const capped = await call("POST", "a", "/merge", { items: [{ id: "x-1" }, { id: "x-2" }, { id: "p-1" }] });
  assert.equal(capped.status, 400, "a merge that would pass 500 adds nothing");
  assert.match(capped.body.message, /up to 500 bookmarks/);
  assert.equal((await call("GET", "a")).body.items.length, MAX_BOOKMARKS - 1);
  assert.equal((await call("PUT", "a", "/x-1")).status, 200, "the 500th fits");
  const full = await call("PUT", "a", "/x-2");
  assert.equal(full.status, 400);
  assert.match(full.body.message, /up to 500 bookmarks\. Remove one to add another/);
  assert.equal((await call("PUT", "a", "/p-3", {})).status, 200, "re-adding an existing row at the cap still works");
  assert.equal((await call("POST", "a", "/merge", { items: [{ id: "p-4" }] })).status, 200, "merging existing rows at the cap still works");
  assert.equal((await call("PUT", "b", "/x-2")).status, 200, "the cap is per athlete");
}));

test("account export includes bookmarks; account deletion removes every row and keeps B's", async () => {
  const root = await mkdtemp(join(tmpdir(), "bookmarks-account-"));
  try {
    const athletes = createLocalAthleteStore({ root });
    const a = (await athletes.findOrCreateByIdentity("cognito:synthetic-a", "a@example.test")).athleteId;
    const b = (await athletes.findOrCreateByIdentity("cognito:synthetic-b", "b@example.test")).athleteId;
    const social = createLocalSocialStore({ root });
    const blobs = createLocalBlobStore({ root: join(root, "blobs") });
    const files = { presignGet: async (/** @type {string} */ key) => `https://private.example.test/${key}` };
    const graph = createFriendGraph({ social });
    const deps = { athletes, social, activity: createLocalActivityStore({ root }), ratings: createLocalRatingStore({ root }), picks: createLocalPickStore({ root }),
      usage: createLocalUsageStore({ root }), kv: createLocalKv({ root }), blobs, files, friends: createFriends({ social }), graph,
      friendActivity: createFriendActivity({ social, score: async () => 1, playlistTitle: async () => null }), achievements: createAchievements({ social }),
      ghosts: createGhosts({ social, blobs, files, graph }), removeAccount: async (/** @type {string} */ id) => { await athletes.remove(id); } };
    const bookmarks = createBookmarks({ social });
    await bookmarks.add(a, "beatsaver:ab", { song: song() });
    await bookmarks.merge(a, { items: [{ id: "daily-1", at: "2026-12-01T00:00:00.000Z" }] });
    await bookmarks.add(b, "beatsaver:cd", {});
    const data = await createAccountData(deps).export(a);
    assert.deepEqual(data.bookmarks.map((r) => r.id), ["beatsaver:ab", "daily-1"]);
    assert.equal(data.bookmarks[0].song.artist, "Artist");
    assert.ok(!data.bookmarks.some((r) => r.id === "beatsaver:cd"), "no other athlete's rows");
    await createAccountData(deps).remove(a);
    assert.deepEqual(await social.query(`bookmarks#${a}`, ""), []);
    assert.deepEqual((await bookmarks.list(b)).items.map((i) => i.id), ["beatsaver:cd"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("under-13 at the age step removes bookmarks with the rest of the account data", async () => {
  const root = await mkdtemp(join(tmpdir(), "bookmarks-age-"));
  try {
    const social = createLocalSocialStore({ root });
    const bookmarks = createBookmarks({ social });
    const friends = createFriends({ social, removeAccount: async () => {} });
    const api = createApi({ pipeline: /** @type {any} */ ({}), bookmarks, friends, graph: createFriendGraph({ social }),
      resolveIdentity: async (t) => t === "kid" ? { subject: "kid", tier: "free", verified: true } : null });
    await bookmarks.add("kid", "beatsaver:1", {});
    const out = await api.handle({ method: "PUT", path: "/v1/me/age", headers: { authorization: "Bearer kid" }, body: { month: 1, year: new Date().getUTCFullYear() - 5 } });
    assert.equal(/** @type {any} */ (out.body).band, "under13");
    assert.deepEqual((await bookmarks.list("kid")).items, []);
  } finally { await rm(root, { recursive: true, force: true }); }
});
