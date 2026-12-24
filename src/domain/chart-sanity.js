// @ts-check
// Sanity checks on a converted bundle, before it is stored (worker) and over the stored
// catalog (sweep). Found by the Playlist Reviewer 2026-12-01: a chart whose notes run past
// the end of the audio (the song can never complete), and a difficulty with no notes.

/**
 * @param {any} bundle converted bundle: {packages: [{difficulty, package: {charts: [{mode, beats}]}}], audioManifest}
 * @returns {{ok: boolean, problems: string[], timingOnly?: boolean}}
 */
export function chartSanity(bundle) {
  const problems = [];
  let overruns = 0;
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
      if (audioEnd > 0 && last > audioEnd + 0.25) {
        if (Number.isFinite(last)) overruns++;
        problems.push(`${p.difficulty}/${c.mode}: notes end at ${last.toFixed(1)}s, audio ends at ${audioEnd.toFixed(1)}s`);
      }
    }
  }
  // Classify the entire set, not the first two messages shown by the worker.
  if (overruns && overruns === problems.length) return { ok: false, problems, timingOnly: true };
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
 * Repair what is safe to repair: drop notes that start after the audio ends when the
 * overshoot is small (bsgen sometimes places a final note or two past the end). Large
 * overshoots mean the timing is wrong for the whole chart; those are left for rejection.
 * @param {any} bundle @param {number} [maxTrimSeconds]
 * @returns {{bundle: any, trimmed: number, ok: boolean, problems: string[], timingOnly?: boolean}}
 */
export function trimPastAudio(bundle, maxTrimSeconds = 5) {
  const am = bundle.audioManifest ?? {};
  const audioEnd = Number(am.sourceDurationSeconds ?? 0) + Number(am.edits?.leadSeconds ?? 0);
  let trimmed = 0;
  if (audioEnd > 0) {
    for (const p of bundle.packages ?? []) {
      const toSec = beatsToSeconds(p.package?.song?.timing);
      for (const c of p.package?.charts ?? []) {
        const beats = c.beats ?? [];
        const last = beats.length ? toSec(Math.max(...beats.map((/** @type {any} */ b) => Math.max(Number(b.start), Number(b.end ?? b.start))))) : 0;
        if (last <= audioEnd + 0.25 || last > audioEnd + maxTrimSeconds) continue;
        const kept = beats.filter((/** @type {any} */ b) => toSec(Math.max(Number(b.start), Number(b.end ?? b.start))) <= audioEnd);
        trimmed += beats.length - kept.length; c.beats = kept;
      }
    }
  }
  return { bundle, trimmed, ...chartSanity(bundle) };
}
