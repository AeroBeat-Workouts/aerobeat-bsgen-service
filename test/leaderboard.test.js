import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { suite, test } from '../scripts/run-tests.js';
import { createApi } from '../src/api/handler.js';
import { createLeaderboard } from '../src/domain/leaderboard.js';
import { createLocalSocialStore } from '../src/local/settings-picks.js';

suite('Global playlist leaderboard');
const query = { mode: 'flow', difficulty: 'auto', provider: 'aerobeat,beatsaver' };
const run = (completionId, points) => ({ kind: 'playlist_play', playlist: 'daily', completionId,
  durationSec: 200, completed: true, partial: false, score: { points }, leaderboard: { ...query,
    songs: [{ id: 'abc', difficulty: 2, points }, { id: 'def', difficulty: 3, points: 0 }] } });

async function fixture(check) {
  const root = await mkdtemp(join(tmpdir(), 'global-'));
  try {
    const social = createLocalSocialStore({ root });
    const accounts = new Map(), events = [];
    const playlists = { today: async () => '2026-12-17', get: async id => ({ status: 'scheduled',
      date: id === 'daily' ? '2026-12-17' : '2026-12-18', songs: [{ mapId: 'abc', seconds: 100 }, { id: 'def', seconds: 100 }] }) };
    const leaderboard = createLeaderboard({ social, athletes: { get: async id => accounts.get(id) }, playlists });
    const { handle } = createApi({ leaderboard, resolveIdentity: async id => id ? { subject: id, tier: 'paid' } : null,
      activity: { add: async e => events.push(e) } });
    const call = (method, path, id, body, q) => handle({ method, path: '/v1/' + path, body, query: q,
      headers: id ? { authorization: 'Bearer ' + id } : {} });
    const opt = (id, enabled) => call('PUT', 'me/leaderboard', id, { enabled });
    const post = async (id, body) => assert.equal((await call('POST', 'activity', id, body)).status, 201);
    const top = async (q = query) => (await call('GET', 'leaderboards/daily', null, null, q)).body.rows;
    const add = async (id, ageBand = 'adult') => {
      accounts.set(id, {});
      await social.putProfile(id, { enabled: false, ageBand, handle: `Sky_${id}`, number: '1234' });
    };
    await check({ social, accounts, events, call, opt, post, top, add });
  } finally { await rm(root, { recursive: true, force: true }); }
}

test('consent is private, independent of Friends, and does not revive withdrawn scores', () => fixture(async ({ call, add, opt, post, top, social, accounts }) => {
  assert.equal((await opt(null, true)).status, 401);
  await add('a');
  assert.deepEqual((await call('GET', 'me/leaderboard', 'a')).body, { enabled: false, eligible: true });
  await post('a', run('off', 100));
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

test('exclude teens, seeds, tests, incomplete and inconsistent runs without losing private progress', () => fixture(async ({ add, accounts, opt, call, events, post, top }) => {
  await add('t', 'teen');
  assert.equal((await opt('t', true)).status, 400);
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
  assert.equal(events.length, bad.length + 4);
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
