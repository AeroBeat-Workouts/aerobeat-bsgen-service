import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from '../src/api/handler.js';
import { createAccounts } from '../src/domain/accounts.js';
import { createFriends } from '../src/domain/friends.js';
import { createFriendGraph } from '../src/domain/friend-graph.js';
import { createFriendActivity } from '../src/domain/friend-activity.js';
import { createLocalAthleteStore } from '../src/local/athlete-store.js';
import { createLocalActivityStore, createLocalSettingsStore, createLocalSocialStore } from '../src/local/settings-picks.js';

const { suite, test } = process.env.NODE_TEST_CONTEXT ? await import('node:test') : await import('../scripts/run-tests.js');
if (!process.env.NODE_TEST_CONTEXT) suite('Friend appearance');

test('Friends exposes only active athletes’ public appearance using the subject’s current tier', async () => {
  const root = await mkdtemp(join(tmpdir(), 'friend-appearance-'));
  try {
    const athletes = createLocalAthleteStore({ root });
    const social = createLocalSocialStore({ root }), settings = createLocalSettingsStore({ root });
    const { handle } = createApi({
      tiers: createAccounts({ athletes }).tiers, settings, activity: createLocalActivityStore({ root }), friends: createFriends({ social }),
      graph: createFriendGraph({ social, settings }), friendActivity: createFriendActivity({ social }),
      resolveIdentity: async subject => ({ subject, ...await athletes.get(subject), verified: true }),
    });
    const call = async (id, method, path, body) => {
      const r = await handle({ method, path: `/v1/${path}`, headers: { authorization: `Bearer ${id}` }, body });
      assert.ok(r.status === 200 || r.status === 201, `${path}: ${JSON.stringify(r.body)}`);
      return r.body;
    };
    const setup = async (name, tier, appearance) => {
      const { athleteId: id } = await athletes.findOrCreateByIdentity(name);
      await athletes.setTier(id, tier);
      const { profile } = await call(id, 'PUT', 'me/age', { month: 1, year: 1990 });
      await call(id, 'PUT', 'friends/me', { handle: name });
      await call(id, 'PUT', 'me/prefs', { goalDays: 6, ...appearance });
      return { id, code: profile.code };
    };
    const avatar = { style: 'B', helmet: false, shoes: true, pads: false, color: '#12abCF', effect: 'dots' };
    const paid = { profileIconId: 'workout-gold rush', avatar };
    const free = { profileIconId: 'tide-daybreak', avatar: { ...avatar, style: 'A' } };
    const viewer = await setup('Sky_viewer', 'free', free);
    const friend = await setup('Sky_friend', 'paid', paid);
    const get = (path = 'friends') => call(viewer.id, 'GET', path);
    await call(friend.id, 'POST', 'friends/requests', { code: viewer.code });
    const incoming = (await get()).incoming[0];
    const outgoing = (await call(friend.id, 'GET', 'friends')).outgoing[0];
    await call(viewer.id, 'POST', `friends/requests/${friend.id}/accept`);
    await call(friend.id, 'POST', 'activity', { kind: 'playlist_play', playlist: 'winter', completed: true, durationSec: 1200, score: { points: 500 } });
    const surfaces = async () => {
      const view = await get('friends/view');
      return {
        list: (await get()).friends[0], card: view.cards[0], week: view.week.rows.find(row => !row.self),
        feed: (await get('friends/feed')).items[0], playlist: (await get('friends/playlist/winter')).friends[0],
      };
    };
    const before = await surfaces();
    await athletes.setTier(viewer.id, 'paid');
    await athletes.setTier(friend.id, 'free');
    const after = await surfaces();
    await athletes.setTier(friend.id, 'paid');
    await call(friend.id, 'PUT', 'friends/me', { enabled: false });
    const inactive = (await get()).friends[0];
    assert.equal(inactive.active, false);
    const check = (rows, expected, id = friend.id) => {
      for (const [surface, row] of Object.entries(rows)) {
        assert.equal(row?.athleteId, id, surface);
        const fields = ['profileIconId', 'avatar', 'prefs', 'goalDays', 'tier', 'email'];
        assert.deepEqual(Object.fromEntries(Object.entries(row).filter(([key]) => fields.includes(key))), expected, surface);
      }
    };
    check({ incoming, ...before }, paid);
    check({ outgoing }, free, viewer.id);
    check(after, { avatar });
    check({ inactive }, {});
  } finally { await rm(root, { recursive: true, force: true }); }
});
