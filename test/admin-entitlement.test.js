import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccounts } from '../src/domain/accounts.js';
import { publicAppearance } from '../src/domain/profile-appearance.js';

import { createApi } from '../src/api/handler.js';

const icon = { profileIconId: 'workout-gold rush' };

test('stored role unlocks premium profile and selected packages until revoked', async () => {
  const athlete = { athleteId: 'a', tier: 'free', roles: ['admin'], prefs: {} };
  const accounts = createAccounts({ identity: async () => ({ identity: 'provider:a', emailVerified: true }),
    athletes: { get: async () => athlete, findByIdentity: async () => athlete,
      findOrCreateByIdentity: async () => athlete, setPrefs: async (_, prefs) => Object.assign(athlete.prefs, prefs) } });
  const api = createApi({ ...accounts, pipeline: {
    lookup: async ref => ({ hit: true, record: { ...ref, chartKey: 'cached' } }),
    fetchPackage: async () => Buffer.from('{}'),
  }, fetchSongInfo: async () => ({ available: true, nsfw: false }) });
  const request = (path, query, body) => api.handle({ method: body ? 'PUT' : 'GET', path, query, body,
    headers: { authorization: 'Bearer provider' } });
  const query = { readOnly: '1', musicalVariants: JSON.stringify({ profile: 'selected-v1', mode: 'boxing', lane: '360', knees: true }) };
  for (const allowed of [true, false]) {
    if (!allowed) athlete.roles = ['dev'];
    const status = allowed ? 200 : 403;
    assert.equal((await request('/v1/me/prefs', {}, icon)).status, status);
    const me = await request('/v1/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.tier, allowed ? 'paid' : 'free');
    assert.deepEqual(me.body.prefs, allowed ? icon : {});
    for (const path of ['/v1/maps/beatsaver/119e9', '/v1/maps/beatsaver/119e9/package']) {
      assert.equal((await request(path, query)).status, status, path);
    }
    assert.equal(await accounts.tiers.getTier('a'), 'free');
  }
});

for (const [tier, roles, expected] of [
  ['free', ['admin'], 'paid'],
  ['free', ['dev'], 'free'],
  ['free', [], 'free'],
  ['paid', [], 'paid'],
  ['admin', [], 'admin'],
]) {
  test(`stored ${tier} with roles [${roles}] resolves as ${expected} without changing billing`, async () => {
    const athlete = { athleteId: 'a', tier, roles, prefs: { ...icon, roles: ['admin'] } };
    const { resolveIdentity, tiers } = createAccounts({
      // Neither provider claims nor preferences are trusted role sources.
      identity: async () => ({ identity: 'provider:a', emailVerified: true, roles: ['admin'] }),
      sessionTokens: { verify: () => 'a' },
      athletes: {
        get: async id => id === 'a' ? athlete : null,
        findByIdentity: async () => athlete,
        findOrCreateByIdentity: async () => athlete,
      },
    });
    for (const me of [await resolveIdentity('provider'), await resolveIdentity('provider', { readOnly: true }), await resolveIdentity('abs1.device')]) {
      assert.equal(me.tier, expected);
      assert.deepEqual(me.roles, tier === 'admin' ? ['admin'] : roles);
    }
    assert.deepEqual(publicAppearance(athlete), expected === 'free' ? {} : icon);
    assert.deepEqual(await tiers.getAppearance('a'), expected === 'free' ? {} : icon);
    assert.equal(await tiers.getTier('a'), tier);
    if (tier === 'free' && roles.includes('admin')) {
      athlete.roles = [];
      assert.equal((await resolveIdentity('abs1.device')).tier, 'free');
      assert.deepEqual(await tiers.getAppearance('a'), {});
    }
  });
}
