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

test("monthly dispatch refusal keeps three retained videos playable and never promises the fourth is queued or saved", async () => {
  const jobs = [], nextMonthAtMs = Date.parse("2027-01-01T00:00:00Z");
  let refuse = false, attempts = 0;
  await fixture(async h => {
    const bytes = await h.video(), retained = [], playback = [];
    for (let i = 0; i < 3; i++) {
      const r = await h.save(bytes);
      assert.deepEqual(await processor(h).process(jobs.at(-1)), { processed: true });
      retained.push(r.id);
      playback.push(await h.ok("GET", `${BASE}/${r.id}/playback?view=front`));
    }
    const before = (await h.ok("GET", BASE)).slots;
    refuse = true;
    const r = await h.begin(), upload = await h.upload(r, bytes);
    assert.equal(r.started.replacesId, retained[0]);
    for (let retry = 0; retry < 2; retry++) {
      const result = await h.finalize(r, upload.body);
      assert.equal(result.status, 200);
      assert.equal(result.body.analysis.status, "unavailable");
      assert.equal(result.body.analysis.reason, "monthly_compute_budget");
      assert.equal(result.body.analysis.nextMonthAtMs, nextMonthAtMs);
      assert.equal(result.body.analysis.message, "Analysis is paused this month.");
      assert.equal(JSON.stringify(result.body).includes("privateBudgetDetails"), false);
      assert.equal(result.body.cameraCount, 0, "unassembled staging is not a saved camera");
      const feedback = await h.ok("GET", `${BASE}/${r.id}`);
      assert.equal(feedback.analysis.status, "unavailable");
      assert.equal(feedback.analysis.reason, "monthly_compute_budget");
      assert.equal(feedback.analysis.nextMonthAtMs, nextMonthAtMs);
      assert.deepEqual((await h.ok("GET", BASE)).slots, before, "refusal and retry leave retained slot DTOs unchanged");
      assert.equal((await h.call("GET", `${BASE}/${r.id}/playback?view=front`)).status, 404);
      const state = await h.store.read(h.identities.paid.subject), device = state.sessions[r.id].devices[r.front];
      assert.equal(device.finalized, undefined);
      assert.equal(device.processingId, undefined, "no worker claim was made");
      assert.ok(device.pendingFinalization, "existing expiry/cleanup still owns staged upload");
      assert.equal(await h.blobs.get(device.videoKey), null, "refused upload has not been assembled");
    }
    assert.equal(attempts, 2);
    assert.equal(jobs.length, 3, "refusal never acknowledges another worker job");
    for (const capability of playback) {
      const response = await fetch(capability.url);
      assert.equal(response.status, 200);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
    }
  }, {}, { enqueueFinalization: async job => {
    if (!refuse) { jobs.push(job); return; }
    attempts++;
    return { reason: "monthly_compute_budget", nextMonthAtMs, privateBudgetDetails: "not-public" };
  } });
});

test("monthly refusal projects only a positive safe-integer next-month hint", async () => {
  let hint;
  await fixture(async h => {
    const bytes = await h.video();
    for (hint of [undefined, null, 0, -1, 1.5, "1798761600000", Number.MAX_SAFE_INTEGER + 1]) {
      const r = await h.begin(), upload = await h.upload(r, bytes);
      const result = await h.finalize(r, upload.body);
      assert.equal(result.status, 200);
      assert.equal(result.body.analysis.status, "unavailable");
      assert.equal(result.body.analysis.reason, "monthly_compute_budget");
      assert.equal(Object.hasOwn(result.body.analysis, "nextMonthAtMs"), false, "invalid trusted-adapter hint is not exposed");
      assert.equal(JSON.stringify(result.body).includes("privateBudgetDetails"), false);
      const feedback = await h.ok("GET", `${BASE}/${r.id}`);
      assert.equal(Object.hasOwn(feedback.analysis, "nextMonthAtMs"), false);
      await h.ok("DELETE", `${BASE}/${r.id}`);
    }
  }, {}, { enqueueFinalization: async () => ({ reason: "monthly_compute_budget", nextMonthAtMs: hint, privateBudgetDetails: "not-public" }) });
});

test("pending dispatch is not queued until its real acknowledgement arrives", async () => {
  let release, entered;
  const held = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  await fixture(async h => {
    const r = await h.begin(), upload = await h.upload(r, await h.video());
    const pending = h.finalize(r, upload.body);
    let result;
    try {
      await started;
      const feedback = await h.ok("GET", `${BASE}/${r.id}`);
      assert.equal(feedback.analysis.status, "unavailable", "persisting a pending manifest is not queue acceptance");
      assert.equal(feedback.analysis.reason, "analysis_dispatch_pending");
      assert.equal(feedback.cameraCount, 0);
      assert.deepEqual((await h.ok("GET", BASE)).slots, []);
    } finally {
      release();
      result = await pending;
    }
    assert.equal(result.status, 200);
    assert.equal(result.body.analysis.status, "queued", "legacy void dispatcher acknowledgement is accepted");
    assert.equal((await h.ok("GET", `${BASE}/${r.id}`)).analysis.status, "queued");
  }, {}, { enqueueFinalization: async () => { entered(); await held; } });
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

test("analyzer receives authoritative end hits aligned once to each assembled video, with no pause subtraction", async () => {
  const jobs = [];
  await fixture(async h => {
    const scoredHitTimesMs = [0, 500, 1000, 1250, 2000, 3250, 3500, 4000, 4500, 5000];
    const r = await h.begin(true, undefined, 5000, { elapsedMs: 5000, scoredHitTimesMs });
    const bytes = await h.video(false, 4), captured = [];
    // Argument capture only: no pose inference or fabricated measurement claim.
    const analyzer = { async analyze(args) {
      captured.push(args);
      assert.equal(typeof args.mediaPath, "string");
      return { status: "unavailable", reason: "argument_capture_only", observations: [] };
    } };
    for (const [view, deviceId, offsetMs, expected] of [
      ["front", r.front, 1000, [0, 250, 1000, 2250, 2500, 3000, 3500, 4000]],
      ["side", r.side, -500, [500, 1000, 1500, 1750, 2500, 3750, 4000]],
    ]) {
      const camera = { ...r, front: deviceId }, uploaded = await h.upload(camera, bytes, false, 5000);
      uploaded.body.actualStartMs = r.started.startAtMs + offsetMs;
      uploaded.body.actualEndMs = uploaded.body.actualStartMs + 5000;
      uploaded.body.pauses = [{ startMs: r.started.startAtMs + 1500, endMs: r.started.startAtMs + 2500 }];
      // Finalization and dispatch are NOT authoritative sources of scored hits.
      uploaded.body.scoredHitTimesMs = [42];
      assert.equal((await h.finalize(camera, uploaded.body)).status, 200);
      const job = jobs.at(-1);
      const before = (await h.store.read(job.athleteId)).sessions[r.id].devices[deviceId];
      assert.equal(before.offsetMs, undefined, "offset is not pre-populated before worker completion");
      assert.deepEqual(await processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process({ ...job, scoredHitTimesMs: [99] }), { processed: true });
      const args = captured.at(-1);
      assert.equal(args.view, view);
      assert.deepEqual(args.scoredHitTimesMs, expected, "inclusive actual-video boundaries, not declared 5000ms duration; no pause subtraction");
      const after = (await h.store.read(job.athleteId)).sessions[r.id].devices[deviceId];
      assert.equal(after.offsetMs, offsetMs);
      assert.equal(after.durationMs, 4000, "real ffprobe assembled duration");
    }
    assert.equal(captured.length, 2);
    const feedback = await h.ok("GET", `${BASE}/${r.id}`);
    assert.equal(feedback.analysis.scoredHitEventsAvailable, true);
    assert.equal(JSON.stringify(feedback).includes('"scoredHitTimesMs"'), false);
    assert.deepEqual((await h.store.read(h.identities.paid.subject)).sessions[r.id].scoredHitTimesMs, scoredHitTimesMs, "video alignment never mutates session events");
  }, {}, pendingRuntime(jobs));
});

test("legacy and explicitly empty end events both send baseline [] but preserve summary availability", async () => {
  const jobs = [];
  await fixture(async h => {
    const bytes = await h.video(), captured = [];
    const analyzer = { async analyze(args) {
      captured.push(args);
      return { status: "unavailable", reason: "argument_capture_only", observations: [] };
    } };
    for (const [endFields, available] of [[{}, false], [{ scoredHitTimesMs: [] }, true]]) {
      const r = await h.begin(false, undefined, 1000, endFields), uploaded = await h.upload(r, bytes);
      assert.equal((await h.finalize(r, uploaded.body)).status, 200);
      assert.deepEqual(await processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(jobs.at(-1)), { processed: true });
      assert.deepEqual(captured.at(-1).scoredHitTimesMs, [], "analyzer always receives an array for baseline sampling");
      assert.equal((await h.ok("GET", `${BASE}/${r.id}`)).analysis.scoredHitEventsAvailable, available);
      assert.equal((await h.ok("GET", BASE)).slots.at(-1).analysis.scoredHitEventsAvailable, available);
    }
    assert.equal(captured.length, 2);
  }, {}, pendingRuntime(jobs));
});

test("published busy/configuration/overrun refusals never fake queued or monthly pause", async () => {
  for (const reason of ["analysis_busy", "analysis_configuration", "analysis_cost_overrun"]) {
    await fixture(async h => {
      const saved = await h.save(await h.video());
      for (const feedback of [saved.feedback, await h.ok("GET", `${BASE}/${saved.id}`)]) {
        assert.equal(feedback.analysis.status, "unavailable");
        assert.equal(feedback.analysis.reason, reason);
        assert.equal(feedback.analysis.message, undefined);
        assert.equal(feedback.analysis.nextMonthAtMs, undefined);
        assert.equal(feedback.retryable, true);
        assert.equal(feedback.cameraCount, 0, "refusal did not assemble a playable camera");
      }
      assert.equal((await h.ok("GET", BASE)).slots.length, 0);
    }, {}, { enqueueFinalization: async () => ({ reason, nextMonthAtMs: Date.parse("2027-01-01T00:00:00Z"), message: "Analysis is paused this month." }) });
  }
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
