// @ts-check
// Normal selected-family edits. Keep raw/song/chart IDs; existing content/package
// hashes bind changed beats and traces. No parallel provenance or export format.
import { canonicalJson, prefixedSha256, validateAuthoredPackage } from '@aerobeat/web-content-authoring';

import { createAuthoredBeatToTimelineMs } from '@aerobeat/web-contracts/authored-timing';

const hash = value => prefixedSha256(canonicalJson(value));
const ordinary = beat => ['note', 'arc', 'burst'].includes(beat.type) || /^(straight|hook|uppercut)_(left|right)$/.test(beat.type);
const intersects = (a, b) => a.startMs <= b.endMs && b.startMs <= a.endMs;

/** Edits address original chart IDs and full presentation/native spans. */
export async function applySelectedMusicalEdits(entry, windows, additions, spanFor, replaceable = ordinary) {
  const original = entry.package;
  const map = createAuthoredBeatToTimelineMs(original.song.timing);
  const pkg = { ...original, conversionTrace: structuredClone(original.conversionTrace), charts: [] };
  for (const chart of original.charts) {
    const declared = windows.filter(window => window.chartId === chart.chartId);
    const added = additions.filter(addition => addition.chartId === chart.chartId).map(addition => addition.beat);
    const removed = [], retained = [];
    for (const beat of chart.beats) {
      // Ordinary notes may approach during a turn cue. Only their actual hit
      // interval (including the full hold) must clear the gesture and pivot.
      const span = spanFor(beat);
      const hit = ordinary(beat) && { startMs: map(beat.start), endMs: map(beat.end ?? beat.start) };
      const overlap = declared.some(window => hit && window.ordinaryStartMs !== undefined
        ? hit.endMs >= window.ordinaryStartMs && hit.startMs <= window.endMs
        : intersects(span, window));
      if (replaceable(beat) && overlap) removed.push(beat);
      else retained.push(beat);
    }
    if (!removed.length && !added.length) { pkg.charts.push(chart); continue; }
    const next = { ...chart, beats: [...retained, ...added].sort((a, b) => a.start - b.start) };
    const trace = chart.mode === 'flow' ? pkg.conversionTrace.flow[0] : pkg.conversionTrace.boxing.find(item => item.chartId === chart.chartId);
    const reason = 'selected-v1 derived song-modifier choreography';
    const pending = [...removed];
    let remaining = removed.length;
    if (chart.mode === 'flow') {
      // Preserve canonical equality and duplicate multiplicity without repeatedly
      // serializing every pending beat for every trace emission.
      const counts = new Map();
      for (const beat of removed) {
        const key = canonicalJson(beat);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      next.contentHash = await hash({ beats: next.beats, rulesetId: chart.rulesetId, rulesetVariants: chart.rulesetVariants, notePalette: chart.notePalette });
      trace.events = trace.events.map(event => {
        if (event.result?.action !== 'emit' || !event.result.beat) return event;
        const key = canonicalJson(event.result.beat);
        const count = counts.get(key) ?? 0;
        if (!count) return event;
        counts.set(key, count - 1);
        remaining -= 1;
        return { ...event, result: { action: 'drop', reason } };
      });
      for (const beat of added) trace.events.push({ start: beat.start, sourceFamily: 'note', result: { action: 'emit', beat: structuredClone(beat), reason } });
      trace.contentHash = next.contentHash;
    } else {
      const prototype = { ...chart.prototype };
      prototype.contentHash = await hash({ beats: next.beats, sourceHash: prototype.sourceHash, rulesetId: prototype.rulesetId,
        ...(prototype.recipeId ? { recipeId: prototype.recipeId } : {}), ...(prototype.converterProfile ? { converterProfile: prototype.converterProfile } : {}) });
      prototype.modifiers = [...new Set([...prototype.modifiers, ...added.flatMap(beat => typeof beat.modifier === 'string' ? [beat.modifier] : [])])].sort();
      next.prototype = prototype;
      trace.events = trace.events.map(event => {
        if (event.action !== 'emit') return event;
        const index = pending.findIndex(beat => event.eventId !== undefined ? beat.eventId === event.eventId
          : event.kind === 'obstacle_checkpoint' && beat.type === event.type && beat.start === event.start && beat.end === event.end
            && canonicalJson(beat.sourceEventIds) === canonicalJson(event.sourceEventIds));
        if (index < 0) return event;
        const [beat] = pending.splice(index, 1);
        return { sourceEventIds: event.sourceEventIds ?? [], start: event.start, ...(beat.end === undefined ? {} : { end: beat.end }), action: 'drop', reason };
      });
      for (const beat of added) {
        const [family, hand] = beat.type.split('_');
        trace.events.push({ sourceEventIds: beat.sourceEventIds, eventId: beat.eventId, start: beat.start, action: 'emit', kind: 'punch', family, hand, target: structuredClone(beat.spatialTarget), reason });
      }
      trace.contentHash = prototype.contentHash;
    }
    if (chart.mode === 'flow' ? remaining > 0 : pending.length > 0) throw new TypeError('Normal selected edit requires every replaced event in the original trace');
    pkg.charts.push(next);
  }
  const validated = await validateAuthoredPackage(pkg);
  if (!validated.valid) throw new TypeError(`Selected edited package invalid: ${JSON.stringify(validated.issues.slice(0, 4))}`);
  return { ...entry, package: pkg, packageHash: validated.packageHash };
}
