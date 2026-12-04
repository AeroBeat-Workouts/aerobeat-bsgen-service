import assert from "node:assert/strict";
import { writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { fixture } from "./workout-recordings-http.test.js";
import { createWorkoutRecordingProcessor } from "../src/domain/workout-recording-processor.js";

const BASE = "/v1/workout-recordings";
const pendingRuntime = (jobs) => ({ enqueueFinalization: async job => { jobs.push(job); } });
export const localVideoReader = h => async (key, use) => {
  const file = join(h.root, "private-worker-input.webm");
  const bytes = await h.blobs.get(key);
  assert.ok(bytes, "worker reads a stored private video, not a client-supplied URL");
  await writeFile(file, bytes);
  try { return await use(file); } finally { await rm(file, { force: true }); }
};
const processor = (h, extra = {}) => createWorkoutRecordingProcessor({ store: h.store, media: h.media, now: h.now, ...extra });

suite("deferred private recording processing");
test("actual HTTP upload waits for ordered assembly worker; retries cannot replace three retained slots early", async () => {
  const jobs = [];
  await fixture(async h => {
    const bytes = await h.video(), retained = [];
    for (let i = 0; i < 4; i++) {
      const saved = await h.save(bytes), job = jobs.at(-1);
      assert.equal(saved.feedback.state, "uploading");
      assert.equal(saved.feedback.cameraCount, 0, "pending key is not a saved camera");
      assert.equal(saved.feedback.analysis.status, "queued");
      const before = await h.ok("GET", BASE);
      assert.deepEqual(before.slots.map(s => s.id), retained, "old videos stay until durable media completion");
      const retry = await h.finalize(saved, saved.uploaded.body);
      assert.equal(retry.status, 200);
      assert.deepEqual(jobs.at(-1), job, "duplicate dispatch uses the same owned work identity");
      assert.deepEqual(await processor(h).process(job), { processed: true });
      retained.push(saved.id); if (retained.length > 3) retained.shift();
      const after = await h.ok("GET", BASE);
      assert.deepEqual(after.slots.map(s => s.id), retained);
      assert.equal(after.slots.at(-1).analysis.status, "unavailable", "no analyzer means no invented measurements");
      assert.equal(after.slots.at(-1).cameraCount, 1);
      const playback = await h.ok("GET", `${BASE}/${saved.id}/playback?view=front`);
      const result = await fetch(playback.url);
      assert.deepEqual(Buffer.from(await result.arrayBuffer()), bytes, "actual assembled binary playback");
      assert.deepEqual(await processor(h).process(job), { processed: false }, "terminal duplicate job is harmless");
    }
  }, {}, pendingRuntime(jobs));
});

test("dispatch failure is retryable and reports no falsely queued consumer", async () => {
  let fail = true; const jobs = [];
  await fixture(async h => {
    const r = await h.begin(), upload = await h.upload(r, await h.video());
    assert.equal((await h.finalize(r, upload.body)).status, 503);
    const failed = await h.ok("GET", `${BASE}/${r.id}`);
    assert.equal(failed.analysis.status, "unavailable");
    assert.equal(failed.analysis.reason, "analysis_dispatch_failed");
    assert.equal((await h.ok("GET", BASE)).slots.length, 0);
    fail = false;
    assert.equal((await h.finalize(r, upload.body)).status, 200);
    assert.equal(jobs.length, 1);
    assert.deepEqual(await processor(h).process(jobs[0]), { processed: true });
  }, {}, { enqueueFinalization: async job => { if (fail) throw new Error("synthetic dispatcher unavailable"); jobs.push(job); } });
});

test("deleting while CPU analysis runs suppresses stale publication and removes assembled media", async () => {
  const jobs = [];
  await fixture(async h => {
    const r = await h.save(await h.video()), job = jobs[0];
    let release, entered;
    const held = new Promise(resolve => { release = resolve; });
    const started = new Promise(resolve => { entered = resolve; });
    // This stub isolates the lifecycle race. It is NOT model acceptance.
    const analyzer = { async analyze() { entered(); await held; return { status: "insufficient_visibility", reason: "synthetic_lifecycle_result", observations: [] }; } };
    const running = processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(job);
    await started;
    await assert.rejects(processor(h).process(job), e => e.code === "input_stale", "one active claim");
    const state = await h.store.read(job.athleteId), key = state.sessions[r.id].devices[job.deviceId].videoKey;
    await h.ok("DELETE", `${BASE}/${r.id}`);
    release();
    assert.deepEqual(await running, { processed: false });
    assert.equal(await h.blobs.get(key), null, "stale processing cannot resurrect deleted video");
    assert.equal((await h.ok("GET", BASE)).slots.length, 0);
  }, {}, pendingRuntime(jobs));
});

test("worker failure keeps original chunks for retry but not an unretained final video", async () => {
  const jobs = [];
  await fixture(async h => {
    const r = await h.save(await h.video()), job = jobs[0];
    const analyzer = { async analyze() { throw new Error("synthetic private worker failure"); } };
    await assert.rejects(processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(job));
    const state = await h.store.read(job.athleteId), d = state.sessions[r.id].devices[job.deviceId];
    assert.equal(d.analysis.reason, "analysis_worker_failed");
    assert.equal(await h.blobs.get(d.videoKey), null);
    assert.ok(await h.blobs.get(d.chunks[0].key));
    assert.equal((await h.ok("GET", BASE)).slots.length, 0);
    assert.deepEqual(await processor(h).process(job), { processed: true });
  }, {}, pendingRuntime(jobs));
});

test("non-revocable PUT cleanup survives a late write until signed expiry and retries once due", async () => {
  await fixture(async h => {
    // Model S3's observed non-revocable grant semantics; local physical I/O is real.
    h.media.revokesOutstandingPuts = false;
    const r = await h.save(await h.video());
    const state = await h.store.read(h.identities.paid.subject);
    assert.equal(state.cleanup.length, 3);
    const key = state.cleanup[0];
    assert.ok(state.cleanupTiming[key].retryAfter > h.now());
    await h.blobs.put(key, new Uint8Array([42])); // Remote in-flight PUT completes after first deletion.
    const deferred = await processor(h).process({ kind: "cleanup", athleteId: h.identities.paid.subject });
    assert.ok(deferred.nextCleanupAtMs > h.now());
    assert.ok(await h.blobs.get(key), "deferred sweep waits rather than repeatedly deleting every poll");
    h.advance(301001);
    assert.deepEqual(await processor(h).process({ kind: "cleanup", athleteId: h.identities.paid.subject }), { cleaned: true });
    assert.equal(await h.blobs.get(key), null);
    assert.deepEqual((await h.store.read(h.identities.paid.subject)).cleanup, []);
    assert.equal((await h.ok("GET", BASE)).slots[0].id, r.id, "cleanup never removes finalized video");
    assert.equal((await h.ok("GET", BASE)).slots[0].comparisonContext, null, "unknown setup is not invented");
  });
});

// An explicitly configured real runtime adds actual model acceptance to the
// normal runner. Without it these source lifecycle cases make no model claim.
if (process.env.AEROBEAT_RECORDING_PYTHON && process.env.AEROBEAT_RECORDING_MODEL_PATH && process.env.AEROBEAT_RECORDING_TEST_VIDEO) {
  test("actual private HTTP video reaches CPU model and produces same-context scalar comparisons", async () => {
    const { readFile } = await import("node:fs/promises");
    const { createWorkoutVideoAnalyzer } = await import("../src/domain/workout-video-analysis.js");
    const analyzer = createWorkoutVideoAnalyzer({ python: process.env.AEROBEAT_RECORDING_PYTHON, modelPath: process.env.AEROBEAT_RECORDING_MODEL_PATH });
    const jobs = [];
    await fixture(async h => {
      const bytes = await readFile(process.env.AEROBEAT_RECORDING_TEST_VIDEO);
      const context = { setupId: "approved-project-front-fixture", mode: "flow" };
      let latest;
      for (let i = 0; i < 2; i++) {
        const r = await h.save(bytes, context, 13800);
        assert.equal((await processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(jobs.at(-1))).processed, true);
        latest = await h.ok("GET", `${BASE}/${r.id}`);
        assert.equal(latest.analysis.status, "partial");
        assert.deepEqual(latest.comparisonContext, context);
        assert.deepEqual((await h.ok("GET", BASE)).slots.at(-1).comparisonContext, context);
        assert.ok(latest.analysis.observations.length > 0, "actual model yielded visible measurements");
        assert.equal(latest.analysis.views[0].sampling.truncated, false);
        assert.equal(latest.analysis.views[0].metrics.hipDrop.value, null, "no invented standing baseline");
        if (i === 1) {
          assert.equal(latest.comparisons.length, 1);
          assert.equal(latest.comparisons[0].contextSource, "owner_selected");
          assert.ok(Object.keys(latest.comparisons[0].deltas).length > 0);
          assert.ok(Object.values(latest.comparisons[0].deltas).every(d => Number.isFinite(d.delta)));
        }
      }
      if (process.env.AEROBEAT_RECORDING_TEST_RESULT) await writeFile(process.env.AEROBEAT_RECORDING_TEST_RESULT, JSON.stringify(latest, null, 2));
    }, {}, pendingRuntime(jobs));
  });
}
