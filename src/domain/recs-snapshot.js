import { BEATSAVER_MAP_ID, canonicalSongKey, isTestAccount } from './activity.js';
import { allowsForYouRating } from './for-you-safety.js';
import { indexArtists } from './recs-artists.js';
export { artistKeys, normalizeArtistKey } from './recs-artists.js';

const validHash = value => typeof value === 'string' && /^[0-9a-f]{40}$/i.test(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
const text = value => typeof value === 'string' && value.trim().length > 0;

// Keep every base version: conversion order does not identify BeatSaver's current version.
export function catalogVersions(catalog) {
  const versions = new Map();
  for (const row of catalog) {
    if (row.provider !== 'beatsaver' || !text(row.mapId) || !BEATSAVER_MAP_ID.test(row.mapId)
      || !text(row.packageBlobKey)
      || !Array.isArray(row.difficulties) || !row.difficulties.length || row.recipe?.musicalVariants) continue;
    const id = `beatsaver:${row.mapId.toLowerCase()}`;
    if (!versions.has(id)) versions.set(id, new Set());
    // An empty set means base charts exist but none has a usable version hash.
    if (validHash(row.sourceVersionHash)) versions.get(id).add(row.sourceVersionHash.toLowerCase());
  }
  return versions;
}

// The caller supplies the window (30 days nightly; training period only for replay).
export function completedAthleteCounts(events) {
  const players = new Map();
  for (const event of events) {
    if (event.kind !== 'song_play' || event.completed !== true || isTestAccount(event)
      || !text(event.athleteId) || !text(event.song) || !event.song.startsWith('beatsaver:')) continue;
    const id = canonicalSongKey(event.song);
    if (!players.has(id)) players.set(id, new Set());
    players.get(id).add(event.athleteId);
  }
  return new Map([...players].map(([id, set]) => [id, set.size]));
}

// Each signal reaches half strength at its scale. A single play cannot dominate a sparse catalog.
function popularity({ athletes, beatSaverPlays, beatSaverDownloads }) {
  const smooth = (n, scale) => n / (n + scale);
  let score = 2 * smooth(athletes, 10), weight = 2;
  for (const [n, scale] of [[beatSaverPlays, 1000], [beatSaverDownloads, 1000]]) {
    if (count(n)) { score += smooth(n, scale); weight++; }
  }
  return score / weight;
}

export function measureRecsCoverage(versions, songInfo) {
  const coverage = { maps: versions.size, versions: 0, unversioned: 0, absent: 0, incomplete: 0, mismatched: 0, excluded: 0, matched: 0 };
  const matched = new Map();
  for (const [id, hashes] of versions) {
    coverage.versions += hashes.size;
    const info = songInfo.get(id);
    if (!hashes.size) coverage.unversioned++;
    else if (!info) coverage.absent++;
    else if (!validHash(info.sourceVersionHash)) coverage.incomplete++;
    else if (!hashes.has(info.sourceVersionHash.toLowerCase())) coverage.mismatched++;
    else if (!allowsForYouRating(info) || info.available === false) coverage.excluded++;
    else if (info.available !== true || !text(info.artist) || !text(info.title)
      || !Array.isArray(info.tags) || !info.tags.every(text)
      || !Number.isFinite(info.seconds) || info.seconds <= 0 || !Number.isFinite(info.nps) || info.nps < 0
      || !['Hard', 'Expert', 'ExpertPlus'].includes(info.npsDifficulty)) coverage.incomplete++;
    else { matched.set(id, info); coverage.matched++; }
  }
  return { coverage, matched };
}

export function buildRecsSnapshot({ date, builtAt, catalog, songInfo, athleteCounts = new Map() }) {
  const { matched } = measureRecsCoverage(catalogVersions(catalog), songInfo);
  return snapshotFromMatches({ date, builtAt, matched, athleteCounts });
}

export function snapshotFromMatches({ date, builtAt, matched, athleteCounts }) {
  const songs = {};
  for (const id of [...matched.keys()].sort()) {
    const info = matched.get(id);
    const athletes = athleteCounts.get(id) ?? 0;
    if (!count(athletes)) throw new TypeError('Expected an aggregate athlete count');
    const song = { provider: 'beatsaver', mapId: id.slice(10), sourceVersionHash: info.sourceVersionHash.toLowerCase(),
      title: info.title, artist: info.artist, tags: [...info.tags], seconds: info.seconds,
      nps: info.nps, npsDifficulty: info.npsDifficulty, athletes };
    for (const key of ['beatSaverPlays', 'beatSaverDownloads']) if (count(info[key])) song[key] = info[key];
    songs[id] = { ...song, popularity: popularity(song) };
  }
  const { artists, genres } = indexArtists(songs);
  return { schemaVersion: 1, date, builtAt, songs, artists, genres };
}
