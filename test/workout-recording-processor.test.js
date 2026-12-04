import assert from "node:assert/strict";
import { writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { suite, test } from "../scripts/run-tests.js";
import { fixture } from "./workout-recordings-http.test.js";
import { createWorkoutRecordingProcessor } from "../src/domain/workout-recording-processor.js";

const BASE = "/v1/workout-recordings";
const pendingRuntime = jobs => ({ enqueueFinalization: async job => { jobs.push(job); } });
const analysisJob = job => ({ ...job, kind: "analyze" });
export const localVideoReader = h => async (key, use) => {
  const file = join(h.root, "private-worker-input.webm"), bytes = await h.blobs.get(key);
  assert.ok(bytes, "worker reads authoritative stored video, not a request URL");
  await writeFile(file, bytes);
  try { return await use(file); } finally { await rm(file, { force: true }); }
};
const processor = (h, extra = {}) => createWorkoutRecordingProcessor({ store: h.store, media: h.media, now: h.now, ...extra });

suite("deferred private recording processing");
test("ordered finalization publishes four real videos and replaces only after assembly without model configuration", async () => {
  const jobs = [];
  await fixture(async h => {
    const bytes = await h.video(), retained = [];
    for (let i = 0; i < 4; i++) {
      const saved = await h.save(bytes), job = jobs.at(-1);
      assert.equal(saved.feedback.cameraCount, 0);
      assert.equal(saved.feedback.analysis.status, "unavailable", "assembly acknowledgement is not CPU queue acceptance");
      assert.deepEqual((await h.ok("GET", BASE)).slots.map(s => s.id), retained);
      assert.equal((await h.finalize(saved, saved.uploaded.body)).status, 200);
      assert.deepEqual(jobs.at(-1), job);
      assert.deepEqual(await processor(h).process(job), { processed: true });
      retained.push(saved.id); if (retained.length > 3) retained.shift();
      const slots = (await h.ok("GET", BASE)).slots;
      assert.deepEqual(slots.map(s => s.id), retained);
      assert.equal(slots.at(-1).analysis.status, "unavailable");
      assert.equal(slots.at(-1).cameraCount, 1);
      const playback = await h.ok("GET", `${BASE}/${saved.id}/playback?view=front`);
      assert.deepEqual(Buffer.from(await (await fetch(playback.url)).arrayBuffer()), bytes);
      assert.deepEqual(await processor(h).process(job), { processed: false });
    }
  }, {}, pendingRuntime(jobs));
});

test("separate real admission refusal never prevents fourth video publication, replacement or playback", async () => {
  const { createRecordingAnalysisDispatcher } = await import("../src/domain/recording-analysis-dispatcher.js");
  const jobs = [];
  await fixture(async h => {
    const bytes = await h.video(), saved = [];
    let submits = 0;
    const dispatcher = createRecordingAnalysisDispatcher({ store: h.store, now: h.now,
      settings: { rateMicrousdPerBilledSecond: 10, worstCaseBilledSeconds: 10, monthlyLimitMicrousd: 100 },
      submit: async () => { submits++; } }); // Synthetic trusted pricing, no provider claim.
    for (let i = 0; i < 4; i++) {
      const r = await h.save(bytes), job = jobs.at(-1);
      await processor(h).process(job);
      saved.push(r);
      const decision = await dispatcher.dispatch(job);
      if (i === 0) {
        assert.equal(decision.status, "submitted");
        h.advance(10000);
        // Explicit SYNTHETIC trusted billing input, never inferred from a CPU result.
        await dispatcher.finish(job, { billedWallSeconds: 10 });
      } else assert.equal(decision.reason, "monthly_compute_budget");
      const feedback = await h.ok("GET", `${BASE}/${r.id}`);
      assert.equal(feedback.cameraCount, 1);
      if (i > 0) {
        assert.equal(feedback.analysis.status, "unavailable");
        assert.equal(feedback.analysis.reason, "monthly_compute_budget");
        assert.equal(feedback.analysis.message, "Analysis is paused this month.");
        assert.ok(Number.isSafeInteger(feedback.analysis.nextMonthAtMs));
      }
      const playback = await h.ok("GET", `${BASE}/${r.id}/playback?view=front`);
      assert.deepEqual(Buffer.from(await (await fetch(playback.url)).arrayBuffer()), bytes);
      assert.equal((await h.finalize(r, r.uploaded.body)).status, 200);
      if (i > 0) assert.equal((await dispatcher.dispatch(job)).reason, "monthly_compute_budget");
    }
    assert.equal(submits, 1, "only the first admitted analysis reached the submit stub");
    assert.deepEqual((await h.ok("GET", BASE)).slots.map(s => s.id), saved.slice(1).map(r => r.id));
    assert.equal((await h.call("GET", `${BASE}/${saved[0].id}/playback?view=front`)).status, 404);
  }, {}, pendingRuntime(jobs));
});

test("pending assembly dispatch never claims CPU queued before or after acknowledgement", async () => {
  let release, entered;
  const held = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
  await fixture(async h => {
    const r = await h.begin(), uploaded = await h.upload(r, await h.video());
    const pending = h.finalize(r, uploaded.body);
    let result;
    try {
      await started;
      const feedback = await h.ok("GET", `${BASE}/${r.id}`);
      assert.equal(feedback.analysis.status, "unavailable");
      assert.equal(feedback.cameraCount, 0);
      assert.deepEqual((await h.ok("GET", BASE)).slots, []);
    } finally { release(); result = await pending; }
    assert.equal(result.status, 200);
    assert.equal(result.body.analysis.status, "unavailable", "finalizer queue is not analysis queue");
  }, {}, { enqueueFinalization: async () => { entered(); await held; } });
});

test("assembly dispatch failure remains retryable and cannot publish missing media", async () => {
  let fail = true; const jobs = [];
  await fixture(async h => {
    const r = await h.begin(), uploaded = await h.upload(r, await h.video());
    assert.equal((await h.finalize(r, uploaded.body)).status, 503);
    assert.equal((await h.ok("GET", `${BASE}/${r.id}`)).analysis.status, "unavailable");
    assert.equal((await h.ok("GET", BASE)).slots.length, 0);
    fail = false;
    assert.equal((await h.finalize(r, uploaded.body)).status, 200);
    assert.deepEqual(await processor(h).process(jobs[0]), { processed: true });
  }, {}, { enqueueFinalization: async job => { if (fail) throw Error("synthetic dispatch failure"); jobs.push(job); } });
});

test("deleting during separate analysis suppresses stale publication and removes saved media", async () => {
  const jobs = [];
  await fixture(async h => {
    const r = await h.save(await h.video()), job = jobs[0];
    await processor(h).process(job);
    let release, entered;
    const held = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
    const analyzer = { async analyze() { entered(); await held; return { status: "unavailable", reason: "argument_capture_only", observations: [] }; } };
    const running = processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(analysisJob(job));
    await started;
    await assert.rejects(processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(analysisJob(job)), e => e.code === "input_stale");
    const key = (await h.store.read(job.athleteId)).sessions[r.id].devices[r.front].videoKey;
    await h.ok("DELETE", `${BASE}/${r.id}`);
    release();
    assert.deepEqual(await running, { processed: false });
    assert.equal(await h.blobs.get(key), null);
    assert.equal((await h.ok("GET", BASE)).slots.length, 0);
  }, {}, pendingRuntime(jobs));
});

test("analysis failure preserves already saved playback and is independent of finalizer model setup", async () => {
  const jobs = [];
  await fixture(async h => {
    const bytes = await h.video(), r = await h.save(bytes), job = jobs[0];
    let calls = 0;
    const analyzer = { async analyze() { calls++; throw Error("synthetic analysis failure"); } };
    await processor(h, { analyzer }).process(job); // No local model reader is needed for assembly.
    assert.equal(calls, 0);
    await assert.rejects(processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(analysisJob(job)));
    assert.equal(calls, 1);
    const feedback = await h.ok("GET", `${BASE}/${r.id}`);
    assert.equal(feedback.analysis.status, "unavailable");
    assert.equal(feedback.cameraCount, 1);
    const playback = await h.ok("GET", `${BASE}/${r.id}/playback?view=front`);
    assert.deepEqual(Buffer.from(await (await fetch(playback.url)).arrayBuffer()), bytes);
    await processor(h, { analyzer }).process({ kind: "cleanup", athleteId: job.athleteId });
    assert.equal(calls, 1, "cleanup does not initialize or invoke a model");
  }, {}, pendingRuntime(jobs));
});

test("non-revocable PUT cleanup waits for expiry without deleting saved media", async () => {
  await fixture(async h => {
    h.media.revokesOutstandingPuts = false;
    const r = await h.save(await h.video()), state = await h.store.read(h.identities.paid.subject), key = state.cleanup[0];
    assert.equal(state.cleanup.length, 3);
    await h.blobs.put(key, new Uint8Array([42]));
    assert.ok((await processor(h).process({ kind: "cleanup", athleteId: h.identities.paid.subject })).nextCleanupAtMs > h.now());
    assert.ok(await h.blobs.get(key));
    h.advance(301001);
    assert.deepEqual(await processor(h).process({ kind: "cleanup", athleteId: h.identities.paid.subject }), { cleaned: true });
    assert.equal(await h.blobs.get(key), null);
    assert.equal((await h.ok("GET", BASE)).slots[0].id, r.id);
  });
});

test("deferred assembly honors fifteen-second grace while preserving actual four-second video", async () => {
  const jobs = [];
  await fixture(async h => {
    const r = await h.begin(false, undefined, 4000, { elapsedMs: 4000, scoredHitTimesMs: [2000] });
    const bytes = await h.video(false, 4), uploaded = await h.upload(r, bytes, false, 4000, 8500);
    uploaded.body.elapsedMs = 17000;
    assert.equal((await h.finalize(r, uploaded.body)).status, 200);
    await processor(h).process(jobs.at(-1));
    const feedback = await h.ok("GET", `${BASE}/${r.id}`);
    assert.equal(feedback.durationSec, 4);
    const d = (await h.store.read(h.identities.paid.subject)).sessions[r.id].devices[r.front];
    assert.equal(d.timing.actualEndMs, r.started.startAtMs + 4000);
    const playback = await h.ok("GET", `${BASE}/${r.id}/playback?view=front`);
    assert.deepEqual(Buffer.from(await (await fetch(playback.url)).arrayBuffer()), bytes);
    const over = await h.begin(false, undefined, 4000, { elapsedMs: 4000 });
    const oversized = await h.upload(over, await h.video(false, 18), false, 17000);
    assert.equal((await h.finalize(over, oversized.body)).status, 200);
    await assert.rejects(processor(h).process(jobs.at(-1)), "actual ffprobe rejects raw duration beyond cap plus tail");
    assert.equal((await h.call("GET", `${BASE}/${over.id}/playback?view=front`)).status, 404);
  }, { "recordings.maxDurationMs": 2000 }, pendingRuntime(jobs));
});

test("continuous per-view clock converts authoritative hits once using positive and negative camera offsets", async () => {
  const jobs = [];
  await fixture(async h => {
    const hits = [0, 500, 1000, 1250, 2000, 3250, 3500, 4000, 4500, 5000];
    const r = await h.begin(true, undefined, 5000, { elapsedMs: 5000, scoredHitTimesMs: hits }), bytes = await h.video(false, 4), captured = [];
    const analyzer = { async analyze(args) { captured.push(args); return { status: "unavailable", reason: "argument_capture_only", observations: [] }; } };
    for (const [view, deviceId, offsetMs, expected] of [
      ["front", r.front, 1000, [0, 250, 1000, 2250, 2500, 3000, 3500, 4000]],
      ["side", r.side, -500, [500, 1000, 1500, 1750, 2500, 3750, 4000]],
    ]) {
      const camera = { ...r, front: deviceId }, uploaded = await h.upload(camera, bytes, false, 5000);
      uploaded.body.actualStartMs += offsetMs; uploaded.body.actualEndMs += offsetMs;
      uploaded.body.scoredHitTimesMs = [42];
      assert.equal((await h.finalize(camera, uploaded.body)).status, 200);
      const job = jobs.at(-1);
      await processor(h).process(job);
      assert.equal(captured.length, view === "front" ? 0 : 1, "finalization did not invoke analyzer");
      await processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process({ ...analysisJob(job), scoredHitTimesMs: [99] });
      assert.equal(captured.at(-1).view, view);
      assert.deepEqual(captured.at(-1).scoredHitTimesMs, expected, "actual duration boundaries; request arrays never override persisted end");
      assert.equal((await h.store.read(job.athleteId)).sessions[r.id].devices[deviceId].offsetMs, offsetMs);
    }
    const feedback = await h.ok("GET", `${BASE}/${r.id}`);
    assert.equal(feedback.analysis.scoredHitEventsAvailable, true);
    assert.equal(JSON.stringify(feedback).includes('"scoredHitTimesMs"'), false);
    assert.deepEqual((await h.store.read(h.identities.paid.subject)).sessions[r.id].scoredHitTimesMs, hits);
  }, {}, pendingRuntime(jobs));
});

test("encoder pause ten to twenty seconds drops inside hits and maps twenty-five to fifteen exactly once", async () => {
  const jobs = [];
  await fixture(async h => {
    const bytes = await h.video(false, 20), captured = [];
    const analyzer = { async analyze(args) { captured.push(args); return { status: "unavailable", reason: "argument_capture_only", observations: [] }; } };
    for (const [clock, expected, available] of [["paused", [0, 10000, 15000, 18000, 20000], true], ["paused-late", [9000, 14000, 17000, 19000], true], ["continuous", [0, 10000, 15000, 20000], true], ["absent", [], false]]) {
      const r = await h.begin(false, undefined, 30000, { elapsedMs: 30000, scoredHitTimesMs: [0, 10000, 15000, 20000, 25000, 28000, 30000] });
      const uploaded = await h.upload(r, bytes, false, 30000);
      if (clock.startsWith("paused")) uploaded.body.pauses = [{ startMs: r.started.startAtMs + 10000, endMs: r.started.startAtMs + 20000 }];
      if (clock === "paused-late") { uploaded.body.actualStartMs += 1000; uploaded.body.actualEndMs += 1000; }
      if (clock === "absent") delete uploaded.body.pauses;
      assert.equal((await h.finalize(r, uploaded.body)).status, 200);
      const job = jobs.at(-1);
      await processor(h).process(job);
      await processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(analysisJob(job));
      assert.deepEqual(captured.at(-1).scoredHitTimesMs, expected);
      assert.equal((await h.ok("GET", `${BASE}/${r.id}`)).analysis.scoredHitEventsAvailable, available);
      if (clock === "paused") assert.equal(captured.at(-1).scoredHitTimesMs.includes(25000), false);
    }
  }, {}, pendingRuntime(jobs));
});

test("analysis cutoff inside an encoder pause excludes partial pause overlap from raw tail", async () => {
  const jobs = [];
  await fixture(async h => {
    const r = await h.begin(false, undefined, 20000, { elapsedMs: 20000, scoredHitTimesMs: [1000, 18000] });
    const uploaded = await h.upload(r, await h.video(false, 20), false, 30000);
    uploaded.body.pauses = [{ startMs: r.started.startAtMs + 15000, endMs: r.started.startAtMs + 25000 }];
    assert.equal((await h.finalize(r, uploaded.body)).status, 200, "thirty-second raw span fits twenty-second logical cap plus fifteen-second grace");
    const job = jobs.at(-1);
    await processor(h).process(job);
    let captured;
    const analyzer = { async analyze(args) {
      captured = args;
      return { status: "unavailable", reason: "argument_capture_only", observations: [] };
    } };
    await processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(analysisJob(job));
    assert.equal(captured.analysisEndMs, 15000, "subtract five seconds of pause overlap through the logical cutoff, not only completed pauses");
    assert.deepEqual(captured.scoredHitTimesMs, [1000], "hit inside pause is dropped; hit before pause keeps its clock");
    const feedback = await h.ok("GET", `${BASE}/${r.id}`);
    assert.equal(feedback.durationSec, 20, "raw probed duration remains honest and separate from analysis cutoff");
    assert.equal(feedback.analysis.scoredHitEventsAvailable, true);
  }, { "recordings.maxDurationMs": 20000 }, pendingRuntime(jobs));
});

test("ended boundary projects through camera origin and pause overlap, with conservative unknown-clock tail", async () => {
  const jobs = [];
  await fixture(async h => {
    const bytes = await h.video(false, 9);
    for (const [elapsedMs, knownPause, expectedEndMs, expectedHits] of [
      [10000, true, 7000, [0, 5000, 7000]],
      [6000, true, 4000, [0]],
      [6000, false, 3000, []],
    ]) {
      const hits = elapsedMs === 10000 ? [1000, 5000, 8000, 10000] : [1000, 5000, 6000];
      const r = await h.begin(false, undefined, elapsedMs, { elapsedMs, scoredHitTimesMs: hits });
      const uploaded = await h.upload(r, bytes, false, 11000);
      uploaded.body.actualStartMs = r.started.startAtMs + 1000;
      uploaded.body.actualEndMs = r.started.startAtMs + 12000;
      if (knownPause) uploaded.body.pauses = [{ startMs: r.started.startAtMs + 5000, endMs: r.started.startAtMs + 7000 }];
      else delete uploaded.body.pauses;
      assert.equal((await h.finalize(r, uploaded.body)).status, 200);
      const job = jobs.at(-1);
      await processor(h).process(job);
      let captured;
      const analyzer = { async analyze(args) {
        captured = args;
        return { status: "unavailable", reason: "argument_capture_only", observations: [] };
      } };
      await processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(analysisJob(job));
      assert.equal(captured.analysisEndMs, expectedEndMs, "actual ended boundary, not maximum cap, excludes known raw tail");
      assert.deepEqual(captured.scoredHitTimesMs, expectedHits);
      const feedback = await h.ok("GET", `${BASE}/${r.id}`);
      assert.equal(feedback.durationSec, 9, "real probe duration stays separate from analysis boundary");
      assert.equal(feedback.analysis.scoredHitEventsAvailable, knownPause);
    }
  }, {}, pendingRuntime(jobs));
});

test("legacy absent and known empty end events both use baseline arrays with distinct availability", async () => {
  const jobs = [];
  await fixture(async h => {
    const bytes = await h.video(), captured = [];
    const analyzer = { async analyze(args) { captured.push(args); return { status: "unavailable", reason: "argument_capture_only", observations: [] }; } };
    for (const [endFields, available] of [[{}, false], [{ scoredHitTimesMs: [] }, true]]) {
      const r = await h.begin(false, undefined, 1000, endFields), uploaded = await h.upload(r, bytes);
      assert.equal((await h.finalize(r, uploaded.body)).status, 200);
      const job = jobs.at(-1); await processor(h).process(job);
      await processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(analysisJob(job));
      assert.deepEqual(captured.at(-1).scoredHitTimesMs, []);
      assert.equal((await h.ok("GET", `${BASE}/${r.id}`)).analysis.scoredHitEventsAvailable, available);
    }
  }, {}, pendingRuntime(jobs));
});

// Only explicitly configured runs exercise a real model. Argument-capture cases above do not.
if (process.env.AEROBEAT_RECORDING_PYTHON && process.env.AEROBEAT_RECORDING_MODEL_PATH && process.env.AEROBEAT_RECORDING_TEST_VIDEO) {
  test("actual private HTTP video reaches separate CPU analysis and same-context scalar comparisons", async () => {
    const { readFile } = await import("node:fs/promises");
    const { createWorkoutVideoAnalyzer } = await import("../src/domain/workout-video-analysis.js");
    const analyzer = createWorkoutVideoAnalyzer({ python: process.env.AEROBEAT_RECORDING_PYTHON, modelPath: process.env.AEROBEAT_RECORDING_MODEL_PATH });
    const jobs = [];
    await fixture(async h => {
      const bytes = await readFile(process.env.AEROBEAT_RECORDING_TEST_VIDEO), context = { setupId: "approved-project-front-fixture", mode: "flow" };
      let latest;
      for (let i = 0; i < 2; i++) {
        const r = await h.save(bytes, context, 13800), job = jobs.at(-1);
        await processor(h).process(job);
        assert.equal((await processor(h, { analyzer, withLocalVideo: localVideoReader(h) }).process(analysisJob(job))).processed, true);
        latest = await h.ok("GET", `${BASE}/${r.id}`);
        assert.equal(latest.analysis.status, "partial");
        assert.deepEqual(latest.comparisonContext, context);
        assert.ok(latest.analysis.observations.length > 0);
        assert.equal(latest.analysis.views[0].sampling.truncated, false);
        assert.equal(latest.analysis.views[0].metrics.hipDrop.value, null);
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
