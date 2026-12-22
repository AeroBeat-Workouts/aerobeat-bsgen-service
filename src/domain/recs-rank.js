// Pure scoring shared by daily generation and the time-split replay.
const DAY = 86_400_000;
const bump = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);
const top = map => Math.max(0, ...map.values());
const key = value => typeof value === 'string' ? value.toLowerCase() : '';
const plainTags = song => song.tags.filter(t => !song.genres.includes(t) && !song.styles.includes(t));

export function rankSongs({ snapshot, events = [], picks = [], saves = [], nowMs, excluded = new Set() }) {
  if (!Number.isFinite(nowMs)) throw new TypeError('Expected a ranking instant');
  const artists = new Map(), genres = new Map(), styles = new Map(), tags = new Map();
  const recent = new Set(), seen = new Set(), playedArtists = new Set();
  let total = 0, plays = 0, seconds = 0, nps = 0;
  function signal(song, weight) {
    total += weight;
    for (const k of song.artistKeys) bump(artists, k, weight);
    for (const g of song.genres) bump(genres, g, weight);
    for (const s of song.styles) bump(styles, s, weight);
    for (const t of plainTags(song)) bump(tags, t, weight);
  }
  const inWindow = ms => ms <= nowMs && ms >= nowMs - 30 * DAY;
  for (const event of events) {
    const at = Date.parse(event.at);
    if (event.kind !== 'song_play' || event.completed !== true || !inWindow(at)) continue;
    const id = key(event.song), song = snapshot.songs[id];
    if (!song?.artistKeys || (event.id && seen.has(event.id))) continue;
    if (event.id) seen.add(event.id);
    signal(song, 2);
    for (const k of song.artistKeys) playedArtists.add(k);
    if (nowMs - at <= 7 * DAY) recent.add(id);
    plays++; seconds += song.seconds; nps += song.nps;
  }
  // A pick and a playlist save are independent; repeated references in either are not.
  for (const rows of [picks, saves]) {
    const used = new Set();
    for (const row of rows) {
      const id = key(row.song), song = snapshot.songs[id];
      if (!song?.artistKeys || used.has(id) || !inWindow(Date.parse(row.at))) continue;
      used.add(id);
      signal(song, 1);
    }
  }
  const favoriteArtist = top(artists), favoriteGenre = top(genres);
  const similar = new Map();
  for (const [artist, weight] of artists) {
    for (const neighbor of snapshot.artists[artist]?.similar ?? []) {
      if (weight > (similar.get(neighbor)?.weight ?? 0)) similar.set(neighbor, { artist, weight });
    }
  }
  const ranked = [];
  for (const [id, song] of Object.entries(snapshot.songs)) {
    if (excluded.has(id) || !song.artistKeys.length || song.nps > 6 || song.seconds > 1500) continue;
    let score = song.popularity, strongest = score, reason = 'popular';
    function add(points, why) {
      score += points;
      if (points > strongest) { strongest = points; reason = why; }
    }
    let discovery = false;
    if (total) {
      // Use the best credit, not a bonus per collaborator. Separate raw tags from classified tags.
      const match = (keys, counts) => Math.max(0, ...keys.map(k => counts.get(k) ?? 0));
      const artistWeight = match(song.artistKeys, artists);
      const genreWeight = match(song.genres, genres);
      const neighbor = song.artistKeys.map(k => similar.get(k)).filter(Boolean).sort((a, b) => b.weight - a.weight)[0];
      add(3 * artistWeight / total, 'favorite artist');
      if (neighbor) add(2 * neighbor.weight / total, `similar to ${neighbor.artist}`);
      add(1.5 * genreWeight / total, 'favorite genre');
      add(match(song.styles, styles) / total, 'favorite style');
      add(match(plainTags(song), tags) / total, 'favorite tag');
      if (plays) {
        const distance = Math.abs(song.nps - nps / plays) / 2 + Math.abs(song.seconds - seconds / plays) / 180;
        add(1 / (1 + distance), 'workout fit');
      }
      discovery = !song.artistKeys.some(k => playedArtists.has(k)) &&
        (neighbor?.weight === favoriteArtist || (favoriteGenre > 0 && genreWeight === favoriteGenre));
      if (recent.has(id)) score -= 3;
    }
    ranked.push({ id, song, score, reason, discovery });
  }
  ranked.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return { basis: total ? 'taste' : 'popular-fallback', ranked };
}

// Reserve three probes for discoveries outside the first nine. Revisit skipped
// alternate charts in a second wave if a high-ranked version fails live checks.
export function nextWave({ basis, ranked }, checked = new Set()) {
  const wave = [], artists = new Set(), genres = new Set();
  function take(limit, accepts) {
    for (const row of ranked) {
      if (wave.length >= limit) break;
      if (checked.has(row.id) || row.song.artistKeys.some(k => artists.has(k)) || !accepts(row)) continue;
      wave.push(row);
      for (const k of row.song.artistKeys) artists.add(k);
      for (const g of row.song.genres) genres.add(g);
    }
  }
  if (basis === 'popular-fallback') take(9, row => row.song.genres.some(g => !genres.has(g)));
  take(9, () => true);
  take(12, row => row.discovery);
  take(12, () => true);
  return wave;
}
