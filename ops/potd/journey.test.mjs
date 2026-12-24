import test from 'node:test';
import assert from 'node:assert/strict';
import { shards } from './shards.mjs';
import { athleteWrite, cached, deferredActivity, playJourney, trialMetadata, verifyFrame } from './journey.mjs';

test('trial selects the exact response ID, never the first matching title or an ambiguous tile', () => {
  const record = (id, mapper) => ({ id, metadata: {
    songName: 'Bells', songAuthorName: 'Artist', levelAuthorName: mapper
  } });
  const docs = [record('56372', 'Other'), record('11cfe', 'Wanted')];
  assert.deepEqual(trialMetadata(docs, '11cfe'), {
    id: '11cfe', song: 'Bells', artist: 'Artist', mapper: 'Wanted'
  });
  assert.throws(() => trialMetadata(docs, 'abcd'), /Missing trial map/);
  assert.throws(() => trialMetadata([...docs, record('abcd', 'Wanted')], '11cfe'), /Ambiguous trial tile/);
});

test('only a current ordinary pick after all package GETs finished is activity', () => {
  const hit = ['start', 200, 'finished'];
  const pick = { provider: 'beatsaver', mapId: 'bb', via: 'playlist' };
  assert.equal(deferredActivity(pick, journey[1], hit), true);
  assert.equal(deferredActivity(pick, journey[0], hit), false);
  assert.equal(deferredActivity({ ...pick, recipe: { musicalVariants: {} } }, journey[1], hit), false);
  assert.equal(cached([...hit, ...hit]), true);
  for (const outcomes of [[], ['start'], ['start', 200], [...hit, 'start'], ['start', 404, 'finished', ...hit], ['start', 202, 'finished']]) {
    assert.equal(deferredActivity(pick, journey[1], outcomes), false);
  }
});

const mapIds = ['aa','bb','cc','dd'];
const playlistId = 'daily-2026-12-10';
const [journey] = shards({ build: 'test', playlists: [{ playlistId, date: '2026-12-10', mapIds }] }, 1)[0];
const empty = () => journey.map(() => ({ samples: [] }));
function frame(i = 0, seconds = 0) {
  const map = mapIds[i], packageId = `pkg-${map}`;
  const events = mapIds.slice(0,i).map((map,index) => ({ map, index, next: mapIds[index+1] ?? null, end: 'completed', ms: (index+1)*10000 }));
  if (i === 4) {
    events.push({ playlist: playlistId, end: 'completed', songs: mapIds.map(map => ({ map, end: 'completed' })) });
    return { events, results: true };
  }
  return { events, ms: i*10000 + seconds*1000, play: {
    index: i, purpose: 'play', playlist: playlistId, map, queue: mapIds, packageId, sourceMap: map, provider: 'beatsaver',
    recipe: { profile: 'selected-v1', mode: 'flow', lane: 'off', knees: false }, fixed: 1, difficulty: 'Easy',
    mode: 'flow', knees: false, authored: null, audio: `${packageId}:audio`, rate: 1, seconds, duration: 10, decodedSeconds: 9, lead: 1
  } };
}

test('rejects malformed shard before touching a page', async () => {
  await assert.rejects(playJourney({ journey: journey.slice(1) }), /four slots/);
  await assert.rejects(playJourney({ journey: journey.slice().reverse() }), /slot/);
  await assert.rejects(playJourney({ journey: journey.map((c,i) => i ? c : { ...c, lane: '90' }) }), /lane/);
});

test('requires four natural finishes and ordered results', () => {
  const tracks = empty();
  for (let i = 0; i < 4; i++) for (let t = 0; t < 10; t++) verifyFrame(journey, tracks, frame(i,t));
  const result = frame(4);
  verifyFrame(journey, tracks, result);
  result.events[4].songs.reverse();
  assert.throws(() => verifyFrame(journey, tracks, result), /results/);
});

test('one-song trial needs a natural finish and cannot enter daily playback', async () => {
  const trial = [{ ...journey[0], playlistId: 'beatsaver:aa@abcd' }];
  await assert.rejects(playJourney({ journey: trial }), /four slots/);
  const tracks = [{ samples: [] }];
  for (let t = 0; t < 10; t++) {
    const f = frame(0, t);
    Object.assign(f.play, { queue: ['aa'], playlist: trial[0].playlistId });
    verifyFrame(trial, tracks, f);
  }
  const song = { ...frame(1).events[0], next: null };
  const result = { playlist: trial[0].playlistId, end: 'completed', songs: [{ map: 'aa', end: 'completed' }] };
  assert.throws(() => verifyFrame(trial, tracks, { events: [song], results: true }), /Early/);
  verifyFrame(trial, tracks, { events: [song, result], results: true });
  song.end = 'stopped';
  assert.throws(() => verifyFrame(trial, tracks, { events: [song, result], results: true }), /transition/);
});

test('rejects wrong selection, source, speed, duration and late start', () => {
  for (const bad of [{ queue: mapIds.slice().reverse() }, { sourceMap: 'ff' }, { map: 'ff' }, { audio: 'stale' },
    { mode: 'boxing' }, { knees: true }, { recipe: {} }, { fixed: 'auto' }, { difficulty: 'Normal' }, { rate: 1.25 },
    { duration: 7 }, { decodedSeconds: NaN }, { seconds: 3 }]) {
    const f = frame(); Object.assign(f.play, bad);
    assert.throws(() => verifyFrame(journey, empty(), f), assert.AssertionError, JSON.stringify(bad));
  }
});

test('rejects clock jumps, skipped songs and false completion', () => {
  const tracks = empty();
  verifyFrame(journey, tracks, frame());
  assert.throws(() => verifyFrame(journey, tracks, { ...frame(0,9), ms: 1000 }), /discontinuity/);
  assert.throws(() => verifyFrame(journey, tracks, frame(1)), /Incomplete/);
  const skip = frame(1); skip.events[0].next = 'cc';
  assert.throws(() => verifyFrame(journey, tracks, skip), /transition/);
  assert.throws(() => verifyFrame(journey, tracks, { events: [], results: true }), /Early/);
});

test('requires the prepared Boxing stance package with lanes and knees off', () => {
  const boxing = journey.map(c => ({ ...c, mode: 'Boxing' }));
  const f = frame();
  f.play.recipe.mode = f.play.mode = 'boxing';
  assert.throws(() => verifyFrame(boxing, empty(), f));
  f.play.authored = { mode: 'boxing', direction: null, packageId: f.play.packageId };
  verifyFrame(boxing, empty(), f);
  f.play.authored.packageId = 'other';
  assert.throws(() => verifyFrame(boxing, empty(), f));
});

test('checks authored Mixed lane selection against active package', () => {
  const mixed = journey.map(c => ({ ...c, mode: 'Mixed', lane: '360', knees: true }));
  const f = frame();
  Object.assign(f.play.recipe, { mode: 'mixed', lane: '360', knees: true });
  f.play.knees = true;
  f.play.authored = { mode: 'mixed', direction: 'full-circle', packageId: f.play.packageId };
  verifyFrame(mixed, empty(), f);
  f.play.authored.packageId = 'other';
  assert.throws(() => verifyFrame(mixed, empty(), f));
});

test('live athlete runs may write only their own scheduled picks and play history', () => {
  const api = 'https://api.aerobeat-workouts.com';
  const allowed = (path, body, method = 'POST', origin = api) => athleteWrite(method, origin + path, body, journey);
  const pick = { provider: 'beatsaver', mapId: 'BB', via: 'daily' };
  assert(allowed('/v1/picks', pick));
  assert(allowed('/v1/picks', { ...pick, recipe: { musicalVariants: {} } }));
  assert(allowed('/v1/activity', { kind: 'playlist_play', playlist: playlistId }));
  assert(allowed('/v1/activity', { kind: 'song_play', song: 'beatsaver:aa', playlist: playlistId }));
  assert(allowed('/v1/activity', { kind: 'song_play', song: 'beatsaver:aa' }));
  for (const [path, body, method, origin] of [
    ['/v1/activity', { kind: 'song_play', song: 'beatsaver:aa', playlist: 'other' }], ['/v1/activity', { kind: 'playlist_play' }],
    ['/v1/picks', { ...pick, mapId: 'ff' }], ['/v1/picks', { ...pick, provider: 'youtube' }], ['/v1/picks', null],
    ['/v1/picks', pick, 'DELETE'], ['/v1/picks', pick, 'POST', 'https://example.com'],
    ['/v1/requests', pick], ['/v1/checkout', pick], ['/v1/captures', pick], ['/v1/me', pick, 'DELETE'],
    ['/v1/activity', { kind: 'playlist_play', playlist: 'other' }],
    ['/v1/activity', { kind: 'song_play', song: 'beatsaver:ff', playlist: playlistId }]
  ]) assert.equal(allowed(path, body, method, origin), false, path);
});
