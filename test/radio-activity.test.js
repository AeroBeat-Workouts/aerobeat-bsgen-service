import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api/handler.js';

const start = Date.parse('2026-12-22T05:00:00Z');
const play = { kind: 'song_play', song: 'beatsaver:ABC', stationId: 'peak-hour', slot: 0, context: 'radio', joinedAtSec: 40, durationSec: 160, partial: true, completed: false };
function fixture(elapsed = 200) {
  const events = [], picks = [], zones = [];
  const api = createApi({ now: () => start + elapsed * 1000,
    resolveIdentity: async tier => ({ subject: 'athlete', tier, verified: true }),
    radio: { stations: [{ id: 'peak-hour' }], readDay: async date => ({ date, stations: {
      'peak-hour': [{ i: 0, provider: 'beatsaver', mapId: date === '2026-12-22' ? 'abc' : 'def', startSec: 0, endSec: 180 }],
    } }) },
    settings: { all: async () => ({}) },
    picks: { has: async () => false, add: async (...args) => picks.push(args) },
    pipeline: { submit: async () => ({ state: 'done', record: {} }) },
    activity: { add: async event => events.push(event) },
    achievements: { onActivity: async (_, e, zone) => zones.push(zone) },
  });
  const post = (body, token = 'paid', path = '/v1/activity') => api.handle({ method: 'POST', path, body,
    headers: { authorization: `Bearer ${token}` }, query: { tz: 'America/New_York' } });
  return { post, events, picks, zones };
}

test('radio records live seconds bounded by the slot and hands local zone to daily credit', async () => {
  const { post, events, zones } = fixture();
  assert.equal((await post(play)).status, 201);
  assert.equal(events[0].durationSec, 140);
  assert.equal(events[0].stationDate, '2026-12-22');
  assert.equal(events[0].completionId, 'radio:peak-hour:2026-12-22:0');
  assert.equal(events[0].joinedAtSec, 40);
  assert.deepEqual(zones, ['America/New_York']);
  const rollover = fixture(86405);
  assert.equal((await rollover.post({ ...play, stationDate: '2026-12-22', joinedAtSec: 0, completed: true, partial: false, durationSec: 180 })).status, 201);
  assert.equal(rollover.events[0].completionId, events[0].completionId);
});

test('failed radio loads retain the reason but never run credit or store performance', async () => {
  const { post, events, zones } = fixture();
  const failure = { ...play, stationDate: '2026-12-22', durationSec: 0, joinedAtSec: 0, loadFailed: true, failReason: 'fetch' };
  for (const failReason of ['refused', 'fetch', 'decode', 'version']) {
    const res = await post({ ...failure, failReason, score: { points: 99 }, hits: 100 });
    assert.equal(res.status, 201);
    const e = events.at(-1);
    assert.deepEqual(res.body, { id: e.id });
    assert.equal(e.loadFailed, true);
    assert.equal(e.failReason, failReason);
    assert.equal(e.durationSec, 0);
    assert.equal(e.score, undefined);
    assert.equal(e.hits, undefined);
  }
  assert.deepEqual(zones, []);
  for (const patch of [{ completed: true, partial: false }, { durationSec: 5 }, { loadFailed: false },
    { joinedAtSec: 1 }, { failReason: 'other' }, { stationDate: undefined }, { slot: 7 }]) {
    assert.equal((await post({ ...failure, ...patch })).status, 400);
  }
  assert.equal((await post(failure, 'free')).status, 403);
  assert.equal(events.length, 4);
});

test('radio rejects partial completion, invalid schedule, future, non-Pro or non-song before storage', async () => {
  const { post, events } = fixture();
  assert.equal((await post(play, 'free')).status, 403);
  for (const patch of [{ completed: true }, { partial: false, completed: true }, { slot: 1 }, { slot: '0' }, { joinedAtSec: -1 }, { stationDate: '2026-12-23' }, { stationId: 'fake' }, { song: 'beatsaver:fff' }, { kind: 'playlist_play', playlist: 'abc' }]) {
    assert.equal((await post({ ...play, ...patch })).status, 400, JSON.stringify(patch));
  }
  assert.equal(events.length, 0);
});

test('radio picks are uncharged for Pro and include tomorrow only in the last hour', async () => {
  for (const elapsed of [82799, 82800]) {
    const { post, picks } = fixture(elapsed);
    const pick = (mapId, token) => post({ mapId, via: 'radio' }, token, '/v1/picks');
    assert.equal((await pick('abc', 'free')).status, 403);
    assert.equal((await pick('abc', 'paid')).body.counted, false);
    assert.equal((await pick('def', 'paid')).status, elapsed === 82800 ? 200 : 400);
    assert.equal((await pick('fff', 'paid')).status, 400);
    assert.equal(picks.length, elapsed === 82800 ? 2 : 1);
    assert.ok(picks.every(p => p[2] === 'radio'));
  }
});
