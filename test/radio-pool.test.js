import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStation } from '../src/domain/radio-pool.js';

function fixture(count) {
  const songs = {}, ready = new Map();
  for (let i = 0; i < count; i++) {
    const mapId = i.toString(16), id = `beatsaver:${mapId}`;
    songs[id] = { provider: 'beatsaver', mapId, title: id, artist: `artist ${i}`, artistKeys: [],
      tags: ['drum-and-bass'], genres: [], nps: 5 + i % 3, seconds: 999, sourceVersionHash: 'f'.repeat(40), popularity: 1 / (i + 1) };
    ready.set(id, { durationSec: 180, versionHash: songs[id].sourceVersionHash, year: 1999, cover: mapId });
  }
  return { date: '2026-12-24', station: { id: 'bass-drop', include: ['drumandbass'], fallback: ['electronic'], minNps: 5, maxNps: 7 }, snapshot: { songs, artists: {} }, ready };
}

test('one eligible song repeats all day; version, duration, band and era still apply', () => {
  const input = fixture(1);
  input.station.decade = 1990;
  input.ready.get('beatsaver:0').durationSec = 179;
  const built = buildStation(input);
  assert.equal(built.eligibleSec, 179);
  assert.equal(built.slots.length, Math.floor(86400 / 189));
  assert.ok(built.slots.every((s, i) => s.mapId === '0' && s.startSec === i * 189 && s.endSec === i * 189 + 179));
  for (const patch of [{ year: 2000 }, { durationSec: 0 }, { versionHash: 'b'.repeat(40) }]) {
    const copy = structuredClone(input);
    Object.assign(copy.ready.get('beatsaver:0'), patch);
    assert.deepEqual(buildStation(copy).slots, []);
  }
  input.snapshot.songs['beatsaver:0'].nps = 7.01;
  assert.deepEqual(buildStation(input).slots, []);
});

test('electronic rescues only a thin pool; only released matching features play', () => {
  const input = fixture(61);
  input.snapshot.songs['beatsaver:0'].tags = ['electronic'];
  input.station.potd = true;
  input.released = new Set(['beatsaver:0', 'beatsaver:1']);
  const first = buildStation(input);
  assert.equal(first.eligibleSec, 10800);
  assert.deepEqual([...new Set(first.slots.filter(s => s.source === 'potd').map(s => s.mapId))], ['1']);
  input.ready.delete('beatsaver:1');
  assert.equal(buildStation(input).slots[0].mapId, '0');
});

test('daily schedule keeps two thirds of a four-hour pool and is repeatable', () => {
  const input = fixture(160);
  const today = buildStation(input);
  assert.equal(today.poolSec, 14400);
  const next = { ...input, date: '2026-12-25', previous: today.slots };
  const tomorrow = buildStation(next);
  assert.deepEqual(tomorrow, buildStation(next));
  const prior = new Set(today.slots.map(s => s.mapId));
  const ids = new Set(tomorrow.slots.map(s => s.mapId));
  assert.equal([...ids].filter(id => prior.has(id)).length, 54);
});
