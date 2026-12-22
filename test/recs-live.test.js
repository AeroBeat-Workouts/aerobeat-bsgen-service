import test from 'node:test';
import assert from 'node:assert/strict';
import { liveWorkout } from '../src/domain/recs-live.js';

const ranked = Array.from({ length: 30 }, (_, i) => {
  const mapId = (i + 1).toString(16);
  return { id: `beatsaver:${mapId}`, score: 30 - i, reason: 'popular', song: {
    provider: 'beatsaver', mapId, sourceVersionHash: 'a'.repeat(40), artistKeys: [mapId], genres: [],
    title: mapId, artist: mapId, nps: i < 12 ? 2 : 3, npsDifficulty: 'Expert', seconds: 300,
  } };
});
const ranking = { ranked, basis: 'popular-fallback' };
const setup = () => ({
  pipeline: { isTakenDown: async () => false },
  fetchSongInfo: async id => ({ ...ranked.find(r => r.id === id).song, available: true, nsfw: false, explicit: false }),
  chartReadiness: async () => ({ ready: true }), activity: { putSongInfo: async () => {} },
});

test('two parallel waves, neither valid alone, combine without extra probes', async () => {
  const deps = setup(), calls = [];
  const fetch = deps.fetchSongInfo;
  deps.fetchSongInfo = async id => {
    calls.push(id);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok([12, 24].includes(calls.length));
    return fetch(id);
  };
  const { workout } = await liveWorkout(ranking, deps);
  assert.equal(calls.length, 24);
  assert.equal(new Set(calls).size, 24);
  // Adding a third high-ranked warmup raises the mean score of the combined mix.
  assert.deepEqual(workout.songs.map(s => s.nps), [2, 2, 3, 2]);
});

test('no third wave for missing generated charts or timed-out provider', async () => {
  const deps = setup();
  let calls = 0;
  deps.chartReadiness = async () => { calls++; return { ready: false, beatsaverDifficulties: ['Expert'] }; };
  assert.equal((await liveWorkout(ranking, deps)).state, 'insufficient_catalog');
  assert.equal(calls, 24);
  calls = 0;
  deps.fetchSongInfo = async () => { calls++; return new Promise(() => {}); };
  assert.equal((await liveWorkout(ranking, deps, 10)).state, 'insufficient_catalog');
  assert.equal(calls, 12);
});
