// Opt-in local proof. Supply only an explicitly authorized private fixture.
// Media and numerical output must stay in this checkout's ignored .tmp directory.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { createWorkoutVideoAnalyzer, compareWorkoutVideoAnalyses } from '../src/domain/workout-video-analysis.js';

const [mediaArg, python, modelPath, outputArg] = process.argv.slice(2);
if (!mediaArg || !python || !modelPath || !outputArg) {
  throw new Error('Usage: node scripts/check-private-video-analysis.mjs MEDIA PYTHON MODEL .tmp/OUTPUT');
}
const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(outputArg);
const inside = relative(resolve(root, '.tmp'), output);
assert(inside && inside !== '..' && !inside.startsWith(`..${sep}`) && !inside.startsWith(sep), 'Output must be under this checkout .tmp');
const mediaPath = resolve(mediaArg);
const run = promisify(execFile);
await mkdir(output, { recursive: true });
const started = performance.now();
const direct = await run(python, [resolve(root, 'scripts/analyze-workout-video.py'), '--media-path', mediaPath,
  '--view', 'front', '--model-path', modelPath], { timeout: 120000, maxBuffer: 1024 * 1024 });
const current = JSON.parse(direct.stdout);
const firstElapsedSec = (performance.now() - started) / 1000;
const secondStarted = performance.now();
const previous = await createWorkoutVideoAnalyzer({ python, modelPath }).analyze({ mediaPath, view: 'front' });
const secondElapsedSec = (performance.now() - secondStarted) / 1000;
// Same bytes, same configured runtime/model, same synthetic local owner, same mode.
// This is repeatability evidence, not previous-workout history or improvement.
const comparison = compareWorkoutVideoAnalyses(current, previous, { sameOwner: true, sameSetup: true, sameMode: true });
await writeFile(resolve(output, 'direct.json'), JSON.stringify(current, null, 2));
await writeFile(resolve(output, 'node.json'), JSON.stringify(previous, null, 2));
await writeFile(resolve(output, 'comparison.json'), JSON.stringify(comparison, null, 2));
await writeFile(resolve(output, 'direct-stderr.log'), direct.stderr);
for (const dto of [current, previous]) {
  assert.equal(dto.schemaVersion, 1);
  assert.equal(dto.metricVersion, 'modest2d-v1');
  assert(['partial', 'ready'].includes(dto.status), 'Actual model must produce usable metrics');
  assert(dto.observations.length > 0, 'Actual model must produce observations');
  assert(Object.values(dto.metrics).some(metric => Number.isFinite(metric.value)));
  assert.equal(dto.sampling.truncated, false);
}
assert.equal(comparison.comparable, true);
assert(Object.keys(comparison.deltas).length > 0);
console.log(JSON.stringify({ passed: true, firstElapsedSec, secondElapsedSec,
  status: current.status, observationCount: current.observations.length,
  sampling: current.sampling, comparison }, null, 2));
