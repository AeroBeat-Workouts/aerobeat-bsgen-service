import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from '../src/api/handler.js';
import { createAchievements } from '../src/domain/achievements.js';
import { createLocalSocialStore } from '../src/local/settings-picks.js';
import stations from '../src/domain/radio-stations.json' with { type: 'json' };

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'radio-awards-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const social = createLocalSocialStore({ root });
  return { social, achievements: createAchievements({ social }) };
}

test('activity to account readback: partial seconds capped, retries stable, whole stations unique', async t => {
  const { social, achievements } = await fixture(t);
  let clock = Date.parse('2026-12-22T18:00Z');
  const slots = [0, 1].map(i => ({ i, provider: 'beatsaver', mapId: 'abc', startSec: 200*i, endSec: 200*i+180 }));
  const day = { stations: Object.fromEntries(stations.map(s => [s.id, slots])) };
  const api = createApi({ achievements, now: () => clock, activity: { add: async () => {} },
    settings: { all: async () => ({}) }, radio: { stations, readDay: async () => day },
    resolveIdentity: async () => ({ subject: 'a', verified: true, tier: 'paid' }) });
  const headers = { authorization: 'Bearer test' };
  const post = async (stationId, slot, partial) => {
    const body = { kind: 'song_play', context: 'radio', stationId, slot, song: 'beatsaver:abc',
      partial, completed: !partial, joinedAtSec: partial ? 41 : 0, durationSec: 180 };
    assert.equal((await api.handle({ method: 'POST', path: '/v1/activity', headers, body })).status, 201);
  };
  const view = async () => (await api.handle({ method: 'GET', path: '/v1/me/achievements', headers })).body;
  const id = stations[0].id;
  await post(id, 0, true);
  await post(id, 0, true);
  const first = await view();
  assert.equal(first.achievements.find(a => a.id === 'on-air').progress, 2);
  assert.equal(first.achievements.find(a => a.id === 'tuned-in').progress, 0);
  assert.equal((await social.query('achievements#a', 'radioplay#'))[0].durationSec, 139);
  const times = [];
  for (const station of stations) {
    clock += 1000;
    times.push(new Date(clock).toISOString());
    await post(station.id, 1, false);
  }
  await post(stations[1].id, 0, false);
  const result = await view();
  assert.equal(result.completedWorkouts, 0);
  assert.deepEqual(result.earnedThemeIds, []);
  const badges = result.achievements.filter(a => a.requirement?.radioStations);
  assert.deepEqual(badges.map(a => [a.id, a.progress, a.earnedAt]), [
    ['tuned-in', 16, times[2]], ['channel-surfer', 16, times[7]], ['full-dial', 16, times[15]],
  ]);
  await achievements.forget('a');
  assert.deepEqual(await social.query('achievements#a', ''), []);
});

test('minute tiers use cumulative seconds and the first crossing timestamp, not key order', async t => {
  const { achievements } = await fixture(t);
  const at = i => new Date(Date.UTC(2026, 11, 1) + i * 3600000).toISOString();
  for (let i = 1; i <= 51; i++) {
    await achievements.onActivity('a', { kind: 'song_play', context: 'radio', stationId: 'old-station',
      stationDate: at(i).slice(0, 10), slot: 99-i, durationSec: i === 1 ? 3599 : 3600,
      partial: true, completed: false, joinedAtSec: 1, at: at(i) });
  }
  const { achievements: list } = await achievements.view('a', 'paid');
  const badges = list.filter(a => a.requirement?.radioMinutes);
  assert.deepEqual(badges.map(a => [a.requirement.radioMinutes, a.earnedAt]), [
    [60, at(2)], [300, at(6)], [1000, at(17)], [3000, at(51)],
  ]);
  assert.ok(badges.every(a => a.progress === 3059 && !a.reward));
});
