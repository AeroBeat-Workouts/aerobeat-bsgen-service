import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Importing the project runner starts every service test. Keep node --test focused.
const { suite, test } = process.env.NODE_TEST_CONTEXT ? await import('node:test') : await import('../scripts/run-tests.js');
import { createApi } from '../src/api/handler.js';
import { createLeaderboard, globalEpochOf } from '../src/domain/leaderboard.js';
import { createFriends } from '../src/domain/friends.js';
import { createLocalSocialStore } from '../src/local/settings-picks.js';

if (!process.env.NODE_TEST_CONTEXT) suite('Global playlist leaderboard');
const query = { mode: 'flow', difficulty: 'auto', provider: 'aerobeat,beatsaver' };
const run = (completionId, points) => ({ kind: 'playlist_play', playlist: 'daily', completionId,
  durationSec: 200, completed: true, partial: false, score: { points }, leaderboard: { ...query,
    songs: [{ id: 'abc', difficulty: 2, points }, { id: 'def', difficulty: 3, points: 0 }] } });

async function fixture(check, uploadAccess) {
  const root = await mkdtemp(join(tmpdir(), 'global-'));
  try {
    const social = createLocalSocialStore({ root });
    const accounts = new Map(), events = [];
    const playlists = { today: async () => '2026-12-17', get: async id => ({ status: 'scheduled',
      date: id === 'daily' ? '2026-12-17' : '2026-12-18', songs: [{ mapId: 'abc', seconds: 100 }, { id: 'def', seconds: 100 }] }) };
    const leaderboard = createLeaderboard({ social, athletes: { get: async id => accounts.get(id) }, playlists, uploadAccess });
    const { handle } = createApi({ leaderboard, resolveIdentity: async id => id ? { subject: id, tier: 'paid' } : null,
      activity: { add: async e => events.push(e), recent: async (id, since) => events.filter(e => e.athleteId === id && e.at >= since) } });
    const call = (method, path, id, body, q) => handle({ method, path: '/v1/' + path, body, query: q,
      headers: id ? { authorization: 'Bearer ' + id } : {} });
    const opt = (id, enabled) => call('PUT', 'me/leaderboard', id, { enabled });
    const post = async (id, body) => assert.equal((await call('POST', 'activity', id, body)).status, 201);
    const top = async (q = query) => (await call('GET', 'leaderboards/daily', null, null, q)).body.rows;
    const add = async (id, ageBand = 'adult') => {
      accounts.set(id, {});
      await social.putProfile(id, { enabled: false, ageBand, handle: `Sky_${id}`, number: '1234' });
    };
    const getSong = (audience, id, song = '570') => call('GET', `leaderboards/songs/${song}`, id, null, { audience });
    const rows = async (...args) => {
      const result = await getSong(...args);
      assert.equal(result.status, 200);
      assert.equal(result.headers['cache-control'], 'private, no-store');
      return result.body.rows;
    };
    await check({ social, accounts, events, call, opt, post, top, add, getSong, rows });
  } finally { await rm(root, { recursive: true, force: true }); }
}

test('Personal reports only the earliest winning finish details, never on last or a legacy best', () => fixture(async ({ call, post, events }) => {
  const get = async () => (await call('GET', 'leaderboards/playlists/daily', 'a', null, { audience: 'personal' })).body;
  const details = { grade: 'A+', accuracy: 96.25, feverKept: false };
  await post('a', { ...run('winner', 500), score: { points: 500, ...details } });
  events[0].at = '2026-10-01T00:00:00.000Z';
  await post('a', { ...run('tie', 500), score: { points: 500, grade: 'S', accuracy: 100, feverKept: true } });
  events[1].at = '2026-10-02T00:00:00.000Z';
  events.reverse();
  assert.deepEqual(await get(), { mine: { points: 500, achievedAt: events[1].at, ...details },
    last: { points: 500, achievedAt: events[0].at }, completionCount: 2 });
  events.push({ ...run('legacy', 501), athleteId: 'a', at: '2026-09-01T00:00:00.000Z', accuracy: 97, score: { points: 501, accuracy: 98 } });
  assert.deepEqual((await get()).mine, { points: 501, achievedAt: events[2].at });
}));

test('finish details are optional, typed and limited to full runs', () => fixture(async ({ call, post, events }) => {
  const get = async () => (await call('GET', 'leaderboards/playlists/daily', 'a', null, { audience: 'personal' })).body;
  await post('a', { ...run('invalid', 1), accuracy: 88, score: { points: 1, grade: 'SS', accuracy: 101, feverKept: 'false' } });
  assert.deepEqual(events[0].score, { points: 1 });
  assert.deepEqual((await get()).mine, { points: 1, achievedAt: events[0].at });
  await post('a', { ...run('zero', 2), score: { points: 2, accuracy: 0 } });
  assert.deepEqual((await get()).mine, { points: 2, achievedAt: events[1].at, accuracy: 0 });
  for (const change of [{ completed: false }, { partial: true }, { kind: 'song_play', song: 'beatsaver:abc', partial: true }]) {
    await post('a', { ...run('ignored', 3), ...change, score: { points: 3, grade: 'S', feverKept: true } });
    assert.deepEqual(events.at(-1).score, { points: 3 });
  }
  assert.equal((await get()).completionCount, 2);
}));

test('playlist Personal is caller-only with Friends off and excludes other or unfinished plays', () => fixture(async ({ call, add, post, events }) => {
  const get = (id, audience = 'personal') => call('GET', 'leaderboards/playlists/daily', id, null, { audience, athleteId: 'b' });
  await add('a'); await add('b');
  assert.equal((await get(null)).status, 401);
  assert.equal((await get('admin-token')).status, 401);
  assert.equal((await get('a', 'friends')).status, 400);
  assert.equal((await get('a', 'global')).status, 400);
  await post('b', run('other', 900));
  assert.deepEqual((await get('a')).body, { mine: null, last: null, completionCount: 0 });
  await post('a', run('best', 500));
  await post('a', run('last', 200));
  events[1].at = '2026-10-01T00:00:00.000Z';
  events[2].at = '2026-10-02T00:00:00.000Z';
  for (const change of [{ partial: true }, { completed: false }, { playlist: 'daily-2' }, { kind: 'song_play', song: 'beatsaver:abc' }]) {
    await post('a', { ...run('excluded', 999), ...change });
  }
  const response = await get('a');
  assert.equal(response.status, 200);
  assert.equal(response.headers['cache-control'], 'private, no-store');
  assert.deepEqual(response.body, { completionCount: 2, mine: { points: 500, achievedAt: events[1].at }, last: { points: 200, achievedAt: events[2].at } });
  assert.equal((await get('b')).body.last.points, 900);
}));

test('Personal excludes partial playlist runs and counts exact full runs once even without points', () => fixture(async ({ post, call }) => {
  const count = async () => (await call('GET', 'leaderboards/playlists/daily', 'a', null, { audience: 'personal' })).body.completionCount;
  const play = { kind: 'playlist_play', playlist: 'daily', completed: true, partial: false, completionId: 'run' };
  await post('a', { ...play, partial: true });
  await post('a', { ...play, partial: undefined });
  await post('a', { ...play, playlist: 'daily-2' });
  assert.equal(await count(), 0);
  await post('a', play); await post('a', play);
  assert.equal(await count(), 1);
}));

test('Personal counts a completed song inside a playlist across modes, not other providers or athletes', () => fixture(async ({ post, call, add }) => {
  await add('a'); await add('b');
  const get = async (provider, audience = 'personal') => (await call('GET', 'leaderboards/songs/abc', 'a', null, { audience, provider, athleteId: 'b' })).body;
  const song = { kind: 'song_play', song: 'beatsaver:ABC', playlist: 'daily', completed: true, mode: 'flow', completionId: 'first' };
  await post('a', song); await post('a', song);
  assert.deepEqual(await get('beatsaver'), { rows: [], completionCount: 1 });
  await post('a', { ...song, mode: 'boxing', difficulty: 'hard', completionId: 'second' });
  await post('a', { ...song, partial: true, completionId: 'partial' });
  await post('a', { ...song, completed: false, completionId: 'quit' });
  await post('a', { ...song, song: 'aerobeat:abc', completionId: 'other' });
  await post('b', { ...song, completionId: 'foreign' });
  assert.equal((await get('beatsaver')).completionCount, 2);
  assert.equal((await get('aerobeat')).completionCount, 1);
  assert.ok(!('completionCount' in await get(undefined)));
  assert.ok(!('completionCount' in await get('beatsaver', 'global')));
}));

test('BeatSaver Search and readiness share historical scores without reviving withdrawn Global scores', () => fixture(async ({ add, social, opt, post, rows, events }) => {
  await add('a');
  await social.putProfile('a', { ...await social.getProfile('a'), enabled: true });
  await opt('a', true);
  const epoch = globalEpochOf(await social.getProfile('a'));
  const at = '2025-01-01T00:00:00.000Z';
  await social.recordSong('song#FACE1', 'a', 'old', 730, at, epoch);
  assert.deepEqual((await rows('personal', 'a', 'face1')).map(r => r.points), [730, 730]);
  const finish = (completionId, points) => post('a', { kind: 'song_play', song: 'beatsaver:FACE1', playlist: 'beatsaver:FACE1',
    completionId, completed: true, partial: false, context: 'workout', score: { points }, leaderboard: { id: 'FaCe1' } });
  await finish('new', 410);
  assert.equal(events[0].song, 'beatsaver:face1');
  assert.equal(events[0].playlist, events[0].song);
  assert.equal((await social.get('song#face1', 'latest#a')).points, 410);
  for (const id of ['face1', 'FACE1']) {
    assert.deepEqual((await rows('personal', 'a', id)).map(r => r.points), [730, 410]);
    assert.deepEqual((await rows('friends', 'a', id)).map(r => r.points), [730]);
    assert.deepEqual((await rows('global', null, id)).map(r => r.points), [730]);
  }
  await opt('a', false); await opt('a', true);
  await finish('again', 300);
  assert.deepEqual((await rows('global', null, 'face1')).map(r => r.points), [300]);
  await finish('tie', 730);
  assert.equal((await rows('personal', 'a', 'face1'))[0].achievedAt, at);
}));

test('consent is private, independent of Friends, and does not revive withdrawn scores', () => fixture(async ({ call, add, opt, post, top, social, accounts }) => {
  assert.equal((await opt(null, true)).status, 401);
  await add('a');
  // cylm5: verified adults are on by default; an explicit opt-out then opt-in starts a fresh epoch.
  assert.deepEqual((await call('GET', 'me/leaderboard', 'a')).body, { enabled: true, eligible: true });
  await post('a', run('default', 100));
  assert.deepEqual(await top(), [{ rank: 1, handle: 'Sky_a#1234', points: 100 }]);
  await opt('a', false);
  assert.deepEqual((await call('GET', 'me/leaderboard', 'a')).body, { enabled: false, eligible: true });
  await post('a', run('off', 100));
  assert.deepEqual(await top(), []);
  assert.equal((await opt('a', true)).status, 200);
  assert.deepEqual(await top(), []);
  for (const points of [50, 60, 40]) await post('a', run(`run${points}`, points));
  await post('a', run('run40', 90));
  assert.deepEqual(await top(), [{ rank: 1, handle: 'Sky_a#1234', points: 60 }]);
  await social.putProfile('a', { ...await social.getProfile('a'), handle: 'Moon_2' });
  assert.equal((await top())[0].handle, 'Moon_2#1234');
  accounts.set('a', { testAccount: true });
  assert.deepEqual(await top(), []);
  accounts.set('a', {});
  await opt('a', false);
  assert.deepEqual(await top(), []);
  await opt('a', true);
  assert.deepEqual(await top(), []);
}));

test('cylm5: adult default matrix (no choice on, disabled off, legacy marker-less counts as no choice, minor/test/restricted off)', () => fixture(async ({ add, opt, post, top, social, accounts, call }) => {
  await add('none'); await add('off'); await add('legacy'); await add('teen', 'teen'); await add('test'); await add('restricted');
  await opt('off', false);
  assert.equal((await social.getProfile('off')).globalOptOut, true, 'disable stores an explicit opt-out');
  assert.equal((await social.getProfile('off')).globalEpoch, undefined);
  const legacy = await social.getProfile('legacy');
  assert.equal(legacy.globalEpoch, undefined); assert.equal(legacy.globalOptOut, undefined);
  accounts.set('test', { testAccount: true });
  for (let i = 0; i < 3; i++) await social.put('moderation#restricted', `strike#${i}`, {});
  const state = async id => (await call('GET', 'me/leaderboard', id)).body;
  assert.deepEqual(await state('none'), { enabled: true, eligible: true });
  assert.deepEqual(await state('legacy'), { enabled: true, eligible: true });
  assert.deepEqual(await state('off'), { enabled: false, eligible: true });
  for (const id of ['teen', 'test', 'restricted']) assert.deepEqual(await state(id), { enabled: false, eligible: false }, id);
  const points = { none: 70, legacy: 60, off: 99, teen: 98, test: 97, restricted: 96 };
  for (const [id, p] of Object.entries(points)) await post(id, run(`m-${id}`, p));
  assert.deepEqual((await top()).map(r => [r.handle, r.points]), [['Sky_none#1234', 70], ['Sky_legacy#1234', 60]]);
}));

test('cylm5: a Friends reset keeps a Global opt-out and never revives earlier scores', () => fixture(async ({ add, opt, post, top, social }) => {
  const friends = createFriends({ social });
  for (const [id, optOut] of [['a', true], ['b', false]]) {
    await add(id);
    await post(id, run(`before-${id}`, id === 'a' ? 900 : 800));
    if (optOut) await opt(id, false);
    await friends.forget(id, { keepAge: true });
    const cur = await social.getProfile(id);
    await social.putProfile(id, { ...cur, handle: `New_${id}`, number: '5678' }, cur);
  }
  assert.deepEqual(await top(), [], 'neither the opted-out nor the reset default-on athlete revives an earlier score');
  assert.equal((await social.getProfile('a')).globalOptOut, true);
  await post('b', run('after-b', 50));
  assert.deepEqual((await top()).map(r => [r.handle, r.points]), [['New_b#5678', 50]]);
  assert.equal((await opt(null, false)).status, 401);
}));

test('exclude teens, seeds, tests, incomplete and inconsistent runs without losing private progress', () => fixture(async ({ add, accounts, opt, call, events, post, top }) => {
  await add('t', 'teen');
  assert.equal((await opt('t', true)).status, 400);
  assert.deepEqual((await call('GET', 'me/leaderboard', 't')).body, { enabled: false, eligible: false });
  await post('t', run('teen', 30));
  assert.deepEqual(await top(), []);
  await add('a');
  for (const testAccount of [true, 'AB-Test-Discovery-42']) {
    accounts.set('a', { testAccount });
    assert.equal((await opt('a', true)).status, 400);
  }
  accounts.set('a', {});
  await opt('a', true);
  const bad = [{ partial: true }, { completed: false }, { context: 'test' }, { context: 'replay' }, { durationSec: 3 },
    { score: { points: 31 } }, { completionId: undefined }, { playlist: 'future' }];
  for (const [i, patch] of bad.entries()) await post('a', { ...run(`bad${i}`, 30), ...patch });
  for (const change of [s => s.reverse(), s => s.pop(), s => delete s[0].difficulty, s => s[0].points = -1]) {
    const body = run(`songs${events.length}`, 30);
    change(body.leaderboard.songs);
    await post('a', body);
  }
  assert.equal(events.length, bad.length + 5);
  assert.deepEqual(await top(), []);
  assert.equal((await call('GET', 'leaderboards/future', null, null, query)).status, 404);
}));

test('top ten share competition ranks on one exact ordered board', () => fixture(async ({ add, opt, post, top }) => {
  for (let i = 0; i < 12; i++) {
    const id = `p${i}`;
    await add(id);
    await opt(id, true);
    await post(id, run('same', 100 - Math.max(1, i)));
  }
  assert.deepEqual((await top()).map(r => r.rank), [1, 1, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const q of [{ mode: 'boxing' }, { difficulty: '2,3' }, { provider: 'beatsaver,aerobeat' }])
    assert.deepEqual(await top({ ...query, ...q }), []);
}));

if (!process.env.NODE_TEST_CONTEXT) suite('Song leaderboards');
const song = (completionId, points, patch) => ({ kind: 'song_play', song: 'beatsaver:570', completed: true,
  partial: false, completionId, score: { points }, leaderboard: { id: '570' }, ...patch });

test('upload boards deny unknown IDs and audio hashes without a resolver', () => fixture(async ({ getSong, post, social }) => {
  for (const id of ['upload-a', 'a'.repeat(64)]) {
    await post('a', song(id, 100, { song: `upload:${id}`, leaderboard: { id } }));
    assert.equal((await getSong('global', null, id)).status, 404);
    assert.ok(!await social.get(`song#${id}`, 'best#a'));
  }
}));

test('upload boards keep consented scores across visibility changes and require current access', async () => {
  const uploads = new Map([['upload-a', 'private'], ['upload-b', 'unlisted']]);
  const resolve = async (id, viewer) => uploads.has(id) && (viewer === 'a' || uploads.get(id) === 'public' ||
    (viewer === 'b' && uploads.get(id) === 'linked')) ? 'public' : null;
  await fixture(async ({ getSong, post, rows, add, opt, social }) => {
    for (const athlete of ['a', 'b']) {
      await add(athlete);
      await social.putProfile(athlete, { ...await social.getProfile(athlete), enabled: true, share: { bests: true } });
      await opt(athlete, true);
    }
    await social.put('ath#a', 'friend#b', {});
    await social.put('ath#b', 'friend#a', {});
    const finish = (who, id, points) => post(who, song(`${id}-${points}`, points,
      { song: `upload:${id}`, leaderboard: { id }, visibility: 'public' }));
    for (const [id, points] of [['upload-a', 100], ['upload-b', 80]]) {
      await finish('a', id, points);
      await finish('b', id, 999);
      assert.equal((await rows('personal', 'a', id))[0].points, points);
      assert.equal((await getSong('personal', 'b', id)).status, 404);
      assert.equal((await rows('friends', 'a', id))[0].points, points);
      assert.equal((await rows('global', 'a', id))[0].points, points);
      assert.equal((await getSong('global', 'b', id)).status, 404);
      assert.equal((await getSong('global', null, id)).status, 404);
    }
    uploads.set('upload-a', 'linked');
    assert.deepEqual(await rows('personal', 'b', 'upload-a'), []);
    assert.equal((await rows('friends', 'b', 'upload-a'))[0].points, 100);
    assert.equal((await rows('global', 'b', 'upload-a'))[0].points, 100);
    assert.equal((await getSong('global', null, 'upload-a')).status, 404);
    uploads.set('upload-a', 'public');
    await finish('a', 'upload-a', 50);
    assert.equal((await rows('global', null, 'upload-a'))[0].points, 100);
    uploads.set('upload-a', 'private');
    assert.equal((await getSong('global', null, 'upload-a')).status, 404);
    assert.equal((await getSong('friends', 'b', 'upload-a')).status, 404);
    assert.deepEqual((await rows('personal', 'a', 'upload-a')).map(r => r.points), [100, 50]);
  }, resolve);
});

test('Personal persists best and latest across chart edits, playlist changes, quits and duplicate finishes', () => fixture(async ({ events, post, rows }) => {
  await post('a', song('first', 100, { playlist: 'daily', chartHash: 'old', achievedAt: 'fake' }));
  await post('a', song('next', 60, { playlist: 'other', chartHash: 'edited', mode: 'boxing' }));
  await post('a', { ...run('quit', 60), completed: false, partial: true });
  await post('a', song('next', 999));
  assert.deepEqual(await rows('personal', 'a'), [
    { rank: 1, handle: 'Best', points: 100, achievedAt: events[0].at },
    { rank: 2, handle: 'Latest', points: 60, achievedAt: events[1].at },
  ]);
  assert.equal(new Date(events[0].at).toISOString(), events[0].at);
  assert.deepEqual(await rows('personal', 'b'), []);
  assert.deepEqual(await rows('personal', 'a', '571'), []);
  assert.deepEqual(await rows('global'), []);
}));

for (const [provider, id] of [['beatsaver', '570'], ['aerobeat', 'native-song']]) {
  test(`${provider} keeps finish details only on the winning Personal song row`, () => fixture(async ({ add, social, opt, post, call, rows, events }) => {
    await add('a');
    await social.putProfile('a', { ...await social.getProfile('a'), enabled: true });
    await opt('a', true);
    const finish = (completionId, points, details) => post('a', song(completionId, points, {
      song: `${provider}:${id}`, leaderboard: { id }, context: 'workout', score: { points, ...details },
    }));
    const personal = async () => (await call('GET', `leaderboards/songs/${id}`, 'a', null, { audience: 'personal', provider })).body;
    const first = { grade: 'E', accuracy: 0, feverKept: false };
    const improved = { grade: 'A+', accuracy: 96.25, feverKept: true };
    await finish('first', 100, first);
    await finish('tie', 100, improved);
    await finish('lower', 80, improved);
    await finish('first', 999, improved);
    assert.deepEqual(await personal(), { completionCount: 3, rows: [
      { rank: 1, handle: 'Best', points: 100, achievedAt: events[0].at, ...first },
      { rank: 2, handle: 'Latest', points: 80, achievedAt: events[2].at },
    ] });

    await finish('higher', 200, improved);
    const winner = { rank: 1, points: 200, achievedAt: events.at(-1).at };
    assert.deepEqual(await personal(), { completionCount: 4, rows: [
      { ...winner, handle: 'Best', ...improved }, { ...winner, handle: 'Latest' },
    ] });
    assert.deepEqual(await rows('global', null, id), [{ ...winner, handle: 'Sky_a#1234' }]);
    assert.deepEqual(await rows('friends', 'a', id), [{ ...winner, handle: 'You' }]);

    await finish('invalid', 300, { grade: 'SS', accuracy: 101, feverKept: 'false' });
    assert.deepEqual((await personal()).rows[0], { rank: 1, handle: 'Best', points: 300, achievedAt: events.at(-1).at });
  }));
}

test('only authenticated completed scored songs qualify; private reads require an athlete', () => fixture(async ({ call, getSong, post, rows }) => {
  for (const audience of ['friends', 'personal']) {
    for (const id of [null, 'admin-token']) assert.equal((await getSong(audience, id)).status, 401);
  }
  assert.equal((await getSong('bad')).status, 400);
  assert.equal((await call('POST', 'activity', null, song('guest', 90))).status, 401);
  for (const [i, patch] of [{ partial: true }, { partial: undefined }, { completed: false }, { completionId: undefined },
    { context: 'replay' }, { context: 'preview' }, { context: 'test' }, { score: { points: 0.5 } },
    { score: { points: -1 } }, { song: 'beatsaver:571' }].entries()) await post('a', song(`bad${i}`, 90, patch));
  assert.deepEqual(await rows('personal', 'a'), []);
}));

test('Friends uses current mutual edges, age, blocks, standing and best sharing independently of Global', () => fixture(async ({ social, add, post, rows, getSong }) => {
  const change = async (id, patch) => social.putProfile(id, { ...await social.getProfile(id), ...patch });
  for (const id of ['a', 'b', 'c']) {
    await add(id, 'teen');
    await change(id, { enabled: true, share: { bests: true } });
    await post(id, song('one', id === 'a' ? 50 : 60));
  }
  const names = async () => (await rows('friends', 'a')).map(r => r.handle);
  await social.put('ath#a', 'friend#b', {});
  assert.deepEqual(await names(), ['You']);
  await social.put('ath#b', 'friend#a', {});
  assert.deepEqual(await names(), ['Sky_b#1234', 'You']);
  await change('b', { share: { score: true } });
  assert.deepEqual(await names(), ['You']);
  await change('b', { share: { bests: true }, enabled: false });
  assert.deepEqual(await names(), ['You']);
  await change('b', { enabled: true });
  await social.put('ath#b', 'block#a', {});
  assert.deepEqual(await names(), ['You']);
  await social.del('ath#b', 'block#a');
  for (let i = 0; i < 3; i++) await social.put('moderation#b', `strike#${i}`, {});
  assert.deepEqual(await names(), ['You']);
  assert.equal((await getSong('friends', 'b')).status, 403);
  await change('a', { ageBand: null });
  assert.equal((await getSong('friends', 'a')).status, 403);
}));

test('Global uses only current epoch best; rejoining and retrying never resurrect withdrawn scores', () => fixture(async ({ add, post, opt, rows, accounts }) => {
  await add('a');
  await opt('a', false);
  await post('a', song('private', 150));
  await opt('a', true);
  await post('a', song('private', 150));
  assert.deepEqual(await rows('global'), []);
  await post('a', song('public', 90));
  await post('a', song('lower', 80));
  assert.equal((await rows('global'))[0].points, 90);
  await opt('a', false);
  assert.deepEqual(await rows('global'), []);
  await opt('a', true);
  await post('a', song('public', 99));
  assert.deepEqual(await rows('global'), []);
  await post('a', song('fresh', 30));
  assert.equal((await rows('global'))[0].points, 30);
  assert.equal((await rows('personal', 'a'))[0].points, 150);
  accounts.set('a', { testAccount: true });
  assert.deepEqual(await rows('global'), []);
}));

test('Guest Global sees ten eligible rows with competition ranks and no account data', () => fixture(async ({ add, post, opt, rows, events }) => {
  for (let i = 0; i < 11; i++) {
    const id = `p${i}`;
    await add(id);
    await opt(id, true);
    await post(id, song('same', i === 2 ? 99 : 100 - i));
  }
  const top = await rows('global');
  assert.deepEqual(top.map(r => r.rank), [1, 2, 2, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(top[0], { rank: 1, handle: 'Sky_p0#1234', points: 100, achievedAt: events[0].at });
}));
