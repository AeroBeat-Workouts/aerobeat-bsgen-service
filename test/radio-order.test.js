import test from 'node:test';
import assert from 'node:assert/strict';
import { orderRadioSlots } from '../src/domain/radio-order.js';

const day = { stationId: 'energy', date: '2026-12-24' };
const songs = (count, durationSec = 180.25) => Array.from({ length: count }, (_, i) => ({
  provider: 'beatsaver', mapId: i.toString(16), versionHash: `hash${i}`, title: `Song ${i}`,
  artist: `Artist ${i}`, cover: `cover${i}`, durationSec, nps: i % 2 ? 6 : 4,
}));

function checkDay(slots, pool) {
  const cooldown = pool.reduce((sum, song) => sum + song.durationSec, 0) / 4;
  const last = new Map();
  let next = 0;
  for (const [i, slot] of slots.entries()) {
    assert.equal(slot.i, i);
    assert.equal(slot.startSec, next);
    assert.ok(!slots.slice(Math.max(0, i - 5), i).some(s => s.artist.trim().toLowerCase() === slot.artist.trim().toLowerCase()));
    assert.ok(slot.startSec - (last.get(slot.mapId) ?? -Infinity) >= cooldown);
    last.set(slot.mapId, slot.startSec);
    next = slot.endSec + 10;
  }
  assert.ok(next <= 86_400);
  assert.ok(86_400 - next < Math.max(...pool.map(s => s.durationSec)) + 10);
}

test('full day uses package durations, pinned versions and alternating intensity; shuffle is stable per station/day', () => {
  const pool = songs(80);
  const slots = orderRadioSlots({ ...day, pool });
  checkDay(slots, pool);
  assert.deepEqual(orderRadioSlots({ ...day, pool: [...pool].reverse() }), slots);
  assert.notDeepEqual(orderRadioSlots({ ...day, pool, date: '2026-12-25' }).slice(0, 8), slots.slice(0, 8));
  assert.notDeepEqual(orderRadioSlots({ ...day, pool, stationId: 'other' }).slice(0, 8), slots.slice(0, 8));
  const byId = new Map(pool.map(song => [song.mapId, song]));
  assert.equal(new Set(slots.slice(0, 80).map(s => s.mapId)).size, 80);
  for (const [i, slot] of slots.entries()) {
    const { durationSec, nps, ...metadata } = byId.get(slot.mapId);
    assert.deepEqual(slot, { i, startSec: slot.startSec, endSec: slot.startSec + durationSec, ...metadata, source: 'pool' });
    if (i) assert.notEqual(nps, byId.get(slots[i - 1].mapId).nps);
  }
});

test('released picks rotate hourly and share cooldown with their pool entries', () => {
  const pool = songs(72, 190);
  const potd = [{ ...pool[0] }, songs(73, 190)[72]];
  const slots = orderRadioSlots({ ...day, pool, potd });
  checkDay(slots, pool);
  const features = slots.filter(s => s.source === 'potd');
  assert.deepEqual(features.map(s => Math.floor(s.startSec / 3600)), Array.from({ length: 24 }, (_, i) => i));
  assert.deepEqual(new Set(features.map(s => s.mapId)), new Set(potd.map(s => s.mapId)));
  assert.ok(slots.every(s => s.mapId !== potd[1].mapId || s.source === 'potd'));
});

test('recovers when a short pick would strand the six-artist rotation', () => {
  const pool = songs(25, 500);
  for (const song of pool.slice(5)) song.artist = 'Group';
  pool[24].durationSec = 1000;
  // A 3,060s lap cannot clear the 3,250s cooldown for the five solo artists.
  const slots = orderRadioSlots({ ...day, pool });
  checkDay(slots, pool);
  assert.ok(slots.some(s => s.mapId === pool[24].mapId));
});

test('thin pools relax artist spacing rather than falling silent', () => {
  const pool = songs(30, 400);
  pool.slice(5).forEach(song => { song.artist = '  ARTIST 0 '; });
  for (const artist of ['Artist 0', 'Sixth']) {
    pool[5].artist = artist;
    const slots = orderRadioSlots({ ...day, pool });
    assert.equal(slots.length, Math.floor(86400 / 410));
    assert.deepEqual(slots, orderRadioSlots({ ...day, pool }));
    assert.equal(new Set(slots.map(s => s.mapId)).size, pool.length);
    slots.forEach((s, i) => assert.ok(!slots.slice(Math.max(0, i - 7), i).some(t => t.mapId === s.mapId)));
  }
  assert.deepEqual(orderRadioSlots({ ...day, pool: [] }), []);
});
