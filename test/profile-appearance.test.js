import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from '../src/api/handler.js';
import { createLeaderboard } from '../src/domain/leaderboard.js';
import { createLocalAthleteStore } from '../src/local/athlete-store.js';
import { createLocalSocialStore } from '../src/local/settings-picks.js';

const { suite, test } = process.env.NODE_TEST_CONTEXT ? await import('node:test') : await import('../scripts/run-tests.js');
if (!process.env.NODE_TEST_CONTEXT) suite('Profile appearance');

test('signed appearance survives reload; guest Global shows only currently eligible appearance', async () => {
  const root = await mkdtemp(join(tmpdir(), 'appearance-'));
  try {
    const athletes = createLocalAthleteStore({ root });
    const social = createLocalSocialStore({ root });
    const { athleteId: id } = await athletes.findOrCreateByIdentity('synthetic');
    await social.putProfile(id, { ageBand: 'adult', handle: 'Sky_a', number: '1234', globalEpoch: 'current' });
    const leaderboard = createLeaderboard({ social, athletes });
    const { handle } = createApi({ leaderboard, tiers: athletes, resolveIdentity: async token => token ? { subject: id, ...await athletes.get(id) } : null });
    const call = async (method, path, body, status = 200, guest = false) => {
      const response = await handle({ method, path: `/v1/${path}`, body, query: { audience: 'global' }, headers: guest ? {} : { authorization: 'Bearer synthetic' } });
      assert.equal(response.status, status, JSON.stringify(response.body));
      return response.body;
    };
    const avatar = { style: 'B', helmet: false, shoes: true, pads: false, color: '#12abCF', effect: 'dots' };
    const save = (body, status) => call('PUT', 'me/prefs', body, status);
    await call('PUT', 'me/prefs', { avatar }, 401, true);
    await save({ goalDays: 3, profileIconId: 'tide-daybreak' });
    assert.deepEqual(await save({ avatar }), { prefs: { avatar } });
    await save({ avatar: { ...avatar, mode: 'flow' } }, 400);
    await save({ profileIconId: 'unknown' }, 400);
    const paid = { profileIconId: 'workout-gold rush' };
    await save({ ...paid, goalDays: 6 }, 403);
    assert.deepEqual((await call('GET', 'me')).prefs, { goalDays: 3, profileIconId: 'tide-daybreak', avatar });
    await athletes.setTier(id, 'paid');
    await save(paid);
    assert.deepEqual((await call('GET', 'me')).prefs, { goalDays: 3, ...paid, avatar });
    await social.put('song#abc', `global#${id}`, { athleteId: id, epoch: 'current', points: 500 });
    const global = async () => (await call('GET', 'leaderboards/songs/abc', null, 200, true)).rows;
    const row = { rank: 1, handle: 'Sky_a#1234', points: 500, avatar };
    assert.deepEqual(await global(), [{ ...row, ...paid }]);
    const { athleteId: viewer } = await athletes.findOrCreateByIdentity('viewer');
    await social.putProfile(viewer, { enabled: true, ageBand: 'adult' });
    await social.putProfile(id, { ...await social.getProfile(id), enabled: true, share: { bests: true } });
    await social.put(`ath#${viewer}`, `friend#${id}`, {});
    await social.put(`ath#${id}`, `friend#${viewer}`, {});
    await social.put('song#abc', `best#${id}`, { points: 500 });
    const friends = async () => (await leaderboard.song('abc', 'friends', viewer)).rows;
    assert.deepEqual(await friends(), [{ ...row, ...paid }]);
    await athletes.setTier(viewer, 'paid');
    await athletes.setTier(id, 'free');
    assert.deepEqual(await friends(), [row]);
    assert.deepEqual(await global(), [row]);
    assert.deepEqual((await call('GET', 'me')).prefs, { goalDays: 3, avatar });
  } finally { await rm(root, { recursive: true, force: true }); }
});
