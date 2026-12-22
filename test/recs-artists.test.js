import test from 'node:test';
import assert from 'node:assert/strict';
import { artistKeys, indexArtists, normalizeArtistKey } from '../src/domain/recs-artists.js';

test('credits preserve order, combine spelling variants and retain punctuation inside names', () => {
  assert.equal(normalizeArtistKey('  ＡＣ/DC\t LIVE '), 'ac/dc live');
  assert.deepEqual(artistKeys('A & B feat. a x C'), ['a', 'b', 'c']);
  assert.deepEqual(artistKeys('R&B (Ft. DJ  One)'), ['r&b', 'dj one']);
  assert.deepEqual(artistKeys(null), []);
});

test('deduplicate aliases and infer only missing genres from explicit votes', () => {
  const songs = {
    d: { artist: 'A', tags: ['Rock', 'rock'] },
    c: { artist: 'a', tags: ['hiphop', 'Hip Hop & Rap', 'Dance Style', 'New Tag'] },
    b: { artist: 'A', tags: ['Hip-Hop'] },
    a: { artist: 'A & B', tags: ['Tech'] },
    e: { artist: 'B' },
  };
  const { artists, genres } = indexArtists(songs);
  assert.deepEqual(songs.c.tags, ['hip-hop', 'dance-style', 'new-tag']);
  assert.deepEqual(songs.c.styles, ['dance-style']);
  assert.deepEqual(songs.a.artistKeys, ['a', 'b']);
  assert.deepEqual(songs.a.genres, ['hip-hop']);
  assert.deepEqual(songs.e.genres, []);
  assert.deepEqual(artists.a, { genres: ['hip-hop', 'rock'], similar: ['b'], songs: ['a', 'b', 'c', 'd'] });
  assert.deepEqual(artists.b, { genres: [], similar: ['a'], songs: ['a', 'e'] });
  assert.deepEqual(genres, { 'hip-hop': ['a', 'b', 'c'], rock: ['d'] });
});

test('collaborators precede profile overlap; unrelated or unknown tags do not link artists', () => {
  const songs = {
    a: { artist: 'Lead', tags: ['Pop', 'Speed', 'unknown'] },
    b: { artist: 'Lead feat. Guest' },
    c: { artist: 'Alpha', tags: ['speed'] },
    d: { artist: 'Beta', tags: ['pop'] },
    e: { artist: 'Twin', tags: ['pop', 'speed'] },
    f: { artist: 'Other', tags: ['unknown'] },
  };
  const { artists } = indexArtists(songs);
  assert.deepEqual(artists.lead.similar, ['guest', 'twin', 'alpha', 'beta']);
  assert.deepEqual(artists.guest.similar, ['lead']);
  assert.deepEqual(artists.other.similar, []);
});

test('9,700 songs with identical profiles have deterministic top 20 without self matches', () => {
  const names = Array.from({ length: 9700 }, (_, i) => `artist${String(i).padStart(4, '0')}`);
  const songs = Object.fromEntries(names.map(artist => [artist, { artist, tags: ['Pop'] }]).reverse());
  const { artists, genres } = indexArtists(songs);
  assert.deepEqual(genres.pop, names);
  assert.deepEqual(artists.artist0000.similar, names.slice(1, 21));
  assert.deepEqual(artists.artist9699.similar, names.slice(0, 20));
});
