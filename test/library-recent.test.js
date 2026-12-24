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
  const get = (subject, path = '/v1/library/recent', query = {}) => handle({ method: 'GET', path,
    headers: subject ? { authorization: `Bearer ${subject}` } : {}, query: { athleteId: 'other', ...query } });
  const withPartials = subject => get(subject, '/v1/library/recent', { partial: '1' });
  return { reads, get, withPartials };
}

test('Recent rejects guests and admin tokens before reading any history', async () => {
  const { reads, get, withPartials } = library();
  assert.equal((await get()).status, 401);
  assert.equal((await get('admin-token')).status, 401);
  assert.equal((await withPartials()).status, 401);
  assert.equal((await withPartials('admin-token')).status, 401);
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

const at = minute => `2026-12-01T01:0${minute}:00.000Z`;

test('Recent partial=1 interleaves caller stops and finishes without changing plain Recent', async () => {
  const song = { kind: 'song_play', song: 'aerobeat:abc', at: at(1) };
  const finish = { kind: 'song_play', song: 'beatsaver:570', at: at(2) };
  const playlist = { kind: 'playlist_play', playlist: 'daily', at: at(3) };
  const upload = { kind: 'song_play', song: 'upload:upload-abc', at: at(4) };
  const repeat = { ...song, at: at(5) };
  const short = { kind: 'playlist_play', playlist: 'short', at: at(6) };
  const { reads, get, withPartials } = library([
    { ...upload, completed: false, partial: true, durationSec: 75 },
    { ...song, completed: false, durationSec: 60 },
    { ...short, completed: true, partial: false, durationSec: 12 },
    { ...repeat, completed: false, durationSec: 90 },
    { ...finish, completed: true },
    { ...playlist, completed: true, partial: true, durationSec: 60 },
    { ...song, athleteId: 'other', completed: false, durationSec: 90, at: at(7) },
  ].map(e => ({ athleteId: 'me', context: 'workout', score: { points: 5 }, ...e })));
  const result = await withPartials('me');
  assert.equal(result.status, 200);
  assert.equal(result.headers['cache-control'], 'private, no-store');
  assert.deepEqual(result.body, { plays: [short, { ...repeat, partial: true }, { ...upload, partial: true },
    { ...playlist, partial: true }, finish, { ...song, partial: true }] });
  assert.deepEqual(reads, [['recent', 'me', '0']]);
  assert.deepEqual((await get('me')).body, { plays: [short, finish] });
});

test('Recent partial=1 excludes short or untimed stops, starts, failures and non-workout activity', async () => {
  const song = { kind: 'song_play', song: 'beatsaver:570', completed: false };
  const playlist = { kind: 'playlist_play', playlist: 'daily', completed: true, partial: true };
  const { withPartials } = library([
    song, playlist, { ...song, durationSec: 59 }, { ...playlist, durationSec: 59 },
    { ...playlist, completed: false, durationSec: 90 },
    { ...playlist, completed: false, partial: false, durationSec: 90 },
    { ...song, completed: undefined, durationSec: 90 },
    { ...song, loadFailed: true, durationSec: 90 },
    { ...song, context: 'radio', partial: true, durationSec: 90 },
    ...['test', 'preview', 'replay'].map(context => ({ ...song, context, durationSec: 90 })),
    { ...song, song: 'other:abc', durationSec: 90 },
  ].map(e => ({ athleteId: 'me', at: at(1), context: 'workout', ...e })));
  assert.deepEqual((await withPartials('me')).body, { plays: [] });
});

test('Recent partial=1 folds standalone mirrors and retries per run, preferring a finish', async () => {
  const song = 'beatsaver:570';
  const stop = { kind: 'song_play', song, completed: false, durationSec: 80 };
  const mirror = { kind: 'playlist_play', completed: true, partial: true, durationSec: 80 };
  const finish = { ...mirror, partial: false };
  const events = [
    { ...mirror, completionId: 'stop', at: at(5) },
    { ...stop, completionId: 'stop', at: at(1) },
    { ...stop, completionId: 'stop', at: at(4) },
    { ...stop, completionId: 'finished', at: at(2) },
    { ...finish, completionId: 'finished', at: at(3) },
  ].map(e => ({ athleteId: 'me', context: 'workout', playlist: song, ...e }));
  for (const history of [events, [...events].reverse()]) {
    const { withPartials } = library(history);
    assert.deepEqual((await withPartials('me')).body, { plays: [
      { kind: 'song_play', song, at: at(3), standalone: true },
      { kind: 'song_play', song, at: at(1), partial: true, standalone: true },
    ] });
  }
});

test('only opt-in Recent identifies singles, not the same song inside a Daily', async () => {
  for (const song of ['beatsaver:570', 'upload:upload-abc']) {
    const track = { kind: 'song_play', song };
    const daily = { kind: 'playlist_play', playlist: 'daily', at: at(2) };
    const { get, withPartials } = library([
      { ...track, at: at(1) }, daily,
      { ...track, playlist: song, at: at(3) }, // Historical single without completionId.
      ...[59, 60].map((durationSec, i) => ({ ...track, playlist: song, at: at(4 + i),
        completionId: `stop-${i}`, context: 'workout', completed: false, durationSec })),
    ].map(e => ({ athleteId: 'me', completed: true, ...e })));
    const checks = [daily, { ...track, at: at(1) }];
    assert.deepEqual((await get('me')).body.plays, [{ ...track, at: at(3) }, ...checks]);
    assert.deepEqual((await withPartials('me')).body.plays, [
      { ...track, at: at(5), partial: true, standalone: true },
      { ...track, at: at(3), standalone: true }, ...checks,
    ]);
  }
});

test('ordinary Library still returns signed picks and guest catalog, not activity', async () => {
  const { reads, get } = library();
  assert.deepEqual((await get('me', '/v1/library')).body, { songs: [{ song: 'beatsaver:abc', via: 'pick' }] });
  assert.deepEqual((await get(null, '/v1/library')).body, { songs: [] });
  assert.deepEqual(reads, [['picks', 'me']]);
});
