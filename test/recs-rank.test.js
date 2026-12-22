import test from 'node:test';
import assert from 'node:assert/strict';
import { rankSongs, nextWave } from '../src/domain/recs-rank.js';
import { recsPersonas } from './fixtures/recs-personas.js';

test('synthetic histories use real ranking signals and expose missing seeds', () => {
  const snapshot = fixture();
  assert.equal(recsPersonas(snapshot, nowMs).filter(p => p.gap).length, 5);
  for (const [i, song] of Object.values(snapshot.songs).entries()) {
    song.styles = [i < 10 ? 'fitness' : 'accuracy'];
    song.nps = i < 15 ? 2 : 4;
    if (i >= 20) song.npsDifficulty = 'Hard';
    if (i >= 30) song.tags = ['synthwave'];
  }
  const players = recsPersonas(snapshot, nowMs);
  assert.equal(players.length, 6);
  for (const player of players) {
    assert.ok(!player.gap);
    const result = rankSongs({ snapshot, nowMs, ...player });
    assert.equal(result.basis, player.name === 'cold-start' ? 'popular-fallback' : 'taste');
    assert.equal(nextWave(result).length, 12);
  }
  const favorite = players.find(p => p.name === 'favorite-tag');
  const seeds = new Set([...favorite.events, ...favorite.picks, ...favorite.saves].map(r => r.song));
  const target = Object.keys(snapshot.songs).find(k => !seeds.has(k) && snapshot.songs[k].tags.includes('synthwave'));
  const score = () => rankSongs({ snapshot, nowMs, ...favorite }).ranked.find(r => r.id === target).score;
  const tagged = score();
  snapshot.songs[target].tags = [];
  assert.ok(Math.abs(tagged - score() - 1) < 1e-9);
});
import { buildRecsSnapshot } from '../src/domain/recs-snapshot.js';

const date = '2026-12-22', at = date + 'T12:00:00Z', nowMs = Date.parse(at);
const id = n => 'beatsaver:' + n.toString(16);
function fixture() {
  const catalog = [], songInfo = new Map();
  for (let i = 1; i <= 40; i++) {
    const sourceVersionHash = i.toString(16).padStart(40, '0');
    catalog.push({ provider: 'beatsaver', mapId: i.toString(16), sourceVersionHash, packageBlobKey: 'path', difficulties: ['Expert'] });
    songInfo.set(id(i), { artist: i === 2 ? 'Band 1' : `Band ${i}`, title: `Track ${i}`, sourceVersionHash,
      available: true, nsfw: false, tags: i < 4 ? ['rock'] : ['pop'], seconds: 300, nps: 4, npsDifficulty: 'Expert', beatSaverPlays: i * 100 });
  }
  return buildRecsSnapshot({ date, builtAt: at, catalog, songInfo });
}
const event = { kind: 'song_play', completed: true, at, song: id(1), id: 'once' };

test('score entire catalog, retain excluded taste, penalize recent plays, favor unplayed similar artists', () => {
  const snapshot = fixture();
  snapshot.songs[id(4)].nps = 7;
  const result = rankSongs({ snapshot, events: [event], nowMs });
  assert.equal(result.ranked.length, 39);
  assert.equal(result.ranked[0].id, id(2));
  assert.equal(result.ranked[0].reason, 'favorite artist');
  assert.equal(result.ranked[0].discovery, false);
  const other = result.ranked.find(r => r.id === id(3));
  assert.equal(other.discovery, true);
  assert.match(other.reason, /^similar to /);
  const excluded = new Set([id(1)]);
  assert.deepEqual(rankSongs({ snapshot, events: [event], nowMs, excluded }).ranked, result.ranked.filter(r => r.id !== event.song));
});

test('only dated signals count; duplicate retries, partial plays and future records do not leak in', () => {
  const snapshot = fixture(), pick = { song: id(40), at };
  const input = { snapshot, nowMs, picks: [pick], saves: [pick], events: [event] };
  const result = rankSongs(input);
  const dirty = rankSongs({ ...input, events: [event, event, { ...event, id: 'x', completed: false },
    { ...event, id: 'y', at: '2026-12-23T12:00:00Z' }], picks: [pick, pick, { song: id(30), at: '2026-09-01T12:00:00Z' }] });
  assert.deepEqual(dirty, result);
  const score = opts => rankSongs(opts).ranked.find(r => r.id === id(40)).score;
  assert.ok(score(input) > score({ ...input, saves: [] }));
  assert.equal(score({ ...input, picks: [] }), score({ ...input, saves: [] }));
  assert.equal(rankSongs({ snapshot, nowMs, saves: [{ ...pick, at: '2026-12-23T00:00:00Z' }] }).basis, 'popular-fallback');
});

test('cold start spans genres; waves reserve discoveries, deduplicate collaborators and never recheck IDs', () => {
  const snapshot = fixture(), cold = rankSongs({ snapshot, nowMs });
  assert.equal(cold.ranked[0].id, id(40));
  assert.ok(nextWave(cold).some(row => row.song.genres.includes('rock')));
  const { ranked } = cold;
  ranked[1].song.artistKeys.push(ranked[0].song.artistKeys[0]);
  for (const row of ranked.slice(25, 28)) row.discovery = true;
  const input = { ranked, basis: 'taste' }, first = nextWave(input);
  assert.equal(first.length, 12);
  assert.ok(!first.includes(ranked[1]));
  assert.deepEqual(first.slice(9), ranked.slice(25, 28));
  const second = nextWave(input, new Set(first.map(row => row.id)));
  assert.equal(second.length, 12);
  assert.ok(second.every(row => !first.includes(row)));
});
