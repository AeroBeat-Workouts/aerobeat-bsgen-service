import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRecsSnapshot, catalogVersions, completedAthleteCounts, measureRecsCoverage } from '../src/domain/recs-snapshot.js';

const date = '2026-12-22', builtAt = `${date}T05:00:00.000Z`;
const chart = { provider: 'beatsaver', mapId: 'A', sourceVersionHash: 'a'.repeat(40), packageBlobKey: 'private-key', difficulties: ['Expert'] };
const info = { title: 'Song', artist: 'A feat. B', tags: ['hiphop'], sourceVersionHash: 'A'.repeat(40), available: true, explicit: false, nsfw: false,
  nps: 3, npsDifficulty: 'Expert', seconds: 230, beatSaverPlays: 0, privateField: 'hidden' };

test('allow unrated songs without overriding explicit, legacy or availability exclusions', () => {
  const { nsfw, explicit, ...legacy } = info;
  const unknown = { ...legacy, explicit: 'unknown' };
  const rows = [unknown, legacy, { ...legacy, nsfw: false },
    { ...info, explicit: true }, { ...unknown, nsfw: true }, { ...unknown, available: false }];
  const catalog = rows.map((_, i) => ({ ...chart, mapId: String(i) }));
  const songInfo = new Map(rows.map((row, i) => [`beatsaver:${i}`, row]));
  const { matched, coverage } = measureRecsCoverage(catalogVersions(catalog), songInfo);
  assert.deepEqual([...matched.keys()], ['beatsaver:0', 'beatsaver:1', 'beatsaver:2']);
  assert.equal(coverage.excluded, 3);
  assert.equal(unknown.explicit, 'unknown');
});

test('join on current base version only and distinguish coverage gaps', () => {
  const catalog = [chart, chart, { ...chart, sourceVersionHash: 'b'.repeat(40) },
    ...['b','c','d','e'].map(mapId => ({ ...chart, mapId })),
    { ...chart, mapId: 'f', recipe: { musicalVariants: true } }, { ...chart, provider: 'upload' },
    { ...chart, mapId: '10', sourceVersionHash: null, inputDigest: chart.sourceVersionHash },
    { ...chart, mapId: '11', difficulties: [] }, { ...chart, mapId: '12', packageBlobKey: '' }];
  const songInfo = new Map([['beatsaver:a', { ...info, npsDifficulty: 'ExpertPlus' }], ['beatsaver:c', { ...info, nps: null }],
    ['beatsaver:d', { ...info, sourceVersionHash: 'b'.repeat(40) }], ['beatsaver:e', { ...info, nsfw: true }]]);
  assert.deepEqual(measureRecsCoverage(catalogVersions(catalog), songInfo).coverage,
    { maps: 6, versions: 6, unversioned: 1, absent: 1, incomplete: 1, mismatched: 1, excluded: 1, matched: 1 });
  const snapshot = buildRecsSnapshot({ date, builtAt, catalog, songInfo });
  assert.deepEqual(Object.keys(snapshot.songs), ['beatsaver:a']);
  assert.equal(snapshot.songs['beatsaver:a'].sourceVersionHash, chart.sourceVersionHash);
  assert.equal(snapshot.songs['beatsaver:a'].npsDifficulty, 'ExpertPlus');
  assert.equal(snapshot.songs['beatsaver:a'].athletes, 0);
  assert.deepEqual(snapshot.artists.a.similar, ['b']);
  assert.deepEqual(snapshot.genres['hip-hop'], ['beatsaver:a']);
  assert.deepEqual(info.tags, ['hiphop']);
});

test('unique completed non-test players only; no private fields and no invented provider counts', () => {
  const play = { kind: 'song_play', completed: true, song: 'beatsaver:A', athleteId: 'private-id' };
  const athleteCounts = completedAthleteCounts([play, { ...play, song: 'beatsaver:a' },
    ...[{ completed: false }, { testAccount: true }, { testAccount: 'AB-Test-Discovery-1' }, { kind: 'playlist_play' }]
      .map((fields, i) => ({ ...play, athleteId: `private-${i}`, ...fields }))]);
  assert.deepEqual([...athleteCounts], [['beatsaver:a', 1]]);
  const snapshot = buildRecsSnapshot({ date, builtAt, catalog: [chart, { ...chart, mapId: 'b' }], athleteCounts,
    songInfo: new Map([['beatsaver:a', info], ['beatsaver:b', { ...info, beatSaverPlays: 1000, beatSaverDownloads: 3000 }]]) });
  assert.doesNotMatch(JSON.stringify(snapshot), /private|hidden|athleteId|song_play/);
  const a = snapshot.songs['beatsaver:a'], b = snapshot.songs['beatsaver:b'];
  assert.equal(a.beatSaverPlays, 0);
  assert.ok(!('beatSaverDownloads' in a));
  assert.ok(a.popularity > 0 && a.popularity < b.popularity && b.popularity <= 1);
});
