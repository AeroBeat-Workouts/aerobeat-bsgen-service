import { createHash } from 'node:crypto';

const DAY = 86_400;
const GAP = 10;

/** Order already-qualified songs; eligibility and the minimum pool size belong to selection. */
export function orderRadioSlots({ stationId, date, pool, potd = [] }) {
  if (!pool.length) return [];
  const key = song => `${song.provider}:${song.mapId.toLowerCase()}`;
  const daily = new Set(potd.map(key));
  const regular = new Map(pool.map(song => [key(song), song]));
  const songs = [...new Map([...potd.map(song => [key(song), song]), ...regular]).values()];
  const cooldown = [...regular.values()].reduce((sum, song) => sum + song.durationSec, 0) / 4;
  const ranked = [...regular.values()].sort((a, b) => a.nps - b.nps);
  const middle = ranked[Math.floor(ranked.length / 2)].nps;
  const tracks = songs.map(song => ({
    song, artist: song.artist.trim().toLowerCase(), hard: song.nps >= middle,
    regular: regular.has(key(song)), daily: daily.has(key(song)),
    tie: createHash('sha256').update(JSON.stringify([stationId, date, key(song)])).digest().readUInt32BE(),
  }));

  // A tight artist mix can trap a song-first shuffle. Retry with a round-robin
  // artist rotation, then favor longer songs to let scarce tracks cool down.
  const strategies = ['alternate', 'rotate', 'long'];
  // An optional feature must never knock a viable pool off air.
  const attempts = strategies.map(strategy => ({ strategy, mix: true }));
  if (daily.size) attempts.push(...strategies.map(strategy => ({ strategy, mix: false })));
  // Only relax spacing if every strict rotation fails to fill the day.
  attempts.push({ strategy: 'relaxed', mix: true });
  for (const { strategy, mix } of attempts) {
    const slots = [];
    const lastArtist = new Map();
    const lastSong = new Map();
    let startSec = 0;
    let lastDailyHour = -1;
    let previousHard;
    while (startSec < DAY) {
      const hour = Math.floor(startSec / 3600);
      const choices = [];
      for (const track of tracks) {
        const artistAt = lastArtist.get(track.artist) ?? -Infinity;
        const songAt = lastSong.get(track) ?? -Infinity;
        const feature = mix && track.daily && hour !== lastDailyHour;
        if (!feature && !track.regular) continue;
        const penalty = startSec - songAt < cooldown ? 2 : slots.length - artistAt <= 5 ? 1 : 0;
        if (penalty && strategy !== 'relaxed') continue;
        choices.push({ track, feature, artistAt, songAt, penalty, same: track.hard === previousHard });
      }
      if (!choices.length) break;
      choices.sort((a, b) => a.penalty - b.penalty
        || (strategy === 'relaxed' && (a.artistAt - b.artistAt || a.songAt - b.songAt))
        || Number(b.feature) - Number(a.feature)
        || (strategy !== 'alternate' && a.artistAt - b.artistAt)
        || (strategy === 'long' && b.track.song.durationSec - a.track.song.durationSec)
        || Number(a.same) - Number(b.same)
        || a.songAt - b.songAt || a.track.tie - b.track.tie);
      const { track, feature } = choices[0];
      const { provider, mapId, versionHash, title, artist, cover, durationSec } = track.song;
      const endSec = startSec + durationSec;
      if (endSec + GAP > DAY) return slots;
      if (feature) lastDailyHour = hour;
      lastSong.set(track, startSec);
      lastArtist.set(track.artist, slots.length);
      previousHard = track.hard;
      slots.push({ i: slots.length, startSec, endSec, provider, mapId, versionHash, title, artist, cover,
        source: feature ? 'potd' : 'pool' });
      startSec = endSec + GAP;
    }
    if (startSec === DAY) return slots;
  }
  return [];
}
