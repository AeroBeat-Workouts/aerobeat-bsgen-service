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
      // Derrick, Dec 24: up to 0.25 s late is accepted with every note kept; anything later is refused.
      if (audioEnd > 0 && last > audioEnd + 0.25) {
        if (Number.isFinite(last)) overruns++;
        problems.push(`${p.difficulty}/${c.mode}: notes end at ${last.toFixed(3)}s, audio ends at ${audioEnd.toFixed(3)}s`);
      }
    }
  }
  // Classify the entire set, not the first two messages shown by the worker.
  // An unreadable source length counts as 0 above, so it can never prove an overrun.
  const lengthKnown = Number.isFinite(am.sourceDurationSeconds) && am.sourceDurationSeconds > 0;
  if (lengthKnown && overruns && overruns === problems.length) return { ok: false, problems, timingOnly: true };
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
