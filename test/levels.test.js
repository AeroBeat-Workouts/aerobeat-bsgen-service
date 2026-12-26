import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEvent } from '../src/domain/activity.js';
import { levelThreshold, levelForPoints, lifetimeProgress } from '../src/domain/levels.js';

// Frozen independently with exact rational arithmetic and nearest-even rounding.
const thresholds = [
  0, 354615, 709230, 1063845, 1418460, 1773075, 2127690, 2482305, 2836920, 3191535,
  3555475, 3938065, 4339306, 4759196, 5197737, 5654927, 6130768, 6625259, 7138400, 7670191,
  8220632, 8789724, 9377465, 9983857, 10608899, 11252591, 11914933, 12595925, 13295567, 14013859,
  14750802, 15506395, 16280637, 17073530, 17885073, 18715266, 19564110, 20431603, 21317746, 22222540,
  23145984, 24088078, 25048822, 26028216, 27026260, 28042954, 29078299, 30132293, 31204938, 32296233,
  33406178, 34534773, 35682018, 36847913, 38032459, 39235654, 40457500, 41697996, 42957142, 44234938,
  45531384, 46846480, 48180227, 49532623, 50903670, 52293367, 53701714, 55128711, 56574358, 58038655,
  59521602, 61023200, 62543448, 64082345, 65639893, 67216091, 68810939, 70424438, 72056586, 73707384,
  75376833, 77064932, 78771681, 80497080, 82241129, 84003828, 85785177, 87585177, 89403826, 91241126,
  93097076, 94971676, 96864926, 98776826, 100707377, 102656577, 104624428, 106610928, 108616079, 110639880,
];

test('all 100 boundaries and one point below each', () => {
  assert.equal(thresholds.length, 100);
  thresholds.forEach((points, index) => {
    assert.equal(levelThreshold(index + 1), points);
    assert.equal(levelForPoints(points), index + 1);
    assert.equal(levelForPoints(points - 1), Math.max(1, index));
  });
});

function play(day, points, completionId) {
  return normalizeEvent({ kind: 'song_play', song: 'beatsaver:123', completed: true,
    completionId, score: { points } }, 'athlete', () => Date.UTC(2026, 0, day));
}

test('empty or ineligible history earns nothing; invalid scores do not consume retries', () => {
  const empty = { points: 0, level: 1, earnedAt: {} };
  assert.deepEqual(lifetimeProgress([]), empty);
  const song = play(1, 123, 'run');
  const ignored = [
    { ...song, kind: 'playlist_play' }, { ...song, kind: 'capture' },
    { ...song, completed: false }, { ...song, completed: undefined }, { ...song, partial: true },
    { ...song, score: undefined },
    ...[undefined, null, '123', NaN, Infinity, -1, 1e9 + 1].map(points => ({ ...song, score: { points } })),
  ];
  assert.deepEqual(lifetimeProgress(ignored), empty);
  assert.deepEqual(lifetimeProgress([...ignored, play(2, 123, 'run')]), { ...empty, points: 123 });
});

test('legacy event identity and completion IDs distinguish repeated songs from retries', () => {
  const legacy = { ...play(1, 100), id: 'run' };
  const events = [legacy, { ...legacy }, play(2, 200), play(3, 300, 'run'), play(4, 400, 'other')];
  assert.deepEqual(lifetimeProgress(events), { points: 1000, level: 1, earnedAt: {} });
});

test('earliest valid completion wins, milestones retain first crossing, points continue past cap', () => {
  const first = play(1, 3191535, 'one');
  const second = play(2, 32296233 - 3191535, 'two');
  const third = play(3, 110639880 - 32296233, 'three');
  const events = Object.freeze([play(5, 1, 'four'), play(4, 999, 'one'), third, second, first]);
  assert.deepEqual(lifetimeProgress(events), {
    points: 110639881, level: 100,
    earnedAt: { 10: first.at, 25: second.at, 50: second.at, 75: third.at, 100: third.at },
  });
});
