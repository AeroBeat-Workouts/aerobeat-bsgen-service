import assert from 'node:assert/strict';
import { suite, test } from '../scripts/run-tests.js';
import { phraseStances } from '../src/pipeline/stance-actions.js';

const boxing = { initialState: { mode: 'boxing' }, transitions: [] };
const phrase = (timeMs, energy = 0) => ({ timeMs, authoredBeat: timeMs / 500, energy });
const cut = (cutTimeMs, mode) => ({ cutTimeMs, cueTimeMs: cutTimeMs - 1500, state: { mode } });
const timing = { anchorMs: 0, tempoSegments: [{ startBeat: 0, bpm: 120 }], stopSegments: [],
  timeSignatureSegments: [{ startBeat: 0, numerator: 4, denominator: 4 }] };
function bundle(bins = []) {
  return { packages: [{ package: { song: { timing } } }], audioManifest: { musicalAnalysis: {
    timing: { audioLeadInSeconds: 1 }, energy: { bins },
  } } };
}

suite('Boxing stance windows');
test('opening includes 30 seconds but the full warning must finish strictly before the tail', () => {
  const sections = [phrase(10000, 1), phrase(29875, 1), phrase(30000)];
  assert.deepEqual(phraseStances(sections, boxing, 61000, [], bundle()), []);
  assert.deepEqual(phraseStances(sections, boxing, 61001, [], bundle()), [
    { id: 'stance:60', actionType: 'stance_switch', authoredBeat: 60, targetStance: 'right-front', startTimeMs: 30000, endTimeMs: 31000 },
  ]);
});

test('stronger phrases win conflicts, preserving chronological alternation and 20 second spacing', () => {
  const sections = [phrase(31000), phrase(40000, 0.8), phrase(60000, 1), phrase(61000)];
  const actions = phraseStances(sections, boxing, 100000, [], bundle());
  assert.deepEqual(actions.map(a => [a.startTimeMs, a.targetStance]), [[40000, 'right-front'], [60000, 'left-front']]);
});

test('prefer real sections, then unblocked aligned RMS energy, then an authored grid point', () => {
  const source = bundle([
    { start: { sourceSeconds: 34 }, end: { sourceSeconds: 34.125 }, rmsRelative: 0.8 },
    { start: { chartSeconds: 42 }, end: { chartSeconds: 42.125 }, rmsRelative: 1 },
  ]);
  const choose = (sections, blocked) => phraseStances(sections, boxing, 90000, blocked, source).map(a => a.startTimeMs);
  assert.deepEqual(choose([phrase(33000)], []), [33000]);
  assert.deepEqual(choose([], []), [42000]);
  assert.deepEqual(choose([phrase(42000)], [{ startMs: 43000, endMs: 44000 }]), [35000]);
  const onlyGap = [{ startMs: 0, endMs: 50124 }, { startMs: 51126, endMs: 90000 }];
  assert.deepEqual(choose([], onlyGap), [50125]);
  assert.deepEqual(choose([], [{ startMs: 0, endMs: 90000 }]), []);
});

test('Mixed keeps real cuts and allows one fallback in each feasible Boxing span, never Flow', () => {
  const mixed = { initialState: { mode: 'flow' }, transitions: [cut(30000, 'boxing'), cut(60000, 'flow'), cut(90000, 'boxing')] };
  const original = structuredClone(mixed);
  const actions = phraseStances([phrase(35000), phrase(57500), phrase(70000)], mixed, 150000, [], bundle());
  assert.equal(actions.length, 2);
  assert.ok(actions[0].startTimeMs >= 38000 && actions[0].endTimeMs < 58500);
  assert.ok(actions[1].startTimeMs >= 98000 && actions[1].endTimeMs < 120000);
  assert.deepEqual(mixed, original);
  assert.deepEqual(phraseStances([], { initialState: { mode: 'flow' }, transitions: [] }, 150000, [], bundle()), []);
});

test('only the first switch in a tight new Boxing span can relax spacing', () => {
  const plan = { initialState: boxing.initialState, transitions: [cut(45000, 'flow'), cut(48000, 'boxing')] };
  const actions = phraseStances([phrase(42000), phrase(56000, 1), phrase(57000)], plan, 90000, [], bundle());
  assert.deepEqual(actions.map(a => a.startTimeMs), [42000, 56000]);
});
