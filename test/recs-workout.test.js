import test from 'node:test';
import assert from 'node:assert/strict';
import { composeRankedWorkout } from '../src/domain/for-you-workout.js';

function candidate(mapId, nps, score, discovery = false, genres = ['pop']) {
  return { id: `beatsaver:${mapId}`, score, discovery, reason: 'genre', song: {
    provider: 'beatsaver', mapId, title: mapId, artist: mapId, artistKeys: [mapId], genres,
    seconds: 310, nps, npsDifficulty: 'Expert', popularity: 0.5,
  } };
}

test('best feasible discovery wins without leaking snapshot data', () => {
  const ranked = [candidate('a', 2, 5), candidate('b', 3, 4), candidate('c', 2, 3),
    candidate('d', 6, 9, true), candidate('e', 2, 1, true), candidate('f', 2, 0, true)];
  const { workout } = composeRankedWorkout({ ranked, basis: 'taste' });
  assert.equal(workout.algorithmVersion, 'for-you-v2');
  assert.deepEqual(workout.songs.map(s => s.mapId), ['a', 'b', 'e']);
  assert.ok(workout.songs.every(s => s.reason === 'genre' && !('popularity' in s)));
});

test('collaborators cannot repeat across waves; cold start prefers genre spread', () => {
  const ranked = [candidate('a', 2, 5), candidate('b', 3, 4), candidate('c', 2, 3)];
  ranked[2].song.artistKeys.push('a');
  const build = () => composeRankedWorkout({ ranked, basis: 'popular-fallback' });
  assert.equal(build().state, 'insufficient_catalog');
  ranked[2].song.artistKeys.pop();
  ranked.push(candidate('d', 2, 0, false, ['rock']));
  assert.ok(build().workout.songs.some(s => s.mapId === 'd'));
});
