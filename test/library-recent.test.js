import assert from 'node:assert/strict';
import { createApi } from '../src/api/handler.js';
const { suite, test } = process.env.NODE_TEST_CONTEXT ? await import('node:test') : await import('../scripts/run-tests.js');
if (!process.env.NODE_TEST_CONTEXT) suite('Library Recent');

function library(events = []) {
  const reads = [];
  const { handle } = createApi({
    resolveIdentity: async subject => subject ? { subject, tier: 'free' } : null,
    activity: { recent: async (subject, since) => {
      reads.push(['recent', subject, since]);
      return events.filter(e => e.athleteId === subject && e.at >= since);
    } },
    picks: { list: async subject => {
      reads.push(['picks', subject]);
      return [{ song: 'beatsaver:abc', via: 'pick' }];
    } },
  });
  const get = (subject, path = '/v1/library/recent') => handle({ method: 'GET', path,
    headers: subject ? { authorization: `Bearer ${subject}` } : {}, query: { athleteId: 'other' } });
  return { reads, get };
}

test('Recent rejects guests and admin tokens before reading any history', async () => {
  const { reads, get } = library();
  assert.equal((await get()).status, 401);
  assert.equal((await get('admin-token')).status, 401);
  assert.deepEqual(reads, []);
});

test('Recent returns only caller completions, newest first, with repeats and no private extras', async () => {
  const first = { kind: 'song_play', song: 'beatsaver:570', at: '2026-12-01T01:00:00.000Z' };
  const upload = { kind: 'song_play', song: `upload:${'a'.repeat(64)}`, at: '2026-12-02T01:00:00.000Z' };
  const playlist = { kind: 'playlist_play', playlist: 'daily', at: '2026-12-03T01:00:00.000Z' };
  const repeat = { ...first, at: '2026-12-04T01:00:00.000Z' };
  const { reads, get } = library([
    { ...first, playlist: 'daily' }, repeat, { ...playlist, song: first.song, partial: false }, upload,
    { ...first, completed: 'true' }, { ...playlist, completed: false }, { ...playlist, partial: true },
    { ...first, partial: true }, { ...first, kind: 'capture' }, { ...first, song: 'other:abc' },
    { ...first, song: 'upload:' }, { ...playlist, playlist: '' }, { ...upload, athleteId: 'other' },
  ].map(e => ({ athleteId: 'me', completed: true, score: { points: 5 }, completionId: 'private', ...e })));
  const result = await get('me');
  assert.equal(result.status, 200);
  assert.equal(result.headers['cache-control'], 'private, no-store');
  assert.deepEqual(result.body, { plays: [repeat, playlist, upload, first] });
  assert.deepEqual((await get('other')).body, { plays: [upload] });
  assert.deepEqual((await get('empty')).body, { plays: [] });
  assert.deepEqual(reads, [['recent', 'me', '0'], ['recent', 'other', '0'], ['recent', 'empty', '0']]);
});

test('ordinary Library still returns signed picks and guest catalog, not activity', async () => {
  const { reads, get } = library();
  assert.deepEqual((await get('me', '/v1/library')).body, { songs: [{ song: 'beatsaver:abc', via: 'pick' }] });
  assert.deepEqual((await get(null, '/v1/library')).body, { songs: [] });
  assert.deepEqual(reads, [['picks', 'me']]);
});
