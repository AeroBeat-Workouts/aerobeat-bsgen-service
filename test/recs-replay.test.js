import test from 'node:test';
import assert from 'node:assert/strict';
import { replayRecommendations } from '../src/domain/recs-replay.js';

const day = 86_400_000, endMs = Date.parse('2026-12-22T00:00:00Z');
const iso = days => new Date(endMs - days * day).toISOString();
const hash = 'a'.repeat(40);
const catalog = Array.from({ length: 30 }, (_, i) => ({ provider: 'beatsaver', mapId: (i + 1).toString(16).padStart(2, '0'),
  sourceVersionHash: hash, packageBlobKey: 'chart', difficulties: ['Expert'] }));
const songInfo = new Map(catalog.map(({ mapId }, i) => [`beatsaver:${mapId}`, {
  title: `Track ${i}`, artist: i >= 28 ? 'rare artist' : `artist ${i}`, tags: [], available: true, explicit: false, nsfw: false,
  seconds: 310, nps: 2 + i % 2, npsDifficulty: 'Expert', sourceVersionHash: hash, beatSaverDownloads: 30 - i,
}]));
const play = (song, days, extra) => ({ athleteId: 'private-id', at: iso(days), kind: 'song_play', song: `beatsaver:${song}`, completed: true, ...extra });
const replay = (events, extra) => replayRecommendations({ catalog, songInfo, endMs, events, ...extra });

test('training ends before day 24; repeats, test accounts and out-of-window events cannot inflate lift', () => {
  const result = replay([play('1d', 30), play('1E', 7), play('1e', 2), play('1d', 1),
    play('1', 0), play('2', 1, { testAccount: true }), play('3', 2, { completed: false }), play('1e', 31)]);
  assert.equal(result.athletes, 1);
  assert.equal(result.completions, 3);
  assert.equal(result.newSongs, 1);
  assert.equal(result.v2.newHits, 1);
  assert.equal(result.popularity.newHits, 0);
  assert.equal(result.v1.newHits, 0);
  assert.equal(result.v2.insufficientRate, 0);
  assert.equal(result.verdict, 'not enough data');
  assert.doesNotMatch(JSON.stringify(result), /private-id|beatsaver|rare artist/);
});

test('test-only plays and later playlist changes cannot enter the training profile', () => {
  const events = [play('1e', 7)];
  const row = { athlete: 'private-id', song: 'beatsaver:1d', at: iso(7) };
  const cold = replay(events);
  assert.equal(cold.v2.newHits, 0);
  assert.deepEqual(replay(events, { picks: [row], saves: [row] }), cold);
  const pick = { athleteId: 'private-id', song: row.song, via: 'pick', addedAt: iso(8) };
  assert.equal(replay(events, { picks: [pick] }).v2.newHits, 1);
  assert.deepEqual(replay(events, { picks: [{ ...pick, addedAt: iso(6) }] }), cold);
  assert.throws(() => replay(events, { saves: [{ song: row.song, at: iso(8) }] }), /owner/);
  for (const field of ['picks', 'saves']) {
    assert.equal(replay(events, { [field]: [{ ...row, at: iso(8) }] }).v2.newHits, 1);
  }
});
