// Source-only contract tests: the fake child is Node, not a Python/model inference claim.
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, access, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createWorkoutVideoAnalyzer, compareWorkoutVideoAnalyses } from "../src/domain/workout-video-analysis.js";

const cases = [];
const test = (name, fn) => cases.push({ name, fn });
const input = { mediaPath: "/private/video clip; echo secret.mp4", view: "front" };
const ready = (overrides = {}) => ({
  schemaVersion: 1, metricVersion: "modest2d-v2", modelVersion: "fixture-only-v1",
  status: "ready", view: "front", observations: [], metrics: { reach: { value: 12, unit: "degrees" } }, ...overrides,
});
const failed = (view = "front") => ({ schemaVersion: 1, metricVersion: "modest2d-v2", status: "unavailable", reason: "analysis_worker_failed", view, observations: [] });
async function withWorker(source, fn, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), "workout-video-wrapper-"));
  try {
    const scriptPath = join(dir, "fake worker.cjs");
    await writeFile(scriptPath, source);
    await fn(createWorkoutVideoAnalyzer({ python: process.execPath, modelPath: "/private/model path.task", scriptPath, ...options }), dir);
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
  for (const config of [{ timeoutMs: 0 }, { timeoutMs: Infinity }, { timeoutMs: 1.5 }, { timeoutMs: 2147483648 }, { timeoutMs: Number.MAX_SAFE_INTEGER }, { python: [] }, { modelPath: "" }, { scriptPath: "" }]) {
    assert.throws(() => createWorkoutVideoAnalyzer(config), TypeError);
  }
});

test("execFile preserves arguments literally and forwards optional flags", async () => {
  const source = `const args = process.argv.slice(2); console.log(JSON.stringify({ ...${JSON.stringify(ready())}, view: args[args.indexOf('--view') + 1], args }));`;
  await withWorker(source, async (analyzer) => {
    const result = await analyzer.analyze({ ...input, view: "side", mirrored: true, standingBaselineSec: 2.5 });
    assert.equal(result.status, "ready");
    assert.equal(result.view, "side");
    assert.deepEqual(result.args, ["--media-path", input.mediaPath, "--view", "side", "--model-path", "/private/model path.task", "--max-wall-seconds", "7315", "--mirrored", "--standing-baseline-sec", "2.5"]);
    assert.deepEqual((await analyzer.analyze(input)).args, ["--media-path", input.mediaPath, "--view", "front", "--model-path", "/private/model path.task", "--max-wall-seconds", "7315"]);
    await assert.rejects(() => analyzer.analyze({ ...input, standingBaselineSec: 0 }), TypeError);
  });
});

test("optional trusted analysis cutoff forwards one scalar without changing the wall budget", async () => {
  const source = `const args = process.argv.slice(2); console.log(JSON.stringify({ ...${JSON.stringify(ready())}, args }));`;
  await withWorker(source, async (analyzer) => {
    const baseArgs = ['--media-path', input.mediaPath, '--view', 'front', '--model-path', '/private/model path.task', '--max-wall-seconds', '7315'];
    for (const payload of [input, { ...input, analysisEndMs: undefined }]) {
      assert.deepEqual((await analyzer.analyze(payload)).args, baseArgs);
    }
    // Full session, camera starting one second late, lower cap, empty window, fractional milliseconds.
    for (const analysisEndMs of [3600000, 3599000, 1500, 0, 1500.5]) {
      assert.deepEqual((await analyzer.analyze({ ...input, analysisEndMs })).args,
        [...baseArgs, '--analysis-end-ms', String(analysisEndMs)]);
    }
  });
});

test("invalid analysis cutoffs throw before configuration checks or spawning", async () => {
  const badValues = [null, '1500', '', NaN, Infinity, -Infinity, -1, -0.1, 3600001, 3600000.1, true, false, {}, [], 1n, new Number(1500)];
  await withWorker("require('node:fs').writeFileSync(require('node:path').join(__dirname, 'spawned'), 'yes');", async (analyzer, dir) => {
    for (const analysisEndMs of badValues) {
      for (const target of [analyzer, createWorkoutVideoAnalyzer()]) {
        await assert.rejects(() => target.analyze({ ...input, analysisEndMs }), TypeError);
      }
    }
    await assert.rejects(access(join(dir, 'spawned')), { code: 'ENOENT' });
  });
});

test("zero cutoff preserves the worker empty-analysis-window DTO", async () => {
  const dto = ready({ status: 'unavailable', reason: 'empty_analysis_window', sampling: {
    sampledFrames: 0, decodedFrames: 0, truncated: true, stopReason: 'analysis_end_limit', reachedEof: false,
  } });
  await withWorker(`require('node:assert/strict').equal(process.argv.at(-1), '0'); console.log(${JSON.stringify(JSON.stringify(dto))});`, async (analyzer) => {
    assert.deepEqual(await analyzer.analyze({ ...input, analysisEndMs: 0 }), dto);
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

// Runs in the actual fake child: reads the private file before that child exits.
const eventWorker = `
  const fs = require('node:fs');
  const path = require('node:path');
  const os = require('node:os');
  const assert = require('node:assert/strict');
  const args = process.argv.slice(2);
  const flag = args.indexOf('--scored-hit-times-path');
  assert.notEqual(flag, -1);
  const eventPath = args[flag + 1];
  assert.equal(path.dirname(path.dirname(eventPath)), os.tmpdir());
  assert.equal(fs.statSync(eventPath).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(eventPath)).mode & 0o777, 0o700);
  assert.equal(args.length, args.includes('--analysis-end-ms') ? 12 : 10); // No individual hit times in argv.
  const times = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  fs.writeFileSync(path.join(__dirname, 'event-path'), eventPath);
`;
async function assertEventsRemoved(dir) {
  const eventPath = await readFile(join(dir, 'event-path'), 'utf8');
  await assert.rejects(access(eventPath), { code: 'ENOENT' });
  await assert.rejects(access(resolve(eventPath, '..')), { code: 'ENOENT' });
  return eventPath;
}

test("scored-hit arrays retain order and finite out-of-range values in a private file, then clean up", async () => {
  const times = Object.freeze([3600001, -125, 12.5, 12.5, Number.MAX_VALUE, -Number.MAX_VALUE]);
  await withWorker(eventWorker + `
    assert.deepEqual(times, ${JSON.stringify(times)});
    console.log(JSON.stringify(${JSON.stringify(ready())}));
  `, async (analyzer, dir) => {
    assert.deepEqual(await analyzer.analyze({ ...input, scoredHitTimesMs: times }), ready());
    await assertEventsRemoved(dir);
    assert.deepEqual(times, [3600001, -125, 12.5, 12.5, Number.MAX_VALUE, -Number.MAX_VALUE]);
  });
});

test("analysis cutoff coexists with private event-file transport and cleanup", async () => {
  const times = [0, 1000, 2000, 3599000];
  await withWorker(eventWorker + `
    assert.deepEqual(times, ${JSON.stringify(times)});
    assert.equal(args.filter(arg => arg === '--analysis-end-ms').length, 1);
    console.log(JSON.stringify({ ...${JSON.stringify(ready())}, cutoff: args[args.indexOf('--analysis-end-ms') + 1] }));
  `, async (analyzer, dir) => {
    for (const analysisEndMs of [1500, 0]) {
      const result = await analyzer.analyze({ ...input, analysisEndMs, scoredHitTimesMs: times });
      assert.equal(result.status, 'ready');
      assert.equal(result.cutoff, String(analysisEndMs));
      await assertEventsRemoved(dir);
    }
  });
});

test("absent events omit the flag while supplied empty events create a JSON empty array", async () => {
  await withWorker(`
    const fs = require('node:fs');
    const args = process.argv.slice(2);
    const flag = args.indexOf('--scored-hit-times-path');
    const provided = flag !== -1;
    if (provided) {
      require('node:assert/strict').deepEqual(JSON.parse(fs.readFileSync(args[flag + 1], 'utf8')), []);
      fs.writeFileSync(require('node:path').join(__dirname, 'event-path'), args[flag + 1]);
    }
    console.log(JSON.stringify({ ...${JSON.stringify(ready())}, eventMetadata: provided ? 'provided_empty' : 'unavailable' }));
  `, async (analyzer, dir) => {
    assert.equal((await analyzer.analyze(input)).eventMetadata, 'unavailable');
    await assert.rejects(access(join(dir, 'event-path')), { code: 'ENOENT' });
    assert.equal((await analyzer.analyze({ ...input, scoredHitTimesMs: [] })).eventMetadata, 'provided_empty');
    await assertEventsRemoved(dir);
  });
});

test("invalid or oversized event arrays throw before configuration checks or spawning", async () => {
  const badValues = [null, {}, '[]', 2, new Float64Array([1]), [NaN], [Infinity], [-Infinity], ['1'], [null], [undefined], [true], Array(1), Array(1000001).fill(0)];
  await withWorker("require('node:fs').writeFileSync(require('node:path').join(__dirname, 'spawned'), 'yes');", async (analyzer, dir) => {
    for (const scoredHitTimesMs of badValues) {
      for (const target of [analyzer, createWorkoutVideoAnalyzer()]) {
        await assert.rejects(() => target.analyze({ ...input, scoredHitTimesMs }), TypeError);
      }
    }
    await assert.rejects(access(join(dir, 'spawned')), { code: 'ENOENT' });
  });
});

test("maximum one-million-event array is transported without argv or stdout expansion", async () => {
  await withWorker(eventWorker + `
    assert.equal(times.length, 1000000);
    assert.equal(times[0], -1);
    assert.equal(times[times.length - 1], 999998);
    console.log(JSON.stringify(${JSON.stringify(ready())}));
  `, async (analyzer, dir) => {
    assert.deepEqual(await analyzer.analyze({ ...input, scoredHitTimesMs: Array.from({ length: 1000000 }, (_, i) => i - 1) }), ready());
    await assertEventsRemoved(dir);
  });
});

test("event files clean up after invalid DTO, malformed JSON, process failure, path leak and timeout", async () => {
  for (const [tail, options] of [
    [`console.log(JSON.stringify(${JSON.stringify(ready({ metricVersion: 'modest2d-v1' }))}));`, {}],
    ["console.log('not JSON');", {}],
    ["console.error(eventPath); process.exit(7);", {}],
    [`console.log(JSON.stringify({ ...${JSON.stringify(ready())}, privatePath: eventPath }));`, {}],
    ["setInterval(() => {}, 1000);", { timeoutMs: 1500 }],
  ]) {
    await withWorker(eventWorker + tail, async (analyzer, dir) => {
      const result = await analyzer.analyze({ ...input, scoredHitTimesMs: [123456789] });
      assert.deepEqual(result, failed());
      const eventPath = await assertEventsRemoved(dir);
      assert.equal(JSON.stringify(result).includes(eventPath), false);
    }, options);
  }
});

test("constructor timeout derives the trusted inner budget and analyze payload cannot override it", async () => {
  const source = `const args = process.argv.slice(2); console.log(JSON.stringify({ ...${JSON.stringify(ready())}, args }));`;
  for (const [options, expected] of [
    [{}, '7315'],
    [{ timeoutMs: 3600000 }, '3595'],
    [{ timeoutMs: 2000 }, '1.8'],
    [{ timeoutMs: 50000 }, '45'],
    [{ timeoutMs: 2147483647 }, '2147478.647'],
  ]) {
    await withWorker(source, async (analyzer) => {
      for (const payload of [input, { ...input, timeoutMs: 1, maxWallSeconds: 1 }]) {
        const result = await analyzer.analyze(payload);
        assert.equal(result.status, 'ready');
        assert.deepEqual(result.args, ['--media-path', input.mediaPath, '--view', 'front',
          '--model-path', '/private/model path.task', '--max-wall-seconds', expected]);
      }
    }, options);
  }
});

test("default timeout remains unchanged and explicit normal timeout permits a sleeping child", async () => {
  const source = await readFile(new URL('../src/domain/workout-video-analysis.js', import.meta.url), 'utf8');
  assert.match(source, /timeoutMs = 7320000/); // Verify the outer default without a two-hour test.
  assert.match(source, /maxBuffer: 1024 \* 1024/);
  await withWorker(`setTimeout(() => console.log(JSON.stringify(${JSON.stringify(ready())})), 100);`, async (analyzer) => {
    assert.deepEqual(await analyzer.analyze(input), ready());
  }, { timeoutMs: 2000 });
});

const context = { sameOwner: true, sameSetup: true, sameMode: true };
test("comparison requires every context flag explicitly true", async () => {
  for (const flags of [undefined, {}, { ...context, sameOwner: false }, { ...context, sameSetup: 1 }, { ...context, sameMode: undefined }]) {
    assert.equal(compareWorkoutVideoAnalyses(ready(), ready(), flags).comparable, false);
  }
});

test("comparison requires compatible usable analyses and model versions", async () => {
  for (const dto of [null, ready({ schemaVersion: 2 }), ready({ status: "unavailable" }), ready({ status: "insufficient_visibility" }), ready({ view: "side" }),
    ready({ metricVersion: "other" }), ready({ metricVersion: "modest2d-v1" }), ready({ modelVersion: "other" }), ready({ modelVersion: undefined }), ready({ view: "rear" })]) {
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
    comparable: true, view: "front", metricVersion: "modest2d-v2", modelVersion: "fixture-only-v1", deltas: {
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
