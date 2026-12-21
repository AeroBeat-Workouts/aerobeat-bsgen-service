import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from '../src/api/handler.js';
import { createLeaderboard } from '../src/domain/leaderboard.js';
import { createAchievements } from '../src/domain/achievements.js';
import { createLocalActivityStore, createLocalSocialStore } from '../src/local/settings-picks.js';

const { suite, test } = process.env.NODE_TEST_CONTEXT ? await import('node:test') : await import('../scripts/run-tests.js');
if (!process.env.NODE_TEST_CONTEXT) suite('Standalone song workouts');

const catalog = 'beatsaver:63ea';
async function fixture(check, key = catalog, uploadAccess) {
  const root = await mkdtemp(join(tmpdir(), 'standalone-'));
  try {
    const social = createLocalSocialStore({ root });
    await social.putProfile('a', { ageBand: 'adult', enabled: false, handle: 'Sky_a', number: '1234' });
    const leaderboard = createLeaderboard({ social, athletes: { get: async () => ({}) }, uploadAccess,
      playlists: { get: async () => null } });
    const { handle } = createApi({ leaderboard, activity: createLocalActivityStore({ root }),
      achievements: createAchievements({ social }), resolveIdentity: async id => id ? { subject: id, tier: 'paid' } : null });
    const call = async (method, path, body, query, status = 200) => {
      const result = await handle({ method, path: '/v1/' + path, body, query,
        headers: query?.audience === 'global' ? {} : { authorization: 'Bearer a' } });
      assert.equal(result.status, status, `${method} ${path}: ${JSON.stringify(result.body)}`);
      return result.body;
    };
    const id = key.split(':')[1];
    const finish = async (completionId, points, partial = false, playlist = key) => {
      const common = { completionId, playlist, completed: !partial, partial, context: 'workout', mode: 'mixed',
        durationSec: 120, calories: 15, score: { points } };
      await call('POST', 'activity', { ...common, kind: 'song_play', song: key, leaderboard: { id } }, null, 201);
      await call('POST', 'activity', { ...common, kind: 'playlist_play', leaderboard: {
        mode: 'mixed', difficulty: 'auto', provider: 'aerobeat', songs: [{ id, difficulty: 3, points }] } }, null, 201);
    };
    await check({ finish,
      recent: async () => (await call('GET', 'library/recent')).plays,
      progress: async () => (await call('GET', 'me', null, { tz: 'UTC' })).progress,
      count: async () => (await call('GET', 'me/achievements')).completedWorkouts,
      opt: enabled => call('PUT', 'me/leaderboard', { enabled }),
      song: async (audience, status = 200) => (await call('GET', `leaderboards/songs/${id}`, null, { audience }, status)).rows,
      playlist: () => call('GET', `leaderboards/playlists/${encodeURIComponent(key)}`, null, { audience: 'personal' }),
    });
  } finally { await rm(root, { recursive: true, force: true }); }
}

test('Recent lists a standalone song once per completion and keeps ordinary playlist entries', () => fixture(async ({ finish, recent }) => {
  const entries = async () => (await recent()).map(({ at, ...play }) => play);
  const song = { kind: 'song_play', song: catalog };
  await finish('first', 500);
  await finish('first', 500);
  assert.deepEqual(await entries(), [song]);
  await finish('second', 300);
  assert.deepEqual(await entries(), [song, song]);
  await finish('third', 100, false, 'daily');
  const plays = await entries();
  assert.deepEqual(plays.filter(p => p.kind === 'playlist_play'), [{ kind: 'playlist_play', playlist: 'daily' }]);
  assert.deepEqual(plays.filter(p => p.kind === 'song_play'), [song, song, song]);
}));

test('retry credits one workout, one goal day and one song worth of points, minutes and calories', () => fixture(async ({ finish, progress, count }) => {
  for (const [id, n] of [['first', 1], ['first', 1], ['second', 2]]) {
    await finish(id, 500);
    const p = await progress();
    assert.equal(await count(), n);
    assert.equal(p.completedDays, 1);
    assert.equal(p.days.filter(Boolean).length, 1);
    assert.deepEqual([p.points, p.lifetimeWorkoutMinutes, p.lifetimeEstimatedCalories], [500 * n, 2 * n, 15 * n]);
  }
}));

test('Personal keeps best and latest; Global only shares finishes during consent', () => fixture(async ({ finish, opt, song, playlist }) => {
  await finish('private', 500);
  assert.deepEqual(await song('global'), []);
  await opt(true);
  assert.deepEqual(await song('global'), []);
  await finish('shared', 300);
  assert.deepEqual((await song('personal')).map(r => [r.handle, r.points]), [['Best', 500], ['Latest', 300]]);
  const { mine, last } = await playlist();
  assert.deepEqual([mine.points, last.points], [500, 300]);
  assert.deepEqual((await song('global')).map(r => [r.handle, r.points]), [['Sky_a#1234', 300]]);
  await opt(false);
  assert.deepEqual(await song('global'), []);
}));

test('partial play earns no completion, goal day, points, Recent entry or board placement', () => fixture(async ({ finish, opt, progress, count, recent, song, playlist }) => {
  await opt(true);
  await finish('quit', 900, true);
  assert.equal(await count(), 0);
  const p = await progress();
  assert.deepEqual([p.completedDays, p.points], [0, 0]);
  assert.deepEqual(await recent(), []);
  assert.deepEqual(await song('personal'), []);
  assert.deepEqual(await song('global'), []);
  assert.deepEqual(await playlist(), { mine: null, last: null });
}));

test('revoked uploads block song reads and do not record new song scores', async () => {
  const id = 'upload-12345678-1234-4123-8123-123456789abc';
  let allowed = true;
  await fixture(async ({ finish, opt, song }) => {
    await opt(true);
    await finish('available', 300);
    assert.equal((await song('global'))[0].points, 300);
    allowed = false;
    await song('personal', 404);
    await song('global', 404);
    await finish('revoked', 900);
    allowed = true;
    assert.deepEqual((await song('personal')).map(r => r.points), [300, 300]);
    assert.deepEqual((await song('global')).map(r => r.points), [300]);
  }, `upload:${id}`, candidate => candidate === id && allowed ? 'public' : null);
});
