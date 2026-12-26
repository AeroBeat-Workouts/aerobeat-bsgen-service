import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/api/handler.js';
import { createAccounts } from '../src/domain/accounts.js';
import { isTestAccount } from '../src/domain/activity.js';

test('server-owned test status follows both sign-ins and excludes plays before aggregation', async () => {
  const rows = [], athlete = athleteId => ({ athleteId, tier: 'paid', testAccount: athleteId === 'pool' });
  const { resolveIdentity } = createAccounts({ identity: async identity => ({ identity, emailVerified: true }),
    athletes: { get: athlete, findOrCreateByIdentity: athlete }, sessionTokens: { verify: () => 'pool' } });
  const activity = { add: async e => rows.push(e), since: async () => rows, getPopularity: async () => null, putPopularity: async () => {} };
  const api = createApi({ playlists, resolveIdentity, activity });
  for (const token of ['real', 'pool', 'abs1.device']) {
    const headers = { authorization: `Bearer ${token}` };
    for (const kind of ['playlist_play','song_play']) {
      const body = { kind, completed: true, context: 'workout', playlist: token === 'real' ? 'winner' : 'idle', song: token === 'real' ? 'beatsaver:123' : 'beatsaver:abc', testAccount: token === 'real' };
      const result = await api.handle({ method: 'POST', path: token === 'pool' ? '/v1/plays' : '/v1/activity', headers, body });
      assert.equal(result.status, 201);
      assert.equal(isTestAccount(rows.at(-1)), token !== 'real');
    }
  }
  assert.equal(rows.length, 6);
  assert.equal((await api.handle(request)).body.playlists[0].id, 'winner');
  const stats = await api.handle({ method: 'GET', path: '/v1/stats/popular', headers: { authorization: 'Bearer real' } });
  assert.equal(stats.body.songs.length, 1);
  assert.equal(stats.body.playlists.length, 1);
  assert.equal((await api.handle({ method: 'GET', path: '/v1/community' })).body.global.athletes, 1);
  assert.equal(isTestAccount({testAccount:'AB-Test-Discovery-01'}), true);
});
import { createPlaylists } from '../src/domain/playlists.js';

test('shared stats omit private keys from new and previously cached results without losing aggregate credit', async () => {
  const playlist = 'for-you-mine', song = 'upload:upload-mine';
  const events = [{ playlist, song }, { playlist: 'winner', song: 'beatsaver:123' }]
    .map(row => ({ ...row, athleteId: 'owner', kind: 'song_play', durationSec: 60 }));
  const cache = new Map();
  const activity = { since: async () => events, getPopularity: async key => cache.get(key),
    putPopularity: async (key, rows) => cache.set(key, { at: new Date().toISOString(), rows }) };
  const api = createApi({ activity, playlists, resolveIdentity: async () => ({ subject: 'viewer', tier: 'paid' }) });
  const get = async (path, query) => {
    const result = await api.handle({ method: 'GET', path, query, headers: { authorization: 'Bearer viewer' } });
    assert.equal(result.status, 200);
    return result.body;
  };
  for (const legacy of [false, true]) {
    if (legacy) {
      cache.get('30d').rows.unshift({ kind: 'song', id: song }, { kind: 'playlist', id: playlist });
      const t = cache.get('community7d').rows;
      t.songs[song] = t.playlists[playlist] = { plays: 1 };
    }
    const stats = await get('/v1/stats/popular');
    assert.deepEqual(stats.playlists.map(r => r.id), ['winner']);
    assert.deepEqual(stats.songs.map(r => r.id), ['beatsaver:123']);
    const totals = await get('/v1/community', { playlist, song });
    assert.equal(totals.global.minutes, 2);
    assert.equal(totals.playlist, undefined);
    assert.equal(totals.song, undefined);
    const visible = await get('/v1/community', { playlist: 'winner', song: 'beatsaver:123' });
    assert.equal(visible.playlist.plays, 1);
    assert.equal(visible.song.plays, 1);
    if (!legacy) assert.doesNotMatch(JSON.stringify([...cache.values()]), /for-you-|upload:/);
  }
});

const request = { method: 'GET', path: '/v1/playlists/popular' };
const now = Date.parse('2026-12-15T12:00:00Z');
const card = (id, day) => ({ id, title: id, date: `2026-12-${day}`, theme: 'Sky', songs: [{ provider: 'beatsaver', mapId: '123' }] });
const archive = [card('winner', 10), card('older', 11), card('newer', 12), card('idle', 13)];
const playlists = createPlaylists({ now: () => now, settings: { all: async () => ({}) }, store: { all: async () => [
  ...archive.map(p => ({ ...p, status: 'scheduled', log: ['internal'] })),
  { ...card('removed', 14), status: 'removed' }, { ...card('future', 16), status: 'scheduled' },
] } });
const resolveIdentity = async token => token ? { subject: token, tier: 'free' } : null;

test('Popular ranks full workouts including marked tests, with public archive ties newest first', async t => {
  t.mock.method(Date, 'now', () => now);
  const finish = (playlist, extra) => ({ athleteId: 'a', kind: 'playlist_play', completed: true, partial: false, playlist, ...extra });
  const events = [finish('winner', { context: 'workout', completionId: 'one' }),
    finish('winner', { context: 'workout', completionId: 'two', testAccount: 'AB-Test-Discovery-01' }),
    finish('older', { completionId: 'retry' }), finish('older', { completionId: 'retry' }), finish('newer'),
    finish('private'), finish('removed'), finish('future'), finish('idle', { completed: false }),
    finish('idle', { kind: 'song_play' }), finish('idle', { partial: true }),
    ...['preview', 'replay', 'test'].map(context => finish('idle', { context }))];
  const activity = { since: async cutoff => { assert.equal(cutoff, '2026-11-15T12:00:00.000Z'); return events; } };
  const api = createApi({ playlists, activity, resolveIdentity });
  for (const headers of [{}, { authorization: 'Bearer free' }]) {
    const response = await api.handle({ ...request, headers });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { window: '30d', playlists: [archive[0], archive[2], archive[1], archive[3]] });
  }
});

test('Discovery fixtures do not inflate paid or community statistics', async () => {
  const event = { kind: 'song_play', song: 'beatsaver:123', playlist: 'winner', completed: true };
  const activity = { since: async () => [{ ...event, athleteId: 'real' },
    { ...event, athleteId: 'other', testAccount: 'AB-Test-Discovery-24' }],
    getPopularity: async () => null, putPopularity: async () => {} };
  const api = createApi({ activity, resolveIdentity: async () => ({ subject: 'p', tier: 'paid' }) });
  const stats = await api.handle({ method: 'GET', path: '/v1/stats/popular', headers: { authorization: 'Bearer paid' } });
  assert.equal(stats.status, 200);
  assert.equal(stats.body.playlists[0].athletes, 1);
  assert.equal(stats.body.songs[0].athletes, 1);
  const community = await api.handle({ method: 'GET', path: '/v1/community' });
  assert.equal(community.body.global.athletes, 1);
});

test('Popular checks signed account standing before reading activity', async () => {
  const api = createApi({ playlists, resolveIdentity, activity: {}, dmca: { accountStatus: async subject => ({ terminated: subject === 'blocked' }) } });
  assert.equal((await api.handle({ ...request, headers: { authorization: 'Bearer blocked' } })).status, 403);
});
