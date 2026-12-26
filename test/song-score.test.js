import test from 'node:test';
import assert from 'node:assert/strict';
import { songScoreMetadata } from '../src/pipeline/song-score.js';

const timing = { anchorMs: 0, tempoSegments: [{ startBeat: 0, bpm: 120 }, { startBeat: 4, bpm: 60 }],
  stopSegments: [], timeSignatureSegments: [{ startBeat: 0, numerator: 4, denominator: 4 }] };
const flow = (...starts) => ({ mode: 'flow', beats: starts.map(start => ({ start, type: 'note' })) });
const boxing = (rulesetId, ...types) => ({ mode: 'boxing', prototype: { rulesetId }, beats: types.map((type, start) => ({ type, start })) });
const entry = (difficulty, ...charts) => ({ difficulty, package: { packageId: difficulty, song: { timing }, charts } });
const base = { packages: [entry('Hard', flow(0)), entry('Easy', flow(3, 1, 1, 0))] };
function pair(xr, camera = xr, kneeMs = []) {
  const input = selectedMs => ({ forward: 4, selected: selectedMs.length, forwardMs: [0, 500, 500, 1500], selectedMs, kneeMs });
  return { Easy: { xr: input(xr), camera: input(camera) } };
}

test('uses the served levels and selected lane charts, counting only notes, punches and guards', () => {
  const notes = flow(2, 0, 0);
  for (const type of ['bomb', 'obstacle', 'arc', 'burst']) notes.beats.push({ start: 3, type });
  const selected = { packages: [entry('Easy', notes,
    boxing('boxing_collider_knee_v1', 'guard'),
    boxing('boxing_collider_v1', 'straight_left', 'hook_left', 'uppercut_left', 'guard', 'squat', 'weave_left', 'weave_right'),
    boxing('boxing_collider_vr_v1', 'straight_right', 'hook_right', 'uppercut_right', 'knee_left', 'knee_right'))] };
  assert.deepEqual(songScoreMetadata(base, selected, { mode: 'flow', lane: '90', knees: false }), pair([0, 0, 1000]));
  assert.deepEqual(songScoreMetadata(base, selected, { mode: 'boxing', lane: '90', knees: false }), pair([0, 500, 1000], [0, 500, 1000, 1500]));
});

test('Mix uses authored tempo, incoming cut boundaries and no transitions in the final ten seconds', () => {
  const cut = (cutTimeMs, mode) => ({ cutTimeMs, state: { mode } });
  const mix = { variant: 'mixed', initialState: { mode: 'boxing' }, transitions: [cut(3000, 'flow'), cut(5000, 'boxing'), cut(10000, 'flow')] };
  const selected = { packages: [entry('Easy', flow(4, 5, 6, 7, 12, 13),
    boxing('boxing_collider_v1', 'guard', 'squat', 'squat', 'squat', 'squat', 'guard', 'guard', 'guard'),
    boxing('boxing_collider_vr_v1', 'hook_left'))],
    musicalVariants: { durationMs: 20000, plans: [{ variant: 'lane-turns' }, mix] } };
  // Flow beats 5 and 6; camera guards 0 and 7; XR hook 0.
  assert.deepEqual(songScoreMetadata(base, selected, { mode: 'mixed', lane: '360', knees: false }), pair([0, 3000, 4000], [0, 3000, 4000, 5000]));
});

test('counts knee contacts once across Mix and falls back to the ordinary collider for older XR packages', () => {
  const cue = contactMs => ({ phases: { prepareStartMs: 0, contactMs } });
  const selected = { packages: [entry('Easy', flow(0), boxing('boxing_collider_v1', 'guard', 'guard'))],
    musicalVariants: { durationMs: 20000, plans: [{ variant: 'mixed', initialState: { mode: 'boxing' }, transitions: [] }],
      kneePlans: [{ hands: ['left'], cues: [cue(5314.872), cue(500)] }, { hands: ['left', 'right'], cues: [cue(250)] }] } };
  const selection = { mode: 'mixed', lane: 'off', knees: true };
  const both = [0, 250, 500];
  const left = [0, 500, 500, 5314.872];
  assert.deepEqual(songScoreMetadata(base, selected, selection), pair(both, both, [250]));
  assert.deepEqual(songScoreMetadata(base, selected, { ...selection, hands: ['left'] }), pair(left, left, [500, 5314.872]));
  assert.deepEqual(songScoreMetadata(base, selected, { ...selection, knees: false }), pair([0, 500]));
});

test('keeps zero counts and rejects a different forward revision', () => {
  const level = entry('Easy', flow());
  const selected = { packages: [level] };
  const selection = { mode: 'flow', lane: 'off', knees: false };
  assert.deepEqual(songScoreMetadata(base, selected, selection), pair([]));
  level.package.source = { sourceDifficultyHash: 'different' };
  assert.throws(() => songScoreMetadata(base, selected, selection), /matching forward chart/);
});
