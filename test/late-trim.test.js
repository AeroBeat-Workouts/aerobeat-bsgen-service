import test from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { trimLateObjects } from '../src/domain/late-trim.js';

// 60 BPM until beat 10, then 120: beat 12 is 11 s.
const pack = level => zipSync({ 'Info.dat': strToU8(JSON.stringify({ _beatsPerMinute: 60 })), 'song.egg': strToU8('audio'),
  'ExpertStandard.dat': strToU8(JSON.stringify({ bpmEvents: [{ b: 10, m: 120 }], ...level })) });
const read = bytes => JSON.parse(new TextDecoder().decode(unzipSync(bytes)['ExpertStandard.dat']));

test('cuts only objects that end after the audio, through tempo changes', () => {
  const out = trimLateObjects(pack({
    colorNotes: [{ b: 12, d: 8 }, { b: 12.2, d: 1 }], bombNotes: [{ b: 11 }, { b: 13 }],
    obstacles: [{ b: 11, d: 1 }, { b: 11, d: 2 }], sliders: [{ b: 10, tb: 12, d: 8 }, { b: 10, tb: 13, d: 0 }],
    burstSliders: [{ b: 11, tb: 11.5, d: 8 }] }), 11);
  const level = read(out.bytes);
  assert.deepEqual(level.colorNotes, [{ b: 12, d: 8 }]); // d is the cut direction, not a length
  assert.deepEqual(level.bombNotes, [{ b: 11 }]);
  assert.deepEqual(level.obstacles, [{ b: 11, d: 1 }]);
  assert.deepEqual(level.sliders, [{ b: 10, tb: 12, d: 8 }]);
  assert.equal(level.burstSliders.length, 1);
  assert.deepEqual(level.bpmEvents, [{ b: 10, m: 120 }]);
  assert.deepEqual(out.removed, { Expert: { colorNotes: 1, bombNotes: 1, obstacles: 1, sliders: 1 } });
  assert.equal(new TextDecoder().decode(unzipSync(out.bytes)['song.egg']), 'audio');
});

test('refuses when an object is more than 2 seconds late, or nothing is late', () => {
  assert.equal(trimLateObjects(pack({ colorNotes: [{ b: 12.2 }, { b: 16.2 }] }), 11), null);
  assert.equal(trimLateObjects(pack({ colorNotes: [{ b: 12 }] }), 11), null);
});

test('leaves a level that loses nothing byte for byte unchanged', () => {
  const easy = strToU8('{ "colorNotes": [ { "b": 1 } ] }');
  const out = trimLateObjects(zipSync({ ...unzipSync(pack({ colorNotes: [{ b: 12.2 }] })), 'EasyStandard.dat': easy }), 11);
  assert.deepEqual(unzipSync(out.bytes)['EasyStandard.dat'], easy);
});
