// Source-only contract tests: the fake child is Node, not a Python/model inference claim.
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createWorkoutVideoAnalyzer, compareWorkoutVideoAnalyses } from "../src/domain/workout-video-analysis.js";

const cases = [];
const test = (name, fn) => cases.push({ name, fn });
const input = { mediaPath: "/private/video clip; echo secret.mp4", view: "front" };
const ready = (overrides = {}) => ({
  schemaVersion: 1, metricVersion: "modest2d-v1", modelVersion: "fixture-only-v1",
  status: "ready", view: "front", observations: [], metrics: { reach: { value: 12, unit: "degrees" } }, ...overrides,
});
const failed = (view = "front") => ({ schemaVersion: 1, metricVersion: "modest2d-v1", status: "unavailable", reason: "analysis_worker_failed", view, observations: [] });
async function withWorker(source, fn, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), "workout-video-wrapper-"));
  try {
    const scriptPath = join(dir, "fake worker.cjs");
    await writeFile(scriptPath, source);
    await fn(createWorkoutVideoAnalyzer({ python: process.execPath, modelPath: "/private/model path.task", scriptPath, ...options }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("missing configuration is truthfully unavailable", async () => {
  for (const config of [{}, { python: process.execPath }, { modelPath: "/model.task" }]) {
    assert.deepEqual(await createWorkoutVideoAnalyzer(config).analyze(input), {
      ...failed(), reason: "analysis_worker_not_configured",
    });
  }
  assert.equal((await createWorkoutVideoAnalyzer().analyze({ ...input, view: "side" })).view, "side");
});

test("invalid caller arguments throw TypeError even without a worker", async () => {
  const analyzer = createWorkoutVideoAnalyzer();
  for (const bad of [undefined, {}, null, { ...input, mediaPath: "relative.mp4" }, { ...input, mediaPath: "https://example.test/video" },
    { ...input, mediaPath: "/bad\0path" }, { ...input, mediaPath: 2 }, { ...input, view: "rear" },
    { ...input, mirrored: "true" }, { ...input, standingBaselineSec: -1 }, { ...input, standingBaselineSec: 0 }, { ...input, standingBaselineSec: Infinity }, { ...input, standingBaselineSec: "2" }]) {
    await assert.rejects(() => analyzer.analyze(bad), TypeError);
  }
  for (const config of [{ timeoutMs: 0 }, { timeoutMs: Infinity }, { timeoutMs: 1.5 }, { python: [] }, { modelPath: "" }, { scriptPath: "" }]) {
    assert.throws(() => createWorkoutVideoAnalyzer(config), TypeError);
  }
});

test("execFile preserves arguments literally and forwards optional flags", async () => {
  const source = `const args = process.argv.slice(2); console.log(JSON.stringify({ ...${JSON.stringify(ready())}, view: args[args.indexOf('--view') + 1], args }));`;
  await withWorker(source, async (analyzer) => {
    const result = await analyzer.analyze({ ...input, view: "side", mirrored: true, standingBaselineSec: 2.5 });
    assert.equal(result.status, "ready");
    assert.equal(result.view, "side");
    assert.deepEqual(result.args, ["--media-path", input.mediaPath, "--view", "side", "--model-path", "/private/model path.task", "--mirrored", "--standing-baseline-sec", "2.5"]);
    assert.deepEqual((await analyzer.analyze(input)).args, ["--media-path", input.mediaPath, "--view", "front", "--model-path", "/private/model path.task"]);
    await assert.rejects(() => analyzer.analyze({ ...input, standingBaselineSec: 0 }), TypeError);
  });
});

test("valid ready, partial, unavailable and insufficient_visibility DTOs pass through unchanged", async () => {
  for (const status of ["ready", "partial", "unavailable", "insufficient_visibility"]) {
    const dto = ready({ status, reason: "fixture_reason" });
    await withWorker(`console.log(${JSON.stringify(JSON.stringify(dto))});`, async (analyzer) => {
      assert.deepEqual(await analyzer.analyze(input), dto);
    });
  }
});

test("invalid JSON, versions, status and view fail closed", async () => {
  for (const dto of [null, [], ready({ schemaVersion: 2 }), ready({ metricVersion: "other" }), ready({ status: "done" }), ready({ view: "side" }), ready({ observations: null })]) {
    await withWorker(`console.log(${JSON.stringify(JSON.stringify(dto))});`, async (analyzer) => {
      assert.deepEqual(await analyzer.analyze(input), failed());
    });
  }
  await withWorker("console.log('not JSON');", async (analyzer) => assert.deepEqual(await analyzer.analyze(input), failed()));
});

test("process failure, missing executable and timeout redact diagnostics", async () => {
  await withWorker("console.error('/private/secret stderr'); process.exit(7);", async (analyzer) => {
    assert.deepEqual(await analyzer.analyze(input), failed());
  });
  await withWorker("setInterval(() => {}, 1000);", async (analyzer) => {
    assert.deepEqual(await analyzer.analyze(input), failed());
  }, { timeoutMs: 50 });
  assert.deepEqual(await createWorkoutVideoAnalyzer({ python: "/missing/private/python", modelPath: "/private/model" }).analyze(input), failed());
});

const context = { sameOwner: true, sameSetup: true, sameMode: true };
test("comparison requires every context flag explicitly true", async () => {
  for (const flags of [undefined, {}, { ...context, sameOwner: false }, { ...context, sameSetup: 1 }, { ...context, sameMode: undefined }]) {
    assert.equal(compareWorkoutVideoAnalyses(ready(), ready(), flags).comparable, false);
  }
});

test("comparison requires compatible usable analyses and model versions", async () => {
  for (const dto of [null, ready({ schemaVersion: 2 }), ready({ status: "unavailable" }), ready({ status: "insufficient_visibility" }), ready({ view: "side" }),
    ready({ metricVersion: "other" }), ready({ modelVersion: "other" }), ready({ modelVersion: undefined }), ready({ view: "rear" })]) {
    assert.equal(compareWorkoutVideoAnalyses(dto, ready(), context).comparable, false);
    assert.equal(compareWorkoutVideoAnalyses(ready(), dto, context).comparable, false);
  }
});

test("comparison returns shared finite same-unit scalar deltas, never improvement", async () => {
  const current = ready({ status: "partial", metrics: {
    reach: { value: 15, unit: "degrees" }, less: { value: 1, unit: "ratio" }, equal: { value: 0, unit: "ratio" },
    onlyCurrent: { value: 10, unit: "ratio" }, string: { value: "4", unit: "ratio" },
    infinite: { value: Infinity, unit: "ratio" }, missing: null, mismatch: { value: 4, unit: "cm" },
    vector: { value: [1, 2], unit: "ratio" }, overflow: { value: Number.MAX_VALUE, unit: "ratio" },
  } });
  const previous = ready({ metrics: {
    reach: { value: 12, unit: "degrees" }, less: { value: 2, unit: "ratio" }, equal: { value: 0, unit: "ratio" },
    onlyPrevious: { value: 2, unit: "ratio" }, string: { value: 3, unit: "ratio" }, infinite: { value: 2, unit: "ratio" },
    missing: { value: 1, unit: "ratio" }, mismatch: { value: 3, unit: "degrees" }, vector: { value: 2, unit: "ratio" },
    overflow: { value: -Number.MAX_VALUE, unit: "ratio" },
  } });
  const snapshot = JSON.stringify([current, previous]);
  assert.deepEqual(compareWorkoutVideoAnalyses(current, previous, context), {
    comparable: true, view: "front", metricVersion: "modest2d-v1", modelVersion: "fixture-only-v1", deltas: {
      reach: { current: 15, previous: 12, delta: 3, unit: "degrees" },
      less: { current: 1, previous: 2, delta: -1, unit: "ratio" }, equal: { current: 0, previous: 0, delta: 0, unit: "ratio" },
    },
  });
  assert.equal(JSON.stringify([current, previous]), snapshot);
  assert.deepEqual(compareWorkoutVideoAnalyses(ready({ metrics: {} }), ready(), context).deltas, {});
});

// The repository runner has no focus option. Support direct execution too, without changing it.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const { name, fn } of cases) {
    await fn();
    console.log(`ok source-only workout video analysis :: ${name}`);
  }
  console.log(`${cases.length} passing (source-only; no real model inference)`);
} else {
  const runner = await import("../scripts/run-tests.js");
  runner.suite("workout video analysis (source-only)");
  for (const { name, fn } of cases) runner.test(name, fn);
}
