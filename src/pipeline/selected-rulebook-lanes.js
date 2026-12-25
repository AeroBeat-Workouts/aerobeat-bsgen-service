import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { canonicalHookTemplates, createFlowTurnSwing, createBoxingTurnHook } from '../prototype/turn-gestures.js';
import { selectedPresentationSpan } from './selected-musical-windows.js';
import { rulebookGridPoint, rulebookEnergyAt } from './selected-rulebook-moments.js';
import { ordinary } from './selected-musical-edits.js';

const overlaps = (a, b) => a.startMs <= b.endMs && b.startMs <= a.endMs;
const signed = heading => (heading + 540) % 360 - 180;
const state = heading => ({ clockPosition: heading === 0 ? 12 : heading / 30, headingDegrees: heading });
// Acoustic RMS/strength thresholds are deliberately simple, versioned producer
// policy: <.4 calm30, [.4,.75) medium60, >=.75 high90. Drops use90 regardless
// of mix compression. Final return steps are necessarily geometric, not energy.
const jump = moment => moment.kind === 'drop' || moment.energy >= 0.75 ? 90 : moment.energy >= 0.4 ? 60 : 30;
// No lane cue before 30 s or before the song's own first note.
const laneStartFloorMs = 30_000;
// Minimum gap between a lane cue window (cue to cut) and any mode cue or stance switch.
export const laneCueGapMs = 1500;
// A turn's warning must keep this many original targets to play on the densest difficulty.
const laneWarningTargets = 4;

// Rehearse short sweeps on the same musical cuts. Count the homeward steps
// too: at 180 either direction is legal, so unwind the preceding sweep.
function balancedTurns(accepted) {
  let best, bestCost = Infinity;
  function rehearse(width, phase, reverse = -1) {
    const turns = [];
    let heading = 0, balance = 0, run = 0, longest = 0;
    for (const [i, { moment }] of accepted.entries()) {
      let angle = jump(moment) * (Math.floor((i + phase) / width) % 2 ? -1 : 1);
      if (i === reverse) angle = -angle;
      if (i >= accepted.length - 2) {
        if (!heading && i === accepted.length - 1) break;
        if (heading === 180) angle = turns.at(-1) > 0 ? -90 : 90;
        else if (heading) angle = Math.max(-90, Math.min(90, -signed(heading)));
      }
      heading = (heading + angle + 360) % 360;
      balance += Math.sign(angle);
      run = turns.at(-1) * angle > 0 ? run + 1 : 1;
      longest = Math.max(longest, run);
      turns.push(angle);
    }
    const cost = Math.max(0, longest - 3) * accepted.length + Math.abs(balance);
    if (cost < bestCost) { best = turns; bestCost = cost; }
  }
  // Try uniform sweeps first. Only if they miss, reverse one outward step
  // at a time and recompute the return without changing the musical cuts.
  for (let reverse = -1; bestCost > 1 && reverse < accepted.length - 2; reverse++) {
    for (const width of [3, 2, 1]) {
      for (let phase = 0; phase < width; phase++) rehearse(width, phase, reverse);
    }
  }
  return best;
}

// A peak is an authored opportunity within a measured bin, not a new section.
function energyPeaks(bundle, timing) {
  const analysis = bundle.audioManifest.musicalAnalysis;
  const bins = analysis.energy?.bins ?? [];
  const seconds = point => point.chartSeconds ?? point.sourceSeconds + analysis.timing.audioLeadInSeconds;
  const peaks = [];
  for (let i = 1; i < bins.length - 1; i++) {
    const { start, end, rmsRelative: energy } = bins[i];
    if (!(energy > 0 && energy <= 1 && energy > bins[i - 1].rmsRelative && energy > bins[i + 1].rmsRelative)) continue;
    const from = seconds(start) * 1000, to = seconds(end) * 1000;
    if (!(Number.isFinite(from) && Number.isFinite(to) && from < to)) continue;
    const grid = rulebookGridPoint(timing, (from + to) / 2);
    if (grid.timeMs < from || grid.timeMs >= to) continue;
    const id = `rms-peak-${i}`;
    peaks.push({ ...grid, energy, id, sourceKind: 'authored', sourceId: id });
  }
  return peaks.sort((a, b) => b.energy - a.energy || a.timeMs - b.timeMs);
}

function modeAt(selection, mixedPlan, time) {
  let mode = selection.mode === 'mixed' ? 'flow' : selection.mode;
  for (const cut of mixedPlan?.transitions ?? []) if (cut.cutTimeMs <= time) mode = cut.state.mode; else break;
  return mode;
}

// Bombs, walls and Boxing squat/weave obstacles are not song notes.
const nonTargets = /^(bomb|obstacle|squat|weave_left|weave_right)$/;
// Latest first original target across difficulties, counting only the stream playing then.
function firstSongNoteMs(bundle, selection, mixedPlan) {
  let latest = -Infinity;
  for (const { package: pkg } of bundle.packages) {
    const map = createAuthoredBeatToTimelineMs(pkg.song.timing);
    let first = Infinity;
    for (const chart of pkg.charts) {
      for (const beat of chart.beats) {
        const at = map(beat.start);
        if (at < first && !nonTargets.test(beat.type) && modeAt(selection, mixedPlan, at) === chart.mode) first = at;
      }
    }
    if (Number.isFinite(first)) latest = Math.max(latest, first);
  }
  return latest;
}

// Original targets still played in a turn's warning: from its cue until the turn swing's rest.
// Only ordinary hits survive the edit; guards and knee strikes in the window are removed.
const warningTargets = (chart, map, fromMs, untilMs) => chart.beats.filter(beat =>
  ordinary(beat) && map(beat.start) >= fromMs && map(beat.end ?? beat.start) < untilMs).length;

/** Prepare ONLY; the owner combines all priority edits, clears original activity
 * only where needed, adds choreography once, and rehashes derived packages.
 * No source/audio mutation and no native hit-window exemption.
 */
export async function bakeRulebookLanes({ bundle, selection, configuration, moments, durationMs, blockedWindows = [], mixedPlan }) {
  const plan = { variant: 'lane-turns', initialState: state(0), transitions: [] };
  const empty = unavailable => ({ plan, windows: [], editsByPackage: bundle.packages.map(() => ({ windows: [], additions: [] })), unavailable });
  if (selection.lane === 'off') return empty(null);
  const timing = bundle.packages[0].package.song.timing;
  const recovery = Math.max(1000, configuration.policy.recoveryMs);
  const finalStretch = 10000;
  const lastCut = durationMs - finalStretch;
  const startFloorMs = Math.max(laneStartFloorMs, firstSongNoteMs(bundle, selection, mixedPlan));
  const maps = bundle.packages.map(entry => createAuthoredBeatToTimelineMs(entry.package.song.timing));
  // Per stream, the difficulty with the most original hits sets the warning bar; sparser ones follow the shared route.
  // Only difficulties that have a chart of the stream compete, so the bar always checks a real chart.
  const densestFor = mode => bundle.packages.map((entry, index) => ({ index, charts: entry.package.charts.filter(chart => chart.mode === mode) }))
    .filter(({ charts }) => charts.length).map(({ index, charts }) => ({ index, hits: charts.reduce((sum, chart) => sum + chart.beats.filter(ordinary).length, 0) }))
    .reduce((best, next) => !best || next.hits > best.hits ? next : best, null)?.index ?? 0;
  const densest = { flow: densestFor('flow'), boxing: densestFor('boxing') };
  const hooks = await Promise.all(bundle.packages.map(entry => entry.package.charts.some(chart => chart.mode === 'boxing') ? canonicalHookTemplates(entry.package) : null));

  function prepare(moment, direction, ordinal) {
    const cutTimeMs = moment.timeMs;
    const mode = modeAt(selection, mixedPlan, cutTimeMs);
    const restMs = mode === 'boxing' ? 600 : 250;
    const edits = [], spans = [];
    for (const [index, entry] of bundle.packages.entries()) {
      const pkg = entry.package;
      const map = maps[index];
      if (Math.abs(map(moment.authoredBeat) - cutTimeMs) > 0.001) throw new TypeError('Lane packages must share canonical timing');
      const last = rulebookGridPoint(pkg.song.timing, cutTimeMs - configuration.lateJudgementMs - 100, 'floor').authoredBeat;
      const additions = [];
      for (const chart of pkg.charts) {
        if (chart.mode !== mode) continue;
        const notes = mode === 'flow' ? createFlowTurnSwing({ direction, beat: last })
          : [createBoxingTurnHook(hooks[index], { direction, beat: last, eventId: `rulebook-turn:${ordinal}:${chart.chartId}:${direction}`, sourceEventIds: [`rulebook-turn:${moment.id}`] })];
        for (const beat of notes) {
          const span = selectedPresentationSpan(beat, pkg, configuration);
          if (span.endMs >= cutTimeMs) return null;
          spans.push({ startMs: span.startMs - restMs, endMs: span.endMs });
          additions.push({ chartId: chart.chartId, beat });
        }
      }
      edits.push({ ordinaryStartMs: map(last) - restMs, additions });
    }
    if (!spans.length) throw new TypeError(`Selected lane preparation has no ${mode} charts`);
    const window = { startMs: Math.min(...spans.map(span => span.startMs)), endMs: cutTimeMs + recovery };
    // Include real source approach/prelude, full late judgement, Boxing rest and
    // incoming pivot grace. Never clip a long approach to a fixed cue duration.
    if (window.startMs <= 0 || window.endMs >= durationMs || modeAt(selection, mixedPlan, window.startMs) !== mode || modeAt(selection, mixedPlan, window.endMs) !== mode) return null;
    if (blockedWindows.some(span => overlaps(span, window))) return null;
    if (window.startMs < startFloorMs) return null;
    // Keep laneCueGapMs between this cue..cut and every mode cue..cut.
    if ((mixedPlan?.transitions ?? []).some(cut => cut.cueTimeMs < cutTimeMs + laneCueGapMs && window.startMs < cut.cutTimeMs + laneCueGapMs)) return null;
    const bar = densest[mode];
    if (bundle.packages[bar].package.charts.some(chart => chart.mode === mode &&
      warningTargets(chart, maps[bar], window.startMs, edits[bar].ordinaryStartMs) < laneWarningTargets)) return null;
    for (const [index, entry] of bundle.packages.entries()) {
      edits[index].windows = entry.package.charts.map(chart => ({ chartId: chart.chartId, ...window, ordinaryStartMs: edits[index].ordinaryStartMs }));
    }
    return { window, edits };
  }

  // All cuts reference genuine moments. Pre-drop offsets are authored buildup
  // choreography, NOT newly inferred musical sections. They are quarter-grid
  // mapped and keep the drop plus its first four seconds free of lane changes.
  const candidates = moments.sections.map(moment => ({ ...moment, sourceKind: 'section', sourceId: moment.id }));
  for (const drop of moments.drops) {
    for (const [index, offset] of [24000, 16000, 8000].entries()) {
      const grid = rulebookGridPoint(timing, drop.timeMs - offset);
      // Early buildup is not the future drop: sample RMS at the actual snapped
      // time, without borrowing the drop's strength when no local bin exists.
      // The final eight-second lead retains the approved large drop turn.
      if (grid.timeMs > 0) candidates.push({ ...drop, ...grid,
        kind: offset === 8000 ? 'drop' : 'buildup',
        energy: rulebookEnergyAt(bundle, { chartSeconds: grid.timeMs / 1000 }) ?? 0,
        id: `${drop.id}:build-${index + 1}`, sourceKind: 'authored', sourceId: `${drop.id}:build-${index + 1}` });
    }
  }
  const dropHolds = moments.drops.map(drop => ({ startMs: drop.timeMs, endMs: drop.timeMs + 4000 }));
  candidates.sort((a, b) => a.timeMs - b.timeMs || Number(b.kind === 'drop') - Number(a.kind === 'drop') || a.id.localeCompare(b.id));
  const accepted = [];
  function consider(moment) {
    if (moment.timeMs > lastCut || accepted.some(item => item.moment.timeMs === moment.timeMs)) return;
    const prepared = prepare(moment, 'right', accepted.length);
    if (!prepared || dropHolds.some(span => overlaps(span, prepared.window))) return;
    if (accepted.some(item => overlaps(item.prepared.window, prepared.window) ||
      Math.abs(moment.timeMs - item.moment.timeMs) < configuration.policy.minimumSpacingMs)) return;
    accepted.push({ moment, prepared });
  }
  candidates.forEach(consider);
  // Keep complete routes intact. Fill only missing opportunities, strongest first.
  if (accepted.length < 2) {
    for (const peak of energyPeaks(bundle, timing)) {
      candidates.push(peak);
      consider(peak);
      if (accepted.length === 2) break;
    }
    accepted.sort((a, b) => a.moment.timeMs - b.moment.timeMs);
  }
  if (accepted.length < 2) {
    // Too short, or candidates exist but none survives the gates: lanes are unavailable, never ON with zero turns.
    const maxApproach = Math.max(...bundle.packages.map(entry => Math.max(entry.package.source.spawnTiming.reactionTimeMs, 180)));
    // A route can only start at the floor, so measure the song's length from there.
    if (durationMs - startFloorMs < finalStretch + 2 * (maxApproach + 1000 + configuration.lateJudgementMs + 4000 + recovery)) return empty('Song is too short for a safe outward lane change and return to 12.');
    // cg6at 1.2.17: the start floor, mode-cue gap and warning bar can leave no room on a real song.
    // The song still ships, with lane changes unavailable, never ON with zero turns.
    // No candidate at all means missing or broken music analysis: keep that a producer error.
    if (!candidates.length) throw new RangeError(`Lane rulebook cannot fit an outward/return route around higher-priority windows and genuine moments: candidates=0 accepted=0`);
    const reason = `No room for a safe outward lane change and return to 12: candidates=${candidates.length} accepted=${accepted.length}`;
    // One line per fallback so producers can count songs that lose lanes.
    const source = bundle.packages[0].package.source;
    console.warn(`lane-fallback ${JSON.stringify({ mapId: source?.sourceId ?? null, selection: { mode: selection.mode, lane: selection.lane, knees: Boolean(selection.knees) }, durationMs: Math.round(durationMs), candidates: candidates.length, accepted: accepted.length })}`);
    return empty(reason);
  }

  const windows = [], editsByPackage = bundle.packages.map(() => ({ windows: [], additions: [] }));
  const sweeps = selection.lane === '360' ? balancedTurns(accepted) : null;
  let heading = 0, direction = 1;
  for (const [index, item] of accepted.entries()) {
    const { moment } = item;
    let angle;
    const remaining = accepted.length - index;
    if (sweeps) {
      if (index === sweeps.length) break;
      angle = sweeps[index];
    } else if (remaining <= 2) {
      const home = -signed(heading);
      // Two final musical opportunities suffice for any shortest <=180 return.
      // If already home, make one calm outward step then return, not a no-op.
      angle = home === 0 ? jump(moment) : Math.sign(home) * Math.min(90, Math.abs(home));
      if (remaining === 1 && home === 0) continue;
    } else {
      angle = jump(moment) * direction;
      if (selection.lane === '90' && Math.abs(signed(heading) + angle) > 90) { direction *= -1; angle = jump(moment) * direction; }
    }
    const next = (heading + angle + 360) % 360;
    if (selection.lane === '90' && Math.abs(signed(next)) > 90) throw new RangeError('90 route left the front arc');
    const prepared = prepare(moment, angle > 0 ? 'right' : 'left', index);
    if (!prepared) throw new TypeError('Direction changed complete lane preparation fit');
    const cut = { id: `lane-turns:${moment.sourceKind}:${moment.sourceId}`, sourceCandidateId: moment.sourceId, sourceCandidateKind: moment.sourceKind,
      cueTimeMs: prepared.window.startMs, cutTimeMs: moment.timeMs, authoredBeat: moment.authoredBeat, state: state(next) };
    plan.transitions.push(cut);
    windows.push(prepared.window);
    prepared.edits.forEach((edit, packageIndex) => { editsByPackage[packageIndex].windows.push(...edit.windows); editsByPackage[packageIndex].additions.push(...edit.additions); });
    heading = next;
  }
  if (heading !== 0) throw new RangeError('Lane route did not finish at12');
  return { plan, windows, editsByPackage, unavailable: null };
}
