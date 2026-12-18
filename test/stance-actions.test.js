import test from 'node:test';
import assert from 'node:assert/strict';
import { phraseStances } from '../src/pipeline/stance-actions.js';

test('a stance must clear the full turn or Mixed warning through cut by more than two seconds', () => {
  const boxing = { initialState: { mode: 'boxing' }, transitions: [] };
  const turn = { cueTimeMs: 20000, cutTimeMs: 23000 };
  const lane = { transitions: [turn] };
  const mixed = { ...boxing, transitions: [{ ...turn, state: { mode: 'flow' } }] };
  const count = (timeMs, mode, route) => phraseStances([{ timeMs, authoredBeat: 32 }], mode, 60000, [], route).length;
  for (const [mode, route] of [[boxing, lane], [mixed, undefined]]) {
    assert.equal(count(16999, mode, route), 1);
    assert.equal(count(17000, mode, route), 0);
    assert.equal(count(20500, mode, route), 0);
    assert.equal(count(24992, mode, route), 0);
    assert.equal(count(25000, mode, route), 0);
  }
  assert.equal(count(25001, boxing, lane), 1);
  assert.equal(count(25001, mixed), 0);
});
