// Do the notes land on the music? For each fifth of a song, finds the time shift that best lines notes up with loudness jumps.
// A correct chart stays near one shift throughout. A tempo error drifts. Usage: node ops/potd/note-audio.mjs timing.json LEAD_SECONDS
import { readFileSync } from 'node:fs';

export function alignment(levels, notes, lead, parts = 5) {
  // Loudness jumps in 10 ms steps, scaled so that quiet and loud passages count alike.
  const jump = levels.map((v, i) => Math.max(0, Math.log(v + 1e-3) - Math.log((levels[i - 1] ?? v) + 1e-3)));
  const at = t => { const i = Math.round((t - lead) * 100); return Math.max(jump[i - 1] ?? 0, jump[i] ?? 0, jump[i + 1] ?? 0); };
  const times = [...new Set(notes)].sort((a, b) => a - b), size = Math.ceil(times.length / parts);
  return Array.from({ length: parts }, (_, p) => {
    const part = times.slice(p * size, (p + 1) * size);
    const scores = [];
    for (let s = -20; s <= 20; s++) scores.push([s * 10, part.reduce((sum, t) => sum + at(t + s / 100), 0) / part.length]);
    const mean = scores.reduce((a, [, v]) => a + v, 0) / scores.length, best = scores.reduce((a, b) => b[1] > a[1] ? b : a);
    return { from: part[0], to: part.at(-1), notes: part.length, bestShiftMs: best[0], strength: +(best[1] / mean).toFixed(2), unshifted: +(scores[20][1] / mean).toFixed(2) };
  });
}

if (process.argv[2]) {
  const { audio, notes } = JSON.parse(readFileSync(process.argv[2]));
  const times = notes.all.filter(([type]) => type === 'note').map(([, ms]) => ms / 1000);
  for (const a of audio) { console.log('audio', a.seconds); console.table(alignment(a.levels, times, Number(process.argv[3] ?? 0))); }
}
