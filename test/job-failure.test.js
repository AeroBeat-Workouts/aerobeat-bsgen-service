// @ts-nocheck
// Failed jobs say whether Retry can help, and a worker that keeps dying stops the loop (l18vb).
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createPermissiveGate } from "../src/pipeline/gate.js";
import { createApi } from "../src/api/handler.js";
import { failureCode, failureRetryable, MAX_RECLAIMS } from "../src/domain/job-failure.js";

const RECIPE = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [4], seed: 42 };
async function harness() {
  const root = await mkdtemp(join(tmpdir(), "job-failure-"));
  const queue = createLocalQueueStore({ root: join(root, "q") }), why = { error: null };
  const provider = { resolve: async (ref) => ({ ref, title: "T", artist: "A", archiveDigest: "b".repeat(64) }), audio: async () => { throw why.error; } };
  const pipeline = createPipeline({ queue, blobs: createLocalBlobStore({ root: join(root, "b") }), catalog: createLocalCatalogStore({ root: join(root, "c") }),
    compute: {}, providers: { beatsaver: provider }, gate: createPermissiveGate(), workDir: join(root, "w"), converter: { converterVersion: "1.0.0", profileHash: "p" } });
  const api = createApi({ pipeline, options: { inline: false }, resolveIdentity: async () => null });
  const press = () => api.handle({ method: "POST", path: "/v1/requests", headers: {}, body: { provider: "beatsaver", mapId: "a1", recipe: RECIPE } });
  const poll = async (id) => (await api.handle({ method: "GET", path: `/v1/requests/${id}`, headers: {}, query: {} })).body;
  const failWith = async (error) => { why.error = error; assert.equal((await pipeline.processNext()).ok, false); };
  return { queue, press, poll, failWith };
}

suite("job failure codes");
test("a bad song is retryable:false; a temporary fault is true; unknown is null and clears a stale code", async () => {
  const h = await harness();
  const { jobId } = (await h.press()).body;
  await h.failWith(Object.assign(new Error("Info.dat declares no song audio"), { code: "audio_unavailable" }));
  let s = await h.poll(jobId);
  assert.deepEqual([s.state, s.error, s.code, s.retryable], ["failed", "Info.dat declares no song audio", "audio_unavailable", false]);
  assert.equal((await h.press()).body.state, "queued");
  assert.equal((await h.queue.get(jobId)).lastErrorCode, undefined, "a restart clears the old code");
  await h.failWith(new Error("something nobody predicted"));
  s = await h.poll(jobId);
  assert.deepEqual([s.code, s.retryable], [null, null], "an unknown failure is never called permanent");
  assert.equal((await h.queue.get(jobId)).lastErrorCode, undefined);
  await h.press(); await h.failWith(Object.assign(new Error("no GPU"), { code: "compute_unavailable" }));
  s = await h.poll(jobId); assert.deepEqual([s.code, s.retryable], ["compute_unavailable", true]);
});
test("rows from before codes were stored report null, and non-failed jobs carry no code", async () => {
  const h = await harness();
  const { jobId } = (await h.press()).body;
  let s = await h.poll(jobId); assert.equal("code" in s, false); assert.equal("retryable" in s, false);
  const c = await h.queue.claim({ leaseMs: 60_000 }); await h.queue.fail(c.id, c.leaseId, "old worker, no code");
  s = await h.poll(jobId); assert.deepEqual([s.error, s.code, s.retryable], ["old worker, no code", null, null]);
});
test(`a dying worker is reclaimed ${MAX_RECLAIMS} times, then the job fails as worker_lost`, async () => {
  const h = await harness();
  const { jobId } = (await h.press()).body;
  let now = Date.now();
  for (let i = 0; i <= MAX_RECLAIMS; i += 1) { const c = await h.queue.claim({ leaseMs: 1000, now }); assert.equal(c.id, jobId, `claim ${i + 1}`); now += 2000; }
  assert.equal(await h.queue.claim({ leaseMs: 1000, now }), null);
  const s = await h.poll(jobId);
  assert.deepEqual([s.state, s.code, s.retryable], ["failed", "worker_lost", true]);
  const again = await h.press(); assert.equal(again.body.state, "queued");
  const row = await h.queue.get(jobId); assert.equal(row.reclaims, undefined); assert.equal(row.lastErrorCode, undefined);
  assert.equal((await h.queue.claim({ leaseMs: 1000, now })).id, jobId, "a restart gets a fresh set of reclaims");
});
test("the code table", () => {
  assert.equal(failureCode(Object.assign(new Error(), { code: "taken_down" })), "taken_down");
  assert.equal(failureCode(Object.assign(new Error(), { code: "ENOENT" })), null);
  assert.equal(failureCode(new Error("x")), null);
  for (const c of ["provider_payload", "archive_invalid", "unsupported_format", "audio_unavailable", "audio_mismatch", "provider_not_found", "taken_down"]) assert.equal(failureRetryable(c), false, c);
  for (const c of ["input_stale", "generation_failed", "internal", "compute_unavailable", "provider_unavailable", "rate_limited", "worker_lost"]) assert.equal(failureRetryable(c), true, c);
  for (const c of [null, undefined, "", "ENOENT", "toString"]) assert.equal(failureRetryable(c), null);
});
