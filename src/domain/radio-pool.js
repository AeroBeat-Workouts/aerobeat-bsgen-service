import { createHash } from 'node:crypto';
import { normalizeArtistKey } from './recs-artists.js';
import { orderRadioSlots } from './radio-order.js';

const HOUR = 3600;
const MIN_ON_AIR_SONGS = 1;
const length = songs => songs.reduce((sum, song) => sum + song.durationSec, 0);
const tagKey = tag => tag.toLowerCase().replace(/[^a-z0-9]/g, '');

// The snapshot has already applied the public/version/rating checks. Ready contains
// only non-removed, complete variant families with measured package durations.
export function buildStation({ station, date, snapshot, ready, previous = [], released = new Set() }) {
  const seeds = new Set((station.seeds ?? []).map(normalizeArtistKey));
  const similar = new Set([...seeds].flatMap(key => snapshot.artists[key]?.similar ?? []));
  const primary = [], fallback = [];
  for (const [id, song] of Object.entries(snapshot.songs)) {
    const family = ready.get(id);
    if (!family || family.versionHash !== song.sourceVersionHash || !Number.isFinite(family.durationSec)
      || family.durationSec <= 0 || !Number.isFinite(song.nps) || song.nps < station.minNps
      || (station.maxNps !== null && song.nps > station.maxNps)) continue;
    if (station.decade && (!Number.isInteger(family.year) || family.year < station.decade || family.year >= station.decade + 10)) continue;
    const tags = new Set([...song.tags, ...song.genres].map(tagKey));
    const matches = station.include.filter(tag => tags.has(tag)).length;
    const main = !station.include.length || matches > 0;
    if (!main && !station.fallback?.some(tag => tags.has(tag))) continue;
    const affinity = song.artistKeys.some(key => seeds.has(key) || similar.has(key));
    (main ? primary : fallback).push({ ...song, ...family, id, score: matches + Number(affinity) + song.popularity });
  }
  const candidates = length(primary) < 3 * HOUR ? primary.concat(fallback) : primary;
  const eligibleSec = length(candidates);
  if (candidates.length < MIN_ON_AIR_SONGS) return { eligibleSec, poolSec: 0, slots: [] };
  const ranked = candidates.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const yesterday = new Set(previous.filter(slot => slot.source === 'pool').map(slot => `${slot.provider}:${slot.mapId}`));
  const pool = [], used = new Set();
  let poolSec = 0;
  function add(songs, target) {
    for (const song of songs) {
      if (poolSec >= target) break;
      if (used.has(song.id)) continue;
      pool.push(song); used.add(song.id); poolSec += song.durationSec;
    }
  }
  // Preserve the strongest two thirds; rotate the remainder among top challengers.
  add(ranked, 4 * HOUR * 2 / 3);
  const fresh = ranked.filter(s => !used.has(s.id) && !yesterday.has(s.id)).slice(0, pool.length * 2);
  const tie = new Map(fresh.map(s => [s.id, createHash('sha256').update(`${station.id}:${date}:${s.id}`).digest().readUInt32BE()]));
  add(fresh.sort((a, b) => tie.get(a.id) - tie.get(b.id)), 4 * HOUR);
  add(ranked, 4 * HOUR);
  const potd = station.potd ? ranked.filter(song => released.has(song.id)) : [];
  return { eligibleSec, poolSec, slots: orderRadioSlots({ stationId: station.id, date, pool, potd }) };
}
