import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from '../src/api/handler.js';
import { createLeaderboard } from '../src/domain/leaderboard.js';
import { createLocalSocialStore } from '../src/local/settings-picks.js';

const full = { kind: 'song_play', song: 'beatsaver:abc', context: 'radio', stationId: 'peak-hour',
  stationDate: '2026-12-27', slot: 0, completed: true, partial: false, durationSec: 180,
  joinedAtSec: 0, score: { points: 100, accuracy: 98 }, feverSec: 90 };
async function fixture(t, getAthlete = async () => ({})) {
  const root = await mkdtemp(join(tmpdir(), 'radio-stats-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const social = createLocalSocialStore({ root });
  let clock = Date.parse('2026-12-28T04:59:59Z');
  const now = () => clock;
  const leaderboard = createLeaderboard({ social, athletes: { get: getAthlete }, now });
  const slots = [0, 1, 2].map(i => ({ i, provider: 'beatsaver', mapId: 'abc', startSec: i * 180, endSec: (i + 1) * 180 }));
  const { handle } = createApi({ now, leaderboard, activity: { add: async () => {} },
    resolveIdentity: async id => id ? { subject: id, tier: id === 'free' ? 'free' : 'paid', verified: true } : null,
    radio: { stations: [{ id: 'peak-hour' }, { id: 'flow' }], readDay: async date => ({ date, stations: { 'peak-hour': slots, flow: slots } }) } });
  const call = (id, method, path, body, tz = 'America/New_York') => handle({ method, path: '/v1/' + path,
    body, query: { tz }, headers: id ? { authorization: `Bearer ${id}` } : {} });
  const get = (id, tz, station = 'peak-hour') => call(id, 'GET', `stations/${station}/stats`, undefined, tz);
  const post = async (id, patch = {}) => assert.equal((await call(id, 'POST', 'activity', { ...full, ...patch })).status, 201);
  const opt = async (id, enabled) => assert.equal((await call(id, 'PUT', 'me/leaderboard', { enabled })).status, 200);
  return { social, get, post, opt, setTime: iso => { clock = Date.parse(iso); }, monday: () => { clock += 1000; } };
}

test('private station stats enforce access, station and time zone', async t => {
  const { get } = await fixture(t);
  for (const id of [null, 'free']) assert.equal((await get(id)).status, 403);
  assert.equal((await get('me', 'Invalid/City')).status, 400);
  assert.equal((await get('me', 'UTC', 'unknown')).status, 404);
  const result = await get('me');
  assert.equal(result.status, 200);
  assert.equal(result.headers['cache-control'], 'private, no-store');
  assert.deepEqual(result.body, { points: 0, weeklyPoints: 0, accuracy: null, grade: null, feverKept: null,
    leaderboards: { friends: { weekly: [], allTime: [] }, global: { weekly: [], allTime: [] } } });
});

test('failed load leaves slot open; partial points survive Monday retry without grade or Fever', async t => {
  const { get, post, monday } = await fixture(t);
  await post('me', { completed: false, partial: true, loadFailed: true, durationSec: 0, failReason: 'fetch' });
  await post('me', { completed: false, partial: true, joinedAtSec: 60, durationSec: 120, feverSec: 0, score: { points: 55, accuracy: 10 } });
  const { leaderboards, ...before } = (await get('me')).body;
  assert.deepEqual(before, { points: 55, weeklyPoints: 55, accuracy: null, grade: null, feverKept: null });
  monday();
  await post('me');
  await post('me', { slot: 1 });
  const result = (await get('me')).body;
  assert.deepEqual(result, { points: 155, weeklyPoints: 100, accuracy: 98, grade: 'S', feverKept: true, leaderboards });
  assert.equal((await get('me', 'UTC')).body.weeklyPoints, 155);
  assert.equal((await get('me', 'UTC', 'flow')).body.points, 0);
});

test('station rows show only current public icons and read each unblocked athlete once', async t => {
  const avatar = { style: 'A', helmet: true, shoes: true, pads: false, color: '#12ABCF', effect: 'none' };
  const athletes = {
    me: { tier: 'paid', prefs: { profileIconId: 'tide-daybreak', avatar } },
    pal: { tier: 'paid', prefs: { profileIconId: 'workout-gold rush', avatar } },
  };
  const reads = [];
  const { social, post, get, opt } = await fixture(t, async id => {
    reads.push(id);
    return athletes[id];
  });
  for (const id of ['me', 'pal']) {
    await social.putProfile(id, { enabled: true, ageBand: 'adult', handle: `Sky_${id}`, number: '1234', share: { bests: true } });
  }
  await social.put('ath#me', 'friend#pal', {});
  await social.put('ath#pal', 'friend#me', {});
  await opt('pal', true);
  await post('me');
  await post('pal');
  const self = { rank: 1, name: 'You', points: 100, isSelf: true };
  const pal = { rank: 1, name: 'Sky_pal#1234', points: 100, isSelf: false };
  async function check(friends, global, expectedReads) {
    reads.length = 0;
    const boards = (await get('me')).body.leaderboards;
    assert.deepEqual(reads.sort(), expectedReads);
    for (const period of ['weekly', 'allTime']) {
      assert.deepEqual(boards.friends[period], friends);
      assert.deepEqual(boards.global[period], global);
    }
  }
  const pro = { ...pal, profileIconId: 'workout-gold rush' };
  await check([{ ...self, profileIconId: 'tide-daybreak' }, pro], [pro], ['me', 'pal']);
  athletes.me.prefs.profileIconId = 'unknown';
  athletes.pal.tier = 'free';
  await check([self, pal], [pal], ['me', 'pal']);
  await social.put('ath#pal', 'block#me', {});
  await check([self], [], ['me']);
});

test('current reciprocal sharing and blocks filter boards; Global rejoin never exposes old plays', async t => {
  const { social, post, get, opt, monday } = await fixture(t);
  for (const id of ['me', 'pal']) await social.putProfile(id, { enabled: true, ageBand: 'adult', handle: `Sky_${id}`, number: '1234', share: { bests: true } });
  const boards = async () => (await get('me')).body.leaderboards;
  await opt('pal', true);
  await post('pal');
  await social.put('ath#me', 'friend#pal', {});
  assert.deepEqual((await boards()).friends.allTime, []);
  await social.put('ath#pal', 'friend#me', {});
  const row = { rank: 1, name: 'Sky_pal#1234', points: 100, isSelf: false };
  assert.deepEqual((await boards()).friends.weekly, [row]);
  assert.deepEqual((await boards()).global.allTime, [row]);
  for (const [a, b] of [['me', 'pal'], ['pal', 'me']]) {
    await social.put(`ath#${a}`, `block#${b}`, {});
    assert.deepEqual((await boards()).friends.weekly, []);
    assert.deepEqual((await boards()).global.allTime, []);
    await social.del(`ath#${a}`, `block#${b}`);
  }
  await social.putProfile('pal', { ...await social.getProfile('pal'), share: { bests: false } });
  assert.deepEqual((await boards()).friends.allTime, []);
  await opt('pal', false);
  assert.deepEqual((await boards()).global.allTime, []);
  await opt('pal', true);
  await post('pal');
  assert.deepEqual((await boards()).global.allTime, []);
  monday();
  await post('pal', { slot: 1, score: { points: 30 } });
  assert.deepEqual((await boards()).global.weekly, [{ ...row, points: 30 }]);
  assert.deepEqual((await boards()).global.allTime, [{ ...row, points: 30 }]);
  assert.equal((await get('pal')).body.points, 130);
  await social.putProfile('me', { enabled: true, ageBand: 'adult' });
  await post('me');
  const privateStats = (await get('me')).body;
  assert.equal(privateStats.points, 100);
  for (const board of Object.values(privateStats.leaderboards)) assert.deepEqual(board, { weekly: [], allTime: [] });
});

test('Global GET keeps ties and eligible self across both local daylight saving resets', async t => {
  const { social, post, get, opt, setTime, monday } = await fixture(t);
  const ids = Array.from({ length: 12 }, (_, i) => `user${10 + i}`);
  for (const id of ids) {
    await social.putProfile(id, { enabled: false, ageBand: 'adult', handle: `Sky_${id}`, number: '1234' });
    await opt(id, true);
  }
  const global = async () => (await get('user21')).body.leaderboards.global;
  for (const [date, before, multiplier] of [['2026-03-08', '2026-03-09T03:59:59Z', 1], ['2026-11-01', '2026-11-02T04:59:59Z', 2]]) {
    setTime(before);
    for (const id of ids) await post(id, { stationDate: date, score: { points: id === 'user21' ? 1 : 10 } });
    const { weekly } = await global();
    assert.equal(weekly.length, 11);
    assert.ok(weekly.slice(0, 10).every(row => row.rank === 1 && row.points === 10 && !row.isSelf));
    assert.deepEqual(weekly.at(-1), { rank: 12, name: 'Sky_user21#1234', points: 1, isSelf: true });
    monday();
    const after = await global();
    assert.deepEqual(after.weekly, []);
    assert.deepEqual(after.allTime, weekly.map(row => ({ ...row, points: row.points * multiplier })));
  }
});
