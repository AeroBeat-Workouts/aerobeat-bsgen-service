// Offline only. Pass rankSongs({snapshot, nowMs, ...persona}) for each usable row.
// Mode labels describe synthetic histories, not preferences consumed by the ranker.
export function recsPersonas(snapshot, nowMs) {
  const songs = Object.entries(snapshot.songs).filter(([, s]) => s.artistKeys.length && s.nps <= 6 && s.seconds <= 1500)
    .sort(([a], [b]) => a.localeCompare(b));
  const ago = days => new Date(nowMs - days * 86400000).toISOString();
  function history(name, pool, signal) {
    const ids = pool.slice(0, 6).map(([id]) => id);
    if (!ids.length) return { name, gap: `No seeds for ${signal}` };
    const events = ids.slice(0, 4).map((song, i) => ({ id: `${name}-${i}`, kind: 'song_play', completed: true,
      song, at: ago([1, 3, 9, 14][i]) }));
    return { name, signal, events, picks: ids.slice(4, 5).map(song => ({ song, at: ago(5) })),
      saves: ids.slice(5).map(song => ({ song, at: ago(6) })) };
  }
  const style = tag => songs.filter(([, s]) => s.styles.includes(tag));
  const tags = new Map();
  for (const row of songs) {
    const s = row[1];
    for (const tag of new Set(s.tags)) {
      if (s.genres.includes(tag) || s.styles.includes(tag)) continue;
      if (!tags.has(tag)) tags.set(tag, []);
      tags.get(tag).push(row);
    }
  }
  const [tag, tagged] = [...tags].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
  return [
    history('boxing', style('fitness'), 'fitness style'),
    history('slow-flow', songs.filter(([, s]) => s.nps <= 3).sort((a, b) => a[1].nps - b[1].nps), 'at most 3 NPS'),
    history('hard-only', songs.filter(([, s]) => s.npsDifficulty === 'Hard'), 'Hard NPS source, not a difficulty lock'),
    history('lanes', style('accuracy'), 'accuracy style'),
    { name: 'cold-start', events: [], picks: [], saves: [] },
    tagged?.length >= 2 ? history('favorite-tag', tagged.slice(0, -1), `plain tag: ${tag}`)
      : { name: 'favorite-tag', gap: 'No repeated unclassified tag; genre and style score separately' },
  ];
}
