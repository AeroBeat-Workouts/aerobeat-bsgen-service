import assert from 'node:assert/strict';
import test from 'node:test';
import { alignment } from './note-audio.mjs';

// 180 s of clicks whose tempo changes from 120 to 140 BPM at 60 s, over a quiet noise floor.
const beats = [];
for (let t = 1; t < 178; t += t < 60 ? .5 : 60 / 140) beats.push(t);
const levels = Array.from({ length: 18000 }, (_, i) => .01 + .002 * Math.abs(Math.sin(i * 12.9898)));
for (const t of beats) for (let n = 0; n < 5; n++) levels[Math.round(t * 100) + n] = .5 - n * .08;

test('notes on the beat need no shift anywhere, with or without a lead-in', () => {
  for (const lead of [0, 1.35]) for (const p of alignment(levels, beats.map(t => t + lead), lead)) {
    assert(Math.abs(p.bestShiftMs) <= 20); assert(p.unshifted > 3);
  }
});
test('one flat tempo loses the beat after the tempo change', () => {
  const flat = beats.map((_, i) => 1 + i * .5).filter(t => t < 178);
  const parts = alignment(levels, flat, 0);
  assert(parts[0].unshifted > 3); assert(parts.slice(2).every(p => p.unshifted < parts[0].unshifted / 3));
});
