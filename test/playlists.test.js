// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSettingsStore, createLocalPickStore, createLocalPlaylistStore } from "../src/local/settings-picks.js";
import { createPlaylists } from "../src/domain/playlists.js";
import { createApi } from "../src/api/handler.js";

const DAY = Date.parse("2026-12-10T12:00:00Z");
async function harness() {
  const root = await mkdtemp(join(tmpdir(), "pl-"));
  const settings = createLocalSettingsStore({ root }), picks = createLocalPickStore({ root, now: () => DAY });
  const playlists = createPlaylists({ store: createLocalPlaylistStore({ root }), settings, now: () => DAY });
  const record = { chartKey: "k", packageSha256: "s", stars: [2] };
  const pipeline = /** @type {any} */ ({ async submit() { return { state: "done", record }; }, async lookup() { return { hit: true, record }; }, async fetchPackage() { return new Uint8Array([1]); } });
  const who = { "t-paid": { subject: "p", tier: "paid", verified: true }, "t-free": { subject: "f", tier: "free", verified: true }, "t-admin": { subject: "a", tier: "admin", verified: true } };
  const api = createApi({ pipeline, settings, picks, playlists, resolveIdentity: async (t) => /** @type {any} */ (who)[t ?? ""] ?? null });
  const call = (method, path, tok, body) => api.handle({ method, path, headers: tok ? { authorization: `Bearer ${tok}`, "x-aerobeat-actor": "test" } : {}, body });
  const make = async (id, date, songs) => {
    await call("POST", "/v1/admin/playlists", "t-admin", { id, title: id, songs: songs.map((m) => ({ provider: "beatsaver", mapId: m })) });
    for (const to of ["submitted", "approved", "derrick_pending"]) assert.equal((await call("POST", `/v1/admin/playlists/${id}/status`, "t-admin", { to })).status, 200);
    return call("POST", `/v1/admin/playlists/${id}/status`, "t-admin", { to: "scheduled", date });
  };
  return { call, make, playlists };
}

suite("playlists");

test("review states must follow the flow; scheduling needs a free date", async () => {
  const h = await harness();
  await h.call("POST", "/v1/admin/playlists", "t-admin", { id: "x", title: "X", songs: [{ provider: "beatsaver", mapId: "a1" }] });
  assert.equal((await h.call("POST", "/v1/admin/playlists/x/status", "t-admin", { to: "scheduled", date: "2026-12-10" })).status, 400, "cannot skip review");
  assert.equal((await h.make("p1", "2026-12-10", ["a1"])).status, 200);
  assert.equal((await h.make("p2", "2026-12-10", ["a2"])).status, 400, "date taken");
  assert.equal((await h.call("POST", "/v1/admin/playlists", "t-paid", { id: "y" })).status, 403);
});

test("daily is open to guests; archive is paid; released only after its date", async () => {
  const h = await harness();
  await h.make("old", "2026-12-09", ["o1"]); await h.make("today", "2026-12-10", ["t1"]); await h.make("future", "2026-12-20", ["f1"]);
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/playlists/daily")).body).id, "today");
  assert.equal((await h.call("GET", "/v1/playlists", "t-free")).status, 403);
  assert.deepEqual(/** @type {any} */ ((await h.call("GET", "/v1/playlists", "t-paid")).body).playlists.map((p) => p.id), ["today", "old"]);
  assert.equal((await h.call("GET", "/v1/playlists/future", "t-paid")).status, 404, "future playlists are hidden");
  assert.equal(await h.playlists.bufferDays(), 1, "the 11th is a gap");
});

test("playlist songs are free picks: daily for everyone, archive for paid", async () => {
  const h = await harness();
  await h.make("old", "2026-12-09", ["o1"]); await h.make("today", "2026-12-10", ["t1"]);
  assert.equal(/** @type {any} */ ((await h.call("POST", "/v1/picks", "t-free", { provider: "beatsaver", mapId: "t1", via: "daily" })).body).counted, false);
  assert.equal((await h.call("POST", "/v1/picks", "t-free", { provider: "beatsaver", mapId: "o1", via: "playlist" })).status, 403);
  assert.equal(/** @type {any} */ ((await h.call("POST", "/v1/picks", "t-paid", { provider: "beatsaver", mapId: "o1", via: "playlist" })).body).counted, false);
  assert.equal((await h.call("GET", "/v1/maps/beatsaver/t1/package")).status, 200, "guest gets today's daily package");
  assert.deepEqual(/** @type {any} */ ((await h.call("GET", "/v1/library", "t-paid")).body).songs.map((s) => s.song), ["beatsaver:o1"]);
});

test("an empty daily slot falls back to the oldest archive playlist", async () => {
  const h = await harness();
  await h.make("a", "2026-12-01", ["x"]); await h.make("b", "2026-12-05", ["y"]);
  const d = /** @type {any} */ ((await h.call("GET", "/v1/playlists/daily")).body);
  assert.equal(d.id, "a"); assert.equal(d.fallback, true);
});
