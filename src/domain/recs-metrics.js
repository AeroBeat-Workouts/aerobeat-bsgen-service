const rate = (count, total) => total ? count / total : null;

// Resample whole athletes, keeping both predictions and their shared denominator paired.
function pairedInterval(rows) {
  let seed = 20261221;
  const samples = [];
  for (let i = 0; i < 2000; i++) {
    let delta = 0, total = 0;
    for (let j = 0; j < rows.length; j++) {
      seed = (1664525 * seed + 1013904223) >>> 0;
      const row = rows[Math.floor(seed / 2 ** 32 * rows.length)];
      delta += row.v2.newHits - row.popularity.newHits;
      total += row.newSongs;
    }
    // A draw with no new completions provides no evidence of a win.
    samples.push(total ? delta / total : 0);
  }
  samples.sort((a, b) => a - b);
  return [samples[99], samples[1899]]; // nearest-rank 5th and 95th percentiles
}

// One row per athlete. Only test-period completers count toward the sample floor.
export function replayMetrics(rows, catalogSize) {
  const active = rows.filter(row => row.completions > 0);
  const athletes = active.length;
  const completions = active.reduce((sum, row) => sum + row.completions, 0);
  const newSongs = active.reduce((sum, row) => sum + row.newSongs, 0);
  function summarize(model) {
    const songs = new Set();
    let hits = 0, newHits = 0, insufficient = 0;
    for (const row of rows) {
      const result = row[model];
      hits += result.hits;
      newHits += result.newHits;
      if (result.insufficient) insufficient++;
      for (const id of result.top) songs.add(id);
    }
    return { hits, hitRate: rate(hits, completions), newHits, newHitRate: rate(newHits, newSongs),
      coverage: rate(songs.size, catalogSize), insufficientRate: rate(insufficient, rows.length) };
  }
  const v1 = summarize('v1'), v2 = summarize('v2'), popularity = summarize('popularity');
  const difference = rate(v2.newHits - popularity.newHits, newSongs);
  const ci90 = newSongs ? pairedInterval(active) : null;
  let verdict = 'not enough data';
  if (athletes >= 30 && completions >= 200 && ci90) {
    verdict = difference > 0 && ci90[0] > 0 && v2.insufficientRate <= v1.insufficientRate ? 'pass' : 'fail';
  }
  return { athletes, completions, newSongs, v1, v2, popularity, difference, ci90, verdict };
}
