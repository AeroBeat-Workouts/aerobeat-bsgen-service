// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalActivityStore, createLocalRatingStore } from "../src/local/settings-picks.js";
import { createApi } from "../src/api/handler.js";

async function harness() {
  const root = await mkdtemp(join(tmpdir(), "rc-"));
  const prefs = { a: {}, b: {}, p: {} };
  const who = { a: { subject: "a", tier: "free", verified: true }, b: { subject: "b", tier: "paid", verified: true } };
  const api = createApi({ pipeline: /** @type {any} */ ({}), activity: createLocalActivityStore({ root }), ratings: createLocalRatingStore({ root }),
    captures: { presignPut: async (k) => `https://s3/put/${k}`, presignGet: async (k) => `https://s3/get/${k}` },
    tiers: /** @type {any} */ ({ setPrefs: async (id, p) => { Object.assign(prefs[id], p); } }),
    resolveIdentity: async (t) => t && /** @type {any} */ (who)[t] ? { .../** @type {any} */ (who)[t], roles: [], prefs: /** @type {any} */ (prefs)[t] } : null });
  const call = (method, path, tok, body, query) => api.handle({ method, path, query, headers: tok ? { authorization: `Bearer ${tok}` } : {}, body });
  return { call };
}
const play = (s) => ({ kind: "song_play", song: "beatsaver:1", ratingKey: "flow-vr", durationSec: 200, sections: [{ stars: 4, notes: 20, s }, { stars: 4, notes: 20, s }] });

suite("athlete rating");
test("song_play v2 updates the rating and returns it; GET /v1/rating; history is paid", async () => {
  const h = await harness();
  const r = /** @type {any} */ ((await h.call("POST", "/v1/activity", "a", play(0.95))).body);
  assert.ok(r.rating.ratings["flow-vr"].R > 2, "good play raises R from 2");
  assert.equal(r.rating.score, /** @type {any} */ ((await h.call("GET", "/v1/rating", "a")).body).score);
  assert.equal((await h.call("GET", "/v1/rating/history", "a")).status, 403);
  await h.call("POST", "/v1/activity", "b", play(0.5));
  const hist = /** @type {any} */ ((await h.call("GET", "/v1/rating/history", "b", undefined, { days: "90" })).body);
  assert.equal(hist.points.length, 1);
  assert.equal((await h.call("POST", "/v1/activity", "a", { ...play(0.9), ratingKey: "nope" })).status, 400);
});
test("claim: once, only for a new account, bounded", async () => {
  const h = await harness();
  const c = /** @type {any} */ ((await h.call("POST", "/v1/rating/claim", "a", { ratings: { "boxing-webcam": { R: 9, sigma: 0.1, sections: 5 } } })).body);
  assert.deepEqual([c.ratings["boxing-webcam"].R, c.ratings["boxing-webcam"].sigma], [6.5, 0.5]);
  assert.equal((await h.call("POST", "/v1/rating/claim", "a", { ratings: { "flow-vr": { R: 3, sigma: 1, sections: 1 } } })).status, 400);
});

suite("captures");
test("presigned upload, idempotent complete, list, read; opt-out honoured", async () => {
  const h = await harness();
  const me = /** @type {any} */ ((await h.call("GET", "/v1/me", "a")).body);
  assert.equal((await h.call("POST", "/v1/captures", "a", { bytes: 11 * 1024 * 1024 })).status, 400, "over 10 MB refused");
  const up = /** @type {any} */ ((await h.call("POST", "/v1/captures", "a", { bytes: 12345 })).body);
  assert.match(up.uploadUrl, /captures\/a\/.+\.bin\.gz$/);
  const done = { map: "beatsaver:1", mode: "flow", input: "vr", durationSec: 200, bytes: 12345 };
  assert.equal((await h.call("POST", `/v1/captures/${up.captureId}/complete`, "a", done)).status, 201);
  assert.equal(/** @type {any} */ ((await h.call("POST", `/v1/captures/${up.captureId}/complete`, "a", done)).body).repeat, true, "retry is safe");
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/captures", "a", undefined, { map: "beatsaver:1" })).body).captures.length, 1);
  assert.match(/** @type {any} */ ((await h.call("GET", `/v1/captures/${up.captureId}`, "a")).body).downloadUrl, /get\/captures\/a\//);
  assert.equal((await h.call("PUT", "/v1/me/prefs", "a", { captureOptOut: true })).status, 200);
  assert.equal((await h.call("POST", "/v1/captures", "a", { bytes: 100 })).status, 403);
  assert.equal((await h.call("POST", "/v1/captures")).status, 401);
});

suite("catalog maps");
test("GET /v1/catalog/maps lists charted maps, filtered by provider", async () => {
  const api = createApi({ pipeline: /** @type {any} */ ({}), catalogMaps: async () => [{ provider: "beatsaver", mapId: "1a" }, { provider: "beatsaver", mapId: "1a" }, { provider: "youtube", mapId: "x" }] });
  const r = /** @type {any} */ ((await api.handle({ method: "GET", path: "/v1/catalog/maps", query: { provider: "beatsaver" }, headers: {} })).body);
  assert.deepEqual(r, { count: 1, maps: ["beatsaver:1a"] });
});
