// Local-only choreography edits; never used by the normal conversion/cache path.
import { canonicalJson, prefixedSha256, validateAuthoredPackage } from "@aerobeat/web-content-authoring";
import { createAuthoredBeatToTimelineMs } from "@aerobeat/web-contracts/authored-timing";

const ordinary = (beat) => ["note", "arc", "burst"].includes(beat.type) || /^(straight|hook|uppercut)_(left|right)$/u.test(beat.type);
const intersects = (a, b) => a.startMs <= b.endMs && b.startMs <= a.endMs;
const hash = (value) => prefixedSha256(canonicalJson(value));

async function validate(pkg, phase) {
  const result = await validateAuthoredPackage(pkg);
  if (!result.valid) {
    const error = new Error(`${phase}: ${JSON.stringify(result.issues)}`);
    error.issues = result.issues;
    throw error;
  }
  return result.packageHash;
}

/**
 * Windows and additions address ORIGINAL chart IDs. Full visible approach through
 * active end + 1000ms is intersected inclusively, using canonical piecewise timing.
 * Protected activities are retained and returned as constraints, not silently cut.
 * No input record is mutated. Unchanged beats retain even their object identity.
 *
 * @param {any} originalPackage
 * @param {{token:string,windows:{chartId:string,startMs:number,endMs:number,reason:string,targetIndex?:number}[],additions?:{chartId:string,beat:any}[]}} options
 * @returns {Promise<{package:any,packageHash:string,replacements:any[]}>}
 */
export async function applyPrototypeEdits(originalPackage, { token, windows, additions = [] }) {
  const originalHash = await validate(originalPackage, "Original package invalid");
  if (typeof token !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/u.test(token)) throw new TypeError("Prototype token must be 1–80 letters, digits, underscores or hyphens");
  if (!Array.isArray(windows) || !Array.isArray(additions)) throw new TypeError("Explicit windows and additions arrays required");
  const chartIds = new Set(originalPackage.charts.map((chart) => chart.chartId));
  for (const window of windows) {
    if (!chartIds.has(window.chartId) || !Number.isFinite(window.startMs) || !Number.isFinite(window.endMs) || window.startMs < 0 || window.endMs < window.startMs || typeof window.reason !== "string" || !window.reason.trim()) throw new TypeError("Invalid declared prototype window");
  }
  const mapBeat = createAuthoredBeatToTimelineMs(originalPackage.song.timing);
  const reactionTimeMs = originalPackage.source.spawnTiming.reactionTimeMs;
  const span = (beat) => ({ startMs: Math.max(0, mapBeat(beat.start) - reactionTimeMs), endMs: mapBeat(beat.end ?? beat.start) + 1000 });
  for (const addition of additions) {
    if (!chartIds.has(addition.chartId) || !addition.beat || !ordinary(addition.beat)) throw new TypeError("Additions require an existing chart ID and an ordinary canonical beat");
    if (!windows.some((window) => window.chartId === addition.chartId && intersects(span(addition.beat), window))) throw new TypeError("Prototype addition lies outside declared windows");
  }
  // Bind distinct local identities to both the original and the explicit edit request.
  const editHash = await hash({ originalHash, token, windows, additions });
  const prefix = `prototype-${token}-${editHash.slice(7, 19)}-`;
  const rename = (id) => `${prefix}${id}`; // Prefixing retains every required chart suffix.
  const pkg = { ...originalPackage, packageId: rename(originalPackage.packageId), songId: rename(originalPackage.songId) };
  pkg.song = { ...originalPackage.song, songId: pkg.songId };
  pkg.sets = originalPackage.sets.map((set) => ({ ...set, setId: rename(set.setId), chartId: rename(set.chartId), songId: pkg.songId }));
  pkg.conversionTrace = structuredClone(originalPackage.conversionTrace);
  const replacements = [];
  pkg.charts = [];
  for (const original of originalPackage.charts) {
    const declared = windows.filter((window) => window.chartId === original.chartId);
    const removed = [], constraints = [], retained = [];
    for (let beatIndex = 0; beatIndex < original.beats.length; beatIndex++) {
      const beat = original.beats[beatIndex];
      const interval = span(beat);
      // A point repair selects only its offending original note, never neighbors
      // whose approach/late support merely overlaps the repair's declared span.
      const overlaps = declared.filter((window) => (window.targetIndex === undefined || window.targetIndex === beatIndex) && intersects(interval, window));
      if (overlaps.length && ordinary(beat)) removed.push(beat);
      else {
        retained.push(beat);
        if (overlaps.length) constraints.push({ beat, ...interval, reasons: overlaps.map((window) => window.reason) });
      }
    }
    const added = additions.filter((addition) => addition.chartId === original.chartId).map((addition) => addition.beat);
    const chart = { ...original, chartId: rename(original.chartId), beats: [...retained, ...added].sort((a, b) => a.start - b.start) };
    const trace = original.mode === "flow" ? pkg.conversionTrace.flow[0] : pkg.conversionTrace.boxing.find((entry) => entry.chartId === original.chartId);
    const reasonFor = (beat) => `prototype_${token}: ${declared.filter((window) => intersects(span(beat), window)).map((window) => window.reason).join("; ")}`;
    if (original.mode === "flow") {
      // Public flowContentIdentity shape, without a private-module import.
      chart.contentHash = await hash({ beats: chart.beats, rulesetId: "flow_colliders_v1", rulesetVariants: ["flow_colliders_v1"], notePalette: chart.notePalette });
      const pending = [...removed];
      trace.events = trace.events.map((event) => {
        if (event.result?.action !== "emit" || !event.result.beat) return event;
        const index = pending.findIndex((beat) => canonicalJson(beat) === canonicalJson(event.result.beat));
        if (index < 0) return event;
        const [beat] = pending.splice(index, 1);
        return { ...event, result: { action: "drop", reason: reasonFor(beat) } };
      });
      // A missing original trace must not leave a removed note described as emitted.
      if (pending.length) throw new Error(`Original Flow trace missing ${pending.length} removed beat(s)`);
      for (const beat of added) trace.events.push({ start: beat.start, sourceFamily: beat.type === "arc" ? "slider" : beat.type === "burst" ? "burst" : "note", result: { action: "emit", beat: structuredClone(beat), reason: reasonFor(beat) } });
      trace.contentHash = chart.contentHash;
    } else {
      const prototype = { ...original.prototype };
      const identity = { beats: chart.beats, sourceHash: prototype.sourceHash, rulesetId: prototype.rulesetId, ...(prototype.recipeId ? { recipeId: prototype.recipeId } : {}), ...(prototype.converterProfile ? { converterProfile: prototype.converterProfile } : {}) };
      prototype.contentHash = await hash(identity);
      prototype.modifiers = [...new Set([...prototype.modifiers, ...added.flatMap((beat) => typeof beat.modifier === "string" ? [beat.modifier] : [])])].sort();
      chart.prototype = prototype;
      const pending = [...removed];
      trace.events = trace.events.map((event) => {
        if (event.action !== "emit") return event;
        const index = pending.findIndex((beat) => beat.eventId === event.eventId);
        if (index < 0) return event;
        const [beat] = pending.splice(index, 1);
        return { sourceEventIds: event.sourceEventIds ?? [], start: event.start, ...(beat.end === undefined ? {} : { end: beat.end }), action: "drop", reason: reasonFor(beat) };
      });
      if (pending.length) throw new Error(`Original Boxing trace missing ${pending.length} removed beat(s)`);
      for (const beat of added) {
        const [family, hand] = beat.type.split("_");
        trace.events.push({ sourceEventIds: beat.sourceEventIds ?? [], eventId: beat.eventId, start: beat.start, action: "emit", kind: "punch", family, hand, target: structuredClone(beat.spatialTarget), reason: reasonFor(beat) });
      }
      trace.chartId = chart.chartId;
      trace.contentHash = prototype.contentHash;
    }
    if (trace.chartId === original.chartId) trace.chartId = chart.chartId;
    pkg.charts.push(chart);
    replacements.push({ chartId: original.chartId, prototypeChartId: chart.chartId, windows: declared.map((window) => ({ ...window })), removed, added, constraints });
  }
  const packageHash = await validate(pkg, "Prototype package invalid");
  return { package: pkg, packageHash, replacements };
}
