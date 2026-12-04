// @ts-check
// Optional generation-time annotations. Existing authored charts remain untouched.
import { createAuthoredBeatToTimelineMs, maximumAuthoredTimelineMs } from "@aerobeat/web-contracts/authored-timing";
import { bakeMusicalVariantPlan, validateMusicalVariantAnnotations, validateAuthoredPackage, verifyBeatSaberSpawnTiming } from "@aerobeat/web-content-authoring";
import { canonicalJson } from "../domain/identity.js";
import { normalizeMusicalVariants } from "../domain/musical-variants.js";

/** @param {string} a @param {string} b */
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

/**
 * Complete common reservations, not gaps in note hit times. The explicit source
 * half-jump reaction time describes visible approach; canonical timing maps the
 * full active span, including tempo changes/stops and long obstacles/knees.
 * The caller explicitly supplies late judgement and all other scheduled activity.
 * @param {any} bundle
 * @param {import("../domain/musical-variants.js").MusicalVariants} selection
 */
export function collectMusicalVariantReservations(bundle, selection) {
  if (!Array.isArray(bundle.packages) || !bundle.packages.length) throw new TypeError("Musical variants require authored packages");
  const timing = bundle.packages[0].package.song.timing;
  const mapBeat = createAuthoredBeatToTimelineMs(timing);
  const timingIdentity = canonicalJson(timing);
  const sourceDurationSeconds = bundle.audioManifest.sourceDurationSeconds;
  const audioEndMs = (sourceDurationSeconds + bundle.audioManifest.edits.leadSeconds) * 1000;
  if (typeof sourceDurationSeconds !== "number" || sourceDurationSeconds <= 0 || !Number.isFinite(audioEndMs) || audioEndMs <= 0 || audioEndMs > maximumAuthoredTimelineMs) throw new RangeError("Musical variants require a known audio endpoint");
  let durationMs = audioEndMs;
  const occupiedIntervalsMs = selection.activityIntervalsMs.map((interval) => ({ ...interval }));
  const chartBindings = [];
  const packageIds = new Set();
  for (const entry of bundle.packages) {
    const pkg = entry.package;
    if (packageIds.has(pkg.packageId)) throw new TypeError("Duplicate musical package binding");
    packageIds.add(pkg.packageId);
    if (canonicalJson(pkg.song.timing) !== timingIdentity) throw new TypeError("Musical variants require identical canonical timing across all difficulties");
    const songDurationMs = pkg.song.durationSec * 1000;
    if (!Number.isFinite(songDurationMs) || songDurationMs <= 0 || songDurationMs > maximumAuthoredTimelineMs) throw new RangeError("Invalid authored song duration");
    durationMs = Math.min(durationMs, songDurationMs);
    const spawnTiming = verifyBeatSaberSpawnTiming(pkg.source.spawnTiming);
    const reactionTimeMs = Number(spawnTiming.reactionTimeMs);
    if (!Array.isArray(pkg.charts) || !pkg.charts.length) throw new TypeError("Musical variants require complete chart reservations");
    const chartIds = [];
    for (const chart of pkg.charts) {
      if (typeof chart.chartId !== "string" || chartIds.includes(chart.chartId) || !Array.isArray(chart.beats)) throw new TypeError("Invalid musical chart binding");
      chartIds.push(chart.chartId);
      // ALL chart activities, not only notes or the selected mode/difficulty.
      for (const beat of chart.beats) {
        if (typeof beat.start !== "number" || (beat.end !== undefined && (typeof beat.end !== "number" || beat.end < beat.start))) throw new TypeError("Invalid musical activity span");
        const startMs = Math.max(0, mapBeat(beat.start) - reactionTimeMs);
        const endMs = mapBeat(beat.end ?? beat.start) + selection.lateJudgementMs;
        if (endMs > maximumAuthoredTimelineMs) throw new RangeError("Activity recovery exceeds supported timeline");
        occupiedIntervalsMs.push({ startMs, endMs });
      }
    }
    chartBindings.push({ packageId: pkg.packageId, packageHash: entry.packageHash, chartIds: chartIds.sort(compare) });
  }
  if (occupiedIntervalsMs.length > 65_536) throw new RangeError("Too many complete musical activity reservations");
  chartBindings.sort((a, b) => compare(a.packageId, b.packageId));
  return { timing, durationMs, occupiedIntervalsMs, chartBindings };
}

/**
 * Called after ordinary conversion/sanity and before the existing bundle store.
 * Strict package validation remains mandatory; the closed annotation schema is
 * separate so it cannot loosen the existing exact song-package fields.
 * @param {any} bundle
 * @param {import("../domain/musical-variants.js").MusicalVariants | undefined} input
 */
export async function annotateMusicalVariants(bundle, input) {
  if (input == null) return;
  const selection = normalizeMusicalVariants(input);
  if (!selection) throw new TypeError("Explicit musical selection required");
  const analysis = bundle.audioManifest?.musicalAnalysis;
  if (analysis?.schema !== "bsgen.musical-analysis" || analysis.schemaVersion !== 1 || analysis.algorithmVersion !== "1.0.0" || analysis.timing?.audioLeadInSeconds !== bundle.audioManifest.edits.leadSeconds) {
    throw new TypeError("Musical variants require baked current aligned analysis");
  }
  for (const entry of bundle.packages ?? []) {
    const validated = await validateAuthoredPackage(entry.package);
    if (!validated.valid || validated.packageHash !== entry.packageHash || entry.packageId !== entry.package.packageId) throw new TypeError("Musical variants require valid unchanged authored package hashes");
  }
  const { timing, durationMs, occupiedIntervalsMs, chartBindings } = collectMusicalVariantReservations(bundle, selection);
  const annotation = {
    schema: "aerobeat.musical-variants", schemaVersion: 1, plannerVersion: selection.version,
    durationMs, policy: structuredClone(selection.policy), lateJudgementMs: selection.lateJudgementMs,
    activityIntervalsMs: structuredClone(selection.activityIntervalsMs), chartBindings,
    plans: selection.variants.map((variant) => bakeMusicalVariantPlan({
      analysis, timing, durationMs, occupiedIntervalsMs, policy: selection.policy, variant,
    })),
  };
  validateMusicalVariantAnnotations(annotation);
  bundle.musicalVariants = annotation;
}
