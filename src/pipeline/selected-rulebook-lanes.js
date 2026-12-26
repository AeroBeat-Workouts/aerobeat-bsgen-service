import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';
import { canonicalHookTemplates, createBoxingTurnHook } from '../prototype/turn-gestures.js';
import { selectedPresentationSpan } from './selected-musical-windows.js';
import { rulebookGridPoint, rulebookEnergyAt } from './selected-rulebook-moments.js';

const overlaps = (a, b) => a.startMs <= b.endMs && b.startMs <= a.endMs;
const signed = heading => (heading + 540) % 360 - 180;
const state = heading => ({ clockPosition: heading === 0 ? 12 : heading / 30, headingDegrees: heading });
// Acoustic RMS/strength thresholds are deliberately simple, versioned producer
// policy: <.4 calm30, [.4,.75) medium60, >=.75 high90. Drops use90 regardless
// of mix compression. Final return steps are necessarily geometric, not energy.
const jump = moment => moment.kind === 'drop' || moment.energy >= 0.75 ? 90 : moment.energy >= 0.4 ? 60 : 30;

/** One simultaneous four-note swing, two adjacent cells per hand. */
export function createFlowTurnSwing({ direction, beat }) {
  if (direction !== 'left' && direction !== 'right') throw new TypeError('Turn direction must be left or right');
  if (!Number.isFinite(beat) || beat < 0) throw new TypeError('Authored hit beat must be finite and nonnegative');
  const pairs = direction === 'left'
    ? [[['left', 6], ['right', 10]], [['left', 5], ['right', 9]]]
    : [[['right', 7], ['left', 11]], [['right', 8], ['left', 12]]];
  return pairs.flat().map(([hand, cell]) => ({
    start: beat, type: 'note', hand, placement: cell - 1,
    requiresDirection: true, angleOffset: 0, direction: direction === 'left' ? 2 : 3,
  }));
}

function modeAt(selection, mixedPlan, time) {
  let mode = selection.mode === 'mixed' ? 'flow' : selection.mode;
  for (const cut of mixedPlan?.transitions ?? []) if (cut.cutTimeMs <= time) mode = cut.state.mode; else break;
  return mode;
}

/** Prepare ONLY; the owner combines all priority edits, clears original activity
 * over these full windows, adds choreography once, and rehashes derived packages.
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
  const hooks = await Promise.all(bundle.packages.map(entry => entry.package.charts.some(chart => chart.mode === 'boxing') ? canonicalHookTemplates(entry.package) : null));

  function prepare(moment, direction, ordinal) {
    const cutTimeMs = moment.timeMs;
    const mode = modeAt(selection, mixedPlan, cutTimeMs);
    const edits = [], spans = [];
    for (const [index, entry] of bundle.packages.entries()) {
      const pkg = entry.package;
      const map = createAuthoredBeatToTimelineMs(pkg.song.timing);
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
          spans.push({ startMs: span.startMs - (mode === 'boxing' ? 600 : 250), endMs: span.endMs });
          additions.push({ chartId: chart.chartId, beat });
        }
      }
      edits.push({ windows: [], additions });
    }
    if (!spans.length) throw new TypeError(`Selected lane preparation has no ${mode} charts`);
    const window = { startMs: Math.min(...spans.map(span => span.startMs)), endMs: cutTimeMs + recovery };
    // Include real source approach/prelude, full late judgement, Boxing rest and
    // incoming pivot grace. Never clip a long approach to a fixed cue duration.
    if (window.startMs <= 0 || window.endMs >= durationMs || modeAt(selection, mixedPlan, window.startMs) !== mode || modeAt(selection, mixedPlan, window.endMs) !== mode) return null;
    if (blockedWindows.some(span => overlaps(span, window))) return null;
    for (const [index, entry] of bundle.packages.entries()) {
      edits[index].windows = entry.package.charts.map(chart => ({ chartId: chart.chartId, ...window }));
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
  for (const moment of candidates) {
    if (moment.timeMs > lastCut || accepted.some(item => item.moment.timeMs === moment.timeMs)) continue;
    const prepared = prepare(moment, 'right', accepted.length);
    if (!prepared || dropHolds.some(span => overlaps(span, prepared.window))) continue;
    const previous = accepted.at(-1);
    if (previous && (overlaps(previous.prepared.window, prepared.window) || moment.timeMs - previous.moment.timeMs < configuration.policy.minimumSpacingMs)) continue;
    accepted.push({ moment, prepared });
  }
  if (accepted.length < 2) {
    // Only chronological impossibility is unavailable. Dense source activity is
    // deliberately not consulted; on a long song missing evidence/priority fit
    // is an explicit producer error, never successful ON with zero turns.
    const maxApproach = Math.max(...bundle.packages.map(entry => Math.max(entry.package.source.spawnTiming.reactionTimeMs, 180)));
    if (durationMs < finalStretch + 2 * (maxApproach + 1000 + configuration.lateJudgementMs + 4000 + recovery)) return empty('Song is too short for a safe outward lane change and return to 12.');
    throw new RangeError('Lane rulebook cannot fit an outward/return route around higher-priority windows and genuine moments');
  }

  const windows = [], editsByPackage = bundle.packages.map(() => ({ windows: [], additions: [] }));
  let heading = 0, direction = 1;
  for (const [index, item] of accepted.entries()) {
    const { moment } = item;
    let angle;
    const remaining = accepted.length - index;
    if (remaining <= 2) {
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
