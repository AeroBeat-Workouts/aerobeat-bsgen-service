import assert from 'node:assert/strict';
import { zipSync } from 'fflate';
import { suite, test } from '../scripts/run-tests.js';
import { convertGeneratedPackage, convertOriginalDifficulty } from '../src/pipeline/convert.js';

suite('Generated Flow hand assignments');
const source = { provider: 'beatsaver', mapId: '164b0', sourceVersionHash: 'a'.repeat(40) };
const note = (b, cell, c, d) => ({ b, x: cell % 4, y: 2 - Math.floor(cell / 4), c, d });
function fixture(colorNotes, links = {}) {
  const encode = data => Buffer.from(JSON.stringify(data));
  return zipSync({
    'song.ogg': Buffer.from('OggS synthetic fixture'),
    'Info.dat': encode({ _version: '2.1.0', _songName: 'Flow', _songFilename: 'song.ogg', _beatsPerMinute: 122.98513413614211,
      _difficultyBeatmapSets: [{ _beatmapCharacteristicName: 'Standard', _difficultyBeatmaps: [
        { _difficulty: 'Expert', _beatmapFilename: 'Expert.dat', _noteJumpMovementSpeed: 14, _noteJumpStartBeatOffset: 0.5 },
      ] }] }),
    'Expert.dat': encode({ version: '3.2.0', colorNotes, obstacles: [], bombNotes: [], ...links }),
  });
}
const unwrap = bundle => bundle.packages[0].package;
const notes = pkg => pkg.charts.find(chart => chart.mode === 'flow').beats.filter(b => b.type === 'note');
const cells = (pkg, start) => notes(pkg).filter(b => b.start === start).map(b => b.hand[0] + b.placement).sort();

test('164b0 Expert preserves the two opposite-hand chords and valid continuations', async () => {
  // Signed chart geometry only, not a replay of the full song.
  const pkg = unwrap(await convertGeneratedPackage(fixture([
    note(237.61672, 3, 1, 1), note(237.61672, 7, 1, 1), note(237.61672, 11, 1, 1),
    note(252.11672, 4, 0, 2), note(252.11672, 8, 1, 2),
    note(252.86672, 11, 0, 3), note(252.86672, 7, 1, 3),
    note(255, 6, 0, 3), note(255, 7, 0, 3), note(255.0001, 11, 0, 3),
  ]), source));
  assert.deepEqual(cells(pkg, 237.61672), ['r11','r3','r7']);
  assert.deepEqual(cells(pkg, 252.11672), ['l4','r8']);
  assert.deepEqual(cells(pkg, 252.86672), ['l11','r7']);
  assert.deepEqual(cells(pkg, 255), ['l6','l7']);
  assert.deepEqual(cells(pkg, 255.0001), ['l11']);
});

test('only generated Flow drops conflicting additions after crossing swaps and traces each drop', async () => {
  const bytes = fixture([note(4, 0, 0, 3), note(4, 4, 1, 3), note(4, 3, 0, 3),
    note(8, 6, 0, 0), note(8, 7, 0, 1), note(8, 2, 0, 8), note(8, 5, 0, 4)]);
  const pkg = unwrap(await convertGeneratedPackage(bytes, source));
  assert.deepEqual(cells(pkg, 4), ['l0','r3']);
  assert.deepEqual(cells(pkg, 8), ['l2','l5','l6']);
  const results = pkg.conversionTrace.flow[0].events.map(e => e.result);
  assert.equal(results.filter(r => r.action === 'drop' && r.reason === 'same-hand axis conflict' && !r.beat).length, 2);
  assert.deepEqual(results.filter(r => r.action === 'emit').map(r => JSON.stringify(r.beat)).sort(), notes(pkg).map(b => JSON.stringify(b)).sort());
  const original = unwrap(await convertOriginalDifficulty(bytes, source, 'Expert'));
  assert.equal(notes(original).length, 7);
});

test('arc and burst endpoints take priority even when an unlinked note came first', async () => {
  const pair = b => [note(b, 0, 0, 3), note(b, 4, 0, 3)];
  const link = b => ({ ...note(b, 4, 0, 3), tb: b + 1, tx: 0, ty: 1, tc: 3, sc: 3 });
  const pkg = unwrap(await convertGeneratedPackage(fixture([4,5,8,9].flatMap(pair), {
    sliders: [link(4)], burstSliders: [link(8)],
  }), source));
  for (const b of [4,5,8,9]) assert.deepEqual(cells(pkg, b), ['l4']);
});

test('conflicting linked lines leave no safe line for an unlinked addition', async () => {
  const arc = { ...note(4, 0, 0, 3), tb: 5, tx: 0, ty: 2, tc: 3 };
  const burst = { ...note(4, 4, 0, 3), tb: 5, tx: 0, ty: 1, sc: 3 };
  for (const order of [[0,4,1], [4,0,1]]) {
    const pkg = unwrap(await convertGeneratedPackage(fixture(order.map(cell => note(4, cell, 0, 3)), {
      sliders: [arc], burstSliders: [burst],
    }), source));
    assert.deepEqual(cells(pkg, 4), ['l0','l4']);
    assert.deepEqual(pkg.charts.find(c => c.mode === 'flow').beats.map(b => b.type).sort(), ['arc','burst','note','note']);
  }
});
