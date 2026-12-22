const genres = new Set(`alternative ambient anime classical comedy country dance drum-and-bass dubstep
  electronic folk funk hardcore hip-hop house indie instrumental j-pop j-rock jazz k-pop latin metal
  nightcore pop punk r-and-b rap reggae rock soul speedcore swing techno trance video-game vocaloid
  hardstyle soundtrack comedy-meme folk-acoustic funk-disco kids-family`.split(/\s+/));
const styles = new Set(['accuracy', 'balanced', 'challenge', 'dance-style', 'fitness', 'speed', 'tech']);
const aliases = new Map([
  ['hiphop', 'hip-hop'], ['hip-hop-rap', 'hip-hop'], ['hip-hop-and-rap', 'hip-hop'],
  ['hiphop-and-rap', 'hip-hop'], ['dnb', 'drum-and-bass'], ['drum-bass', 'drum-and-bass'],
  ['rnb', 'r-and-b'], ['jpop', 'j-pop'], ['kpop', 'k-pop'], ['jrock', 'j-rock'],
  ['videogame', 'video-game'], ['video-games', 'video-game'], ['dancestyle', 'dance-style'],
  ['acc', 'accuracy'], ['technical', 'tech'],
]);

export function normalizeArtistKey(name) {
  return typeof name === 'string' ? name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

export function artistKeys(credit) {
  const names = normalizeArtistKey(credit)
    .replace(/\s*\((feat(?:uring)?\.?|ft\.?)\s+([^()]+)\)$/u, ' $1 $2')
    .split(/\s+(?:feat(?:uring)?\.?|ft\.?|&|x|vs\.?)\s+/);
  return [...new Set(names.filter(Boolean))];
}

function normalizeTag(value) {
  const tag = normalizeArtistKey(value).replace(/&/g, ' and ').replace(/[\s_-]+/g, '-');
  return aliases.get(tag) ?? tag;
}

// Artists with identical genre/style sets share the same overlap ranking. Keep
// one extra result so removing the artist itself still leaves 20 neighbors.
function similarArtists(profiles) {
  const byTag = new Map();
  const cache = new Map();
  for (const [key, profile] of profiles) {
    for (const tag of profile.tags) {
      if (!byTag.has(tag)) byTag.set(tag, []);
      byTag.get(tag).push(key);
    }
  }
  return (key, profile) => {
    const signature = [...profile.tags].sort().join(',');
    if (!cache.has(signature)) {
      const shared = new Map();
      for (const tag of profile.tags) {
        for (const other of byTag.get(tag)) shared.set(other, (shared.get(other) ?? 0) + 1);
      }
      // Jaccard overlap avoids favoring artists just for having many tags.
      const score = other => shared.get(other) / (profile.tags.size + profiles.get(other).tags.size - shared.get(other));
      const ranked = [...shared.keys()].sort().sort((a, b) => score(b) - score(a));
      cache.set(signature, ranked.slice(0, 21));
    }
    const neighbors = new Set([...profile.collaborators].sort());
    for (const other of cache.get(signature)) if (other !== key) neighbors.add(other);
    return [...neighbors].slice(0, 20);
  };
}

// Enrich fresh snapshot rows only. Inferred genres never vote on later songs.
export function indexArtists(songs) {
  const profiles = new Map();
  const ids = Object.keys(songs).sort();
  for (const id of ids) {
    const song = songs[id];
    song.artistKeys = artistKeys(song.artist);
    song.tags = Array.isArray(song.tags) ? [...new Set(song.tags.map(normalizeTag).filter(Boolean))] : [];
    song.genres = song.tags.filter(tag => genres.has(tag));
    song.styles = song.tags.filter(tag => styles.has(tag));
    for (const key of song.artistKeys) {
      if (!profiles.has(key)) profiles.set(key, { songs: [], counts: new Map(), tags: new Set(), collaborators: new Set() });
      const profile = profiles.get(key);
      profile.songs.push(id);
      for (const other of song.artistKeys) if (other !== key) profile.collaborators.add(other);
      for (const genre of song.genres) {
        profile.counts.set(genre, (profile.counts.get(genre) ?? 0) + 1);
        profile.tags.add(genre);
      }
      for (const style of song.styles) profile.tags.add(style);
    }
  }

  const similar = similarArtists(profiles);
  const artists = Object.fromEntries([...profiles].map(([key, profile]) => {
    const { counts, songs } = profile;
    const genres = [...counts.keys()].sort().sort((a, b) => counts.get(b) - counts.get(a));
    return [key, { genres, similar: similar(key, profile), songs }];
  }));
  const byGenre = new Map();
  for (const id of ids) {
    const song = songs[id];
    if (!song.genres.length) {
      const inherited = song.artistKeys.map(key => artists[key].genres[0]).find(Boolean);
      if (inherited) song.genres.push(inherited);
    }
    for (const genre of song.genres) {
      if (!byGenre.has(genre)) byGenre.set(genre, []);
      byGenre.get(genre).push(id);
    }
  }
  return { artists, genres: Object.fromEntries(byGenre) };
}
