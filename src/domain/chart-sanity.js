// @ts-check
// Sanity checks on a converted bundle, before it is stored (worker) and over the stored
// catalog (sweep). Found by the Playlist Reviewer 2026-12-01: a chart whose notes run past
// the end of the audio (the song can never complete), and a difficulty with no notes.

/**
 * @param {any} bundle converted bundle: {packages: [{difficulty, package: {charts: [{mode, beats}]}}], audioManifest}
 * @returns {{ok: boolean, problems: string[]}}
 */
export function chartSanity(bundle) {
  const problems = [];
  const am = bundle.audioManifest ?? {};
  const audioEnd = Number(am.sourceDurationSeconds ?? 0) + Number(am.edits?.leadSeconds ?? 0);
  for (const p of bundle.packages ?? []) {
    const charts = p.package?.charts ?? [];
    const toSec = beatsToSeconds(p.package?.song?.timing);
    if (charts.length === 0) problems.push(`${p.difficulty}: no charts`);
    for (const c of charts) {
      const beats = c.beats ?? [];
      if (beats.length === 0) { problems.push(`${p.difficulty}/${c.mode}: no notes`); continue; }
      // Chart times are in beats; convert with the song's tempo map.
      const last = toSec(Math.max(...beats.map((/** @type {any} */ b) => Math.max(Number(b.start), Number(b.end ?? b.start)))));
      if (audioEnd > 0 && last > audioEnd + 0.25) problems.push(`${p.difficulty}/${c.mode}: notes end at ${last.toFixed(1)}s, audio ends at ${audioEnd.toFixed(1)}s`);
    }
  }
  return { ok: problems.length === 0, problems };
}

/** Beat → seconds through tempo segments (startBeat, bpm) plus anchorMs. @param {any} timing */
function beatsToSeconds(timing) {
  const segs = [...(timing?.tempoSegments ?? [{ startBeat: 0, bpm: 120 }])].sort((a, b) => a.startBeat - b.startBeat);
  const anchor = Number(timing?.anchorMs ?? 0) / 1000;
  return (/** @type {number} */ beat) => {
    let t = anchor;
    for (let i = 0; i < segs.length; i++) {
      const from = segs[i].startBeat, to = i + 1 < segs.length ? segs[i + 1].startBeat : Infinity;
      if (beat <= from) break;
      t += (Math.min(beat, to) - from) * 60 / segs[i].bpm;
    }
    return t;
  };
}

/**
 * Does stretching every note time by `scale` (around 0, with a best small offset) line
 * note density up with the audio's measured loudness better than the chart as written?
 * The gain is that correlation improvement. The bundle carries no beat or onset grid,
 * only 1-3 s energy bins, so this is deliberately coarse: it catches a chart whose tempo
 * is wrong throughout, not a one-beat slip.
 * @param {any} bundle @param {number} scale
 * @returns {number | undefined} undefined without measured energy
 */
export function driftGain(bundle, scale) {
  const bins = bundle.audioManifest?.musicalAnalysis?.energy?.bins;
  if (!Array.isArray(bins) || bins.length < 8) return undefined;
  const starts = bins.map((/** @type {any} */ b) => b.start.chartSeconds), ends = bins.map((/** @type {any} */ b) => b.end.chartSeconds);
  const energy = bins.map((/** @type {any} */ b) => b.rmsRelative);
  /** @type {number[]} */
  const times = [];
  for (const p of bundle.packages ?? []) {
    const toSec = beatsToSeconds(p.package?.song?.timing);
    for (const c of p.package?.charts ?? []) for (const b of c.beats ?? []) times.push(toSec(Number(b.start)));
  }
  const fit = (/** @type {number} */ s) => {
    let best = -1;
    for (let offset = -2; offset <= 2; offset += 0.25) {
      const counts = new Array(bins.length).fill(0);
      for (const time of times) {
        const t = (time - offset) / s;
        if (!(t >= starts[0] && t < ends.at(-1))) continue;
        let lo = 0, hi = bins.length - 1;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= t) lo = mid; else hi = mid - 1; }
        counts[lo]++;
      }
      best = Math.max(best, pearson(counts.map((n, i) => n / (ends[i] - starts[i])), energy));
    }
    return best;
  };
  return fit(scale) - fit(1);
}

/** @param {number[]} x @param {number[]} y */
function pearson(x, y) {
  const n = x.length, mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sx = 0, sy = 0;
  for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sx += a * a; sy += b * b; }
  return sx && sy ? sxy / Math.sqrt(sx * sy) : 0;
}

/** A trimmed overrun is refused when stretching the chart to it fits the audio this much better. */
export const maxDriftGain = 0.25;

/**
 * Repair what is safe to repair: drop notes that start after the audio ends when the
 * overshoot is at most 10 s (bsgen sometimes places a final phrase past the end). Larger
 * overshoots mean the timing is wrong for the whole chart; those are left for rejection.
 * A trimmed song must still line up with its audio: if the overrun is explained by a
 * chart that drifts throughout, the trim would hide a broken chart, so it is refused.
 * @param {any} bundle @param {number} [maxTrimSeconds]
 * @returns {{bundle: any, trimmed: number, ok: boolean, problems: string[]}}
 */
export function trimPastAudio(bundle, maxTrimSeconds = 10) {
  const am = bundle.audioManifest ?? {};
  const audioEnd = Number(am.sourceDurationSeconds ?? 0) + Number(am.edits?.leadSeconds ?? 0);
  let trimmed = 0, overrun = 0;
  /** @type {Array<() => void>} */
  const trims = [];
  if (audioEnd > 0) {
    for (const p of bundle.packages ?? []) {
      const toSec = beatsToSeconds(p.package?.song?.timing);
      for (const c of p.package?.charts ?? []) {
        const beats = c.beats ?? [];
        const last = beats.length ? toSec(Math.max(...beats.map((/** @type {any} */ b) => Math.max(Number(b.start), Number(b.end ?? b.start))))) : 0;
        if (last <= audioEnd + 0.25 || last > audioEnd + maxTrimSeconds) continue;
        overrun = Math.max(overrun, last - audioEnd);
        const kept = beats.filter((/** @type {any} */ b) => toSec(Math.max(Number(b.start), Number(b.end ?? b.start))) <= audioEnd);
        trims.push(() => { trimmed += beats.length - kept.length; c.beats = kept; });
      }
    }
  }
  const gain = overrun > 0 ? driftGain(bundle, (audioEnd + overrun) / audioEnd) : undefined;
  for (const trim of trims) trim();
  const sane = chartSanity(bundle);
  if (gain !== undefined && gain >= maxDriftGain) {
    sane.ok = false;
    sane.problems.unshift(`notes drift from the audio: ${overrun.toFixed(1)}s past the audio end and a ${(100 * overrun / audioEnd).toFixed(1)}% stretch fits the audio better by ${gain.toFixed(2)}`);
  }
  return { bundle, trimmed, ...sane };
}
