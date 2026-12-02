// @ts-check
// Picks-based limits: first picks count (cached or not), replays and served playlist songs
// are free, caps come from settings, package downloads need an entitlement.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSettingsStore, createLocalPickStore } from "../src/local/settings-picks.js";
import { createApi } from "../src/api/handler.js";

async function harness() {
  const root = await mkdtemp(join(tmpdir(), "picks-"));
  const settings = createLocalSettingsStore({ root }), picks = createLocalPickStore({ root });
  const daily = new Set(["beatsaver:d1"]);
  const record = { chartKey: "k", packageSha256: "s", stars: [2] };
  const pipeline = /** @type {any} */ ({
    async submit() { return { state: "done", record }; },
    async lookup() { return { hit: true, record }; },
    async fetchPackage() { return new Uint8Array([1]); },
  });
  const who = { "t-paid": { subject: "p", tier: "paid", verified: true }, "t-free": { subject: "f", tier: "free", verified: true }, "t-admin": { subject: "a", tier: "admin", verified: true } };
  const api = createApi({ pipeline, settings, picks, resolveIdentity: async (t) => /** @type {any} */ (who)[t ?? ""] ?? null,
    playlists: { async isServed(song, _a, via) { return (via === "daily" || via === "any") && daily.has(song); } } });
  const pick = (tok, mapId, via) => api.handle({ method: "POST", path: "/v1/picks", headers: { authorization: `Bearer ${tok}` }, body: { provider: "beatsaver", mapId, ...(via ? { via } : {}) } });
  const pkg = (tok, mapId) => api.handle({ method: "GET", path: `/v1/maps/beatsaver/${mapId}/package`, headers: tok ? { authorization: `Bearer ${tok}` } : {} });
  return { api, settings, pick, pkg };
}

suite("picks");

test("paid: cached first picks count; replays are free; the cap is a setting", async () => {
  const h = await harness();
  await h.settings.set({ "tiers.paid.dailyNewSongs": 2 });
  assert.equal(/** @type {any} */ ((await h.pick("t-paid", "m1")).body).counted, true, "cached songs still count");
  assert.equal(/** @type {any} */ ((await h.pick("t-paid", "m1")).body).counted, false, "replay is free");
  assert.equal((await h.pick("t-paid", "m2")).status, 200);
  assert.equal((await h.pick("t-paid", "m3")).status, 429);
  await h.settings.set({ "tiers.paid.dailyNewSongs": 3 });
  assert.equal((await h.pick("t-paid", "m3")).status, 200, "raising the setting applies at once");
  const today = /** @type {any} */ ((await h.api.handle({ method: "GET", path: "/v1/picks/today", headers: { authorization: "Bearer t-paid" } })).body);
  assert.deepEqual([today.cap, today.used, today.left], [3, 3, 0]);
});

test("daily playlist songs are free for everyone; free tier cannot pick outside it", async () => {
  const h = await harness();
  assert.equal(/** @type {any} */ ((await h.pick("t-free", "D1", "daily")).body).counted, false);
  assert.equal((await h.pick("t-free", "m1")).status, 403);
  assert.equal((await h.pick("t-free", "m1", "daily")).status, 403, "claiming daily for a non-daily song does not work");
  assert.equal((await h.pick(undefined, "d1", "daily")).status, 401);
});

test("package download needs a pick or a served playlist song", async () => {
  const h = await harness();
  assert.equal((await h.pkg("t-paid", "m9")).status, 403);
  await h.pick("t-paid", "m9");
  assert.equal((await h.pkg("t-paid", "m9")).status, 200);
  assert.equal((await h.pkg(undefined, "d1")).status, 200, "guests get the daily");
  assert.equal((await h.pkg("t-admin", "anything")).status, 200);
});

test("admin can read and change settings with a reason", async () => {
  const h = await harness();
  const put = (body) => h.api.handle({ method: "PUT", path: "/v1/admin/settings", headers: { authorization: "Bearer t-admin" }, body });
  assert.equal((await put({ changes: { "daily.size": 6 } })).status, 400);
  assert.equal(/** @type {any} */ ((await put({ changes: { "daily.size": 6 }, reason: "test" })).body)["daily.size"], 6);
  assert.equal((await h.api.handle({ method: "GET", path: "/v1/admin/settings", headers: { authorization: "Bearer t-paid" } })).status, 403);
});

test("a YouTube URL pick and the bare video id are the same song", async () => {
  const h = await harness();
  await h.settings.set({ "tiers.paid.dailyNewSongs": 5 });
  const r = await h.api.handle({ method: "POST", path: "/v1/picks", headers: { authorization: "Bearer t-paid" }, body: { provider: "youtube", mapId: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" } });
  assert.equal(r.status, 200);
  assert.equal((await h.api.handle({ method: "GET", path: "/v1/maps/youtube/dQw4w9WgXcQ/package", headers: { authorization: "Bearer t-paid" } })).status, 200);
});
