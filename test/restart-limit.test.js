// @ts-nocheck
// Players may start a finished job again only a few times a day (l18vb).
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalSettingsStore } from "../src/local/settings-picks.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createPermissiveGate } from "../src/pipeline/gate.js";
import { createApi } from "../src/api/handler.js";
import { admitRestart, restartLimit, RESTART_WINDOW_MS } from "../src/domain/restart-limit.js";

const RECIPE = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [4], seed: 42 };
async function harness() {
  const root = await mkdtemp(join(tmpdir(), "restart-limit-"));
  const queue = createLocalQueueStore({ root: join(root, "q") }), settings = createLocalSettingsStore({ root: join(root, "s") });
  const provider = { resolve: async (ref) => ({ ref, title: "T", artist: "A", archiveDigest: "b".repeat(64) }), audio: async () => { throw new Error("broken audio"); } };
  const pipeline = createPipeline({ queue, settings, blobs: createLocalBlobStore({ root: join(root, "b") }), catalog: createLocalCatalogStore({ root: join(root, "c") }),
    compute: {}, providers: { beatsaver: provider }, gate: createPermissiveGate(), workDir: join(root, "w"), converter: { converterVersion: "1.0.0", profileHash: "p" } });
  const api = createApi({ pipeline, settings, options: { inline: false }, resolveIdentity: async (t) => (t ? { subject: t, tier: t, verified: true } : null) });
  const call = (method, path, body, who) => api.handle({ method, path, body, headers: who ? { authorization: `Bearer ${who}` } : {} });
  const press = (who, path = "/v1/picks") => call("POST", path, { mapId: "a1", recipe: RECIPE }, who);
  const fail = async () => assert.equal((await pipeline.processNext()).ok, false);
  return { queue, settings, pipeline, call, press, fail };
}

suite("restart limit");
test("three restarts are allowed, shared by all players; the fourth is a clear 429", async () => {
  const h = await harness();
  const first = await h.press(); assert.equal(first.status, 202); await h.fail();
  for (const who of [undefined, "free", "paid"]) {
    const r = await h.press(who); assert.equal(r.status, 202); assert.equal(r.body.state, "queued"); assert.equal(r.headers.location, first.headers.location);
    await h.fail();
  }
  for (const [who, path] of [[undefined, "/v1/picks"], ["paid", "/v1/requests"], ["admin", "/v1/picks"]]) {
    const r = await h.press(who, path);
    assert.equal(r.status, 429); assert.equal(r.body.code, "restart_limited"); assert.equal(r.body.retryable, true);
    assert.equal(r.body.details.jobId, first.body.jobId);
    const wait = Date.parse(r.body.details.retryAt) - Date.now();
    assert.ok(wait > RESTART_WINDOW_MS - 60_000 && wait <= RESTART_WINDOW_MS); assert.ok(Math.abs(r.body.details.retryAfterSeconds * 1000 - wait) < 2000);
  }
  assert.equal((await h.queue.get(first.body.jobId)).state, "failed", "a refused press changes nothing");
  assert.equal(await h.pipeline.processNext(), null);
});
test("joining queued or running work never counts", async () => {
  const h = await harness();
  const { body } = await h.press();
  for (let i = 0; i < 5; i += 1) assert.equal((await h.press()).status, 202);
  await h.queue.claim({ leaseMs: 60_000 });
  for (let i = 0; i < 5; i += 1) assert.equal((await h.press()).body.state, "leased");
  assert.equal((await h.queue.get(body.jobId)).restarts, undefined);
});
test("the setting changes the limit at once; a bad value falls back to 3", async () => {
  const h = await harness();
  await h.press(); await h.fail();
  await h.settings.set({ "conversion.restartsPerDay": 0 });
  const off = await h.press(); assert.equal(off.status, 429); assert.equal("retryAt" in off.body.details, false);
  await h.settings.set({ "conversion.restartsPerDay": 1 });
  assert.equal((await h.press()).status, 202); await h.fail(); assert.equal((await h.press()).status, 429);
  for (const bad of [undefined, null, "9", -1, 1.5, NaN, Infinity]) assert.equal(restartLimit(bad), 3);
});
test("restarts age out after 24 hours", () => {
  const t = 1_000_000_000_000, job = { id: "j", restarts: [t, t + 1000, t + 2000] };
  assert.throws(() => admitRestart(job, 3, t + RESTART_WINDOW_MS - 1), { code: "restart_limited", retryAt: t + RESTART_WINDOW_MS });
  assert.deepEqual(admitRestart(job, 3, t + RESTART_WINDOW_MS), [t + 1000, t + 2000, t + RESTART_WINDOW_MS]);
  assert.throws(() => admitRestart(job, 2, t + 3000), { retryAt: t + 1000 + RESTART_WINDOW_MS }, "a lowered limit reports when a slot really opens");
});
test("only an admin with a reason can reset a job; the reset does not start it", async () => {
  const h = await harness();
  const { jobId } = (await h.press()).body; await h.fail();
  await h.settings.set({ "conversion.restartsPerDay": 1 });
  await h.press(); await h.fail(); assert.equal((await h.press()).status, 429);
  const reset = (id, body, who) => h.call("POST", `/v1/admin/requests/${id}/reset-restarts`, body, who);
  assert.equal((await reset(jobId, { reason: "x" })).status, 401);
  assert.equal((await reset(jobId, { reason: "x" }, "paid")).status, 403);
  assert.equal((await reset(jobId, {}, "admin")).status, 400);
  assert.equal((await reset("nope", { reason: "x" }, "admin")).status, 404);
  assert.equal((await h.press()).status, 429);
  const ok = await reset(jobId, { reason: "worker outage" }, "admin");
  assert.equal(ok.status, 200); assert.deepEqual(ok.body, { jobId, state: "failed" });
  assert.equal(await h.pipeline.processNext(), null); assert.equal((await h.press()).status, 202);
});
test("operator backfill is not limited and does not use up player restarts", async () => {
  const h = await harness();
  await h.press(); await h.fail();
  for (let i = 0; i < 5; i += 1) { await h.pipeline.submit({ provider: "beatsaver", mapId: "a1" }, RECIPE, { priority: 0, purpose: "backfill" }); await h.fail(); }
  assert.equal((await h.press()).status, 202);
});
