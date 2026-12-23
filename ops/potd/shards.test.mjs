import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cells } from './coverage.mjs';
import { shards } from './shards.mjs';

const table = JSON.parse(readFileSync(new URL('./coverage.json', import.meta.url)));
table.build = 'test';

test('whole four-song journeys round robin across days with disjoint exhaustive coverage', () => {
  const slots = shards(table, 7);
  const expected = table.playlists.flatMap(p => [...cells(p, table)]);
  const remaining = new Set(expected.map(cell => JSON.stringify(cell)));
  assert.equal(remaining.size, table.playlists.length * 360);
  assert.equal(slots.length, 7);
  assert.equal(slots.flat().length, table.playlists.length * 90);
  for (let i = 0; i < expected.length / 4; i++) {
    const journey = slots[i % 7][Math.floor(i / 7)];
    assert.deepEqual(journey, expected.slice(i * 4, i * 4 + 4));
    assert.deepEqual(journey.map(c => c.slot), [1, 2, 3, 4]);
    assert.deepEqual(journey.map(c => c.mapId), table.playlists[Math.floor(i / 90)].mapIds);
    for (const { slot, mapId, ...settings } of journey) {
      assert.deepEqual({ ...settings, slot: 1, mapId: journey[0].mapId }, journey[0]);
    }
    for (const cell of journey) assert.ok(remaining.delete(JSON.stringify(cell)));
  }
  assert.equal(remaining.size, 0);
});

test('single-login shard zero of thirty keeps the same songs across all three Easy modes', () => {
  const day = { ...table, playlists: table.playlists.slice(0, 1) };
  const sequence = shards(day, 30)[0];
  assert.deepEqual(sequence.map(([cell]) => cell.mode), ['Flow', 'Boxing', 'Mixed']);
  for (const journey of sequence) {
    assert.deepEqual(journey.map(cell => cell.mapId), day.playlists[0].mapIds);
    assert.ok(journey.every(cell => cell.difficulty === 'Easy' && cell.lane === 'off' && cell.knees === false));
  }
});

test('one day has 90 journeys; unused slots stay empty and invalid counts fail', () => {
  const day = { ...table, playlists: table.playlists.slice(0, 1) };
  assert.equal(shards(day, 1)[0].length, 90);
  assert.deepEqual(shards(day, 91)[90], []);
  for (const n of [0, -1, 1.5, NaN, '2']) assert.throws(() => shards(day, n), RangeError);
});
