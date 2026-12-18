// @ts-check
// Optional generation-time annotations. Existing authored charts remain untouched.
import { createAuthoredBeatToTimelineMs, maximumAuthoredTimelineMs } from "@aerobeat/web-contracts/authored-timing";
import { validateMusicalVariantAnnotations, validateAuthoredPackage, verifyBeatSaberSpawnTiming } from "@aerobeat/web-content-authoring";
import { bakeMusicalVariantPlan, bakeMusicalKneePlan } from "@aerobeat/web-content-authoring/musical-variant-planner";
import { phraseStances } from './stance-actions.js';
import { readRulebookMoments } from './selected-rulebook-moments.js';
import { canonicalJson } from "../domain/identity.js";
import { normalizeMusicalVariants, musicalTransitionCueDurationsMs } from "../domain/musical-variants.js";
import { normalizeSelectedMusicalProfile } from "../domain/selected-musical-profile.js";
import { bakeSelectedMusicalAnnotations, selectedMusicalConfiguration, selectedMusicalReservationPolicy } from "./selected-musical-baker.js";

/** @param {string} a @param {string} b */
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

/**
 * Complete common reservations, not gaps in note hit times. The explicit source
 * half-jump reaction time describes visible approach; canonical timing maps the
 * full active span, including tempo changes/stops and long obstacles/knees.
 * The caller explicitly supplies late judgement and all other scheduled activity.
 * @param {any} bundle
 * @param {{activityIntervalsMs: {startMs:number,endMs:number}[],lateJudgementMs:number,useAudioEndpoint?:boolean}} selection
 * @param {{presentationPreludeMs?:number,nativeEarlyMs?:number}} [presentation]
 */
export function collectMusicalVariantReservations(bundle, selection, presentation = {}) {
  if (!Array.isArray(bundle.packages) || !bundle.packages.length) throw new TypeError("Musical variants require authored packages");
  const timing = bundle.packages[0].package.song.timing;
  const mapBeat = createAuthoredBeatToTimelineMs(timing);
  const timingIdentity = canonicalJson(timing);
  const sourceDurationSeconds = bundle.audioManifest.sourceDurationSeconds;
  const audioEndMs = (sourceDurationSeconds + bundle.audioManifest.edits.leadSeconds) * 1000;
  if (typeof sourceDurationSeconds !== "number" || sourceDurationSeconds <= 0 || !Number.isFinite(audioEndMs) || audioEndMs <= 0 || audioEndMs > maximumAuthoredTimelineMs) throw new RangeError("Musical variants require a known audio endpoint");
  let durationMs = audioEndMs;
  const occupiedIntervalsMs = selection.activityIntervalsMs.map((interval) => ({ ...interval }));
  // Additional scheduled/global activity occupies both hands.
  const handActivityIntervalsMs = selection.activityIntervalsMs.map((interval) => ({ ...interval, hands: ["left", "right"] }));
  const chartBindings = [];
  const packageIds = new Set();
  for (const entry of bundle.packages) {
    const pkg = entry.package;
    if (packageIds.has(pkg.packageId)) throw new TypeError("Duplicate musical package binding");
    packageIds.add(pkg.packageId);
    if (canonicalJson(pkg.song.timing) !== timingIdentity) throw new TypeError("Musical variants require identical canonical timing across all difficulties");
    const songDurationMs = pkg.song.durationSec * 1000;
    if (!Number.isFinite(songDurationMs) || songDurationMs <= 0 || songDurationMs > maximumAuthoredTimelineMs) throw new RangeError("Invalid authored song duration");
    if (!selection.useAudioEndpoint) durationMs = Math.min(durationMs, songDurationMs);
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
        const startMs = Math.max(0, mapBeat(beat.start) - Math.max(reactionTimeMs, presentation.nativeEarlyMs ?? 0) - (presentation.presentationPreludeMs ?? 0));
        const endMs = mapBeat(beat.end ?? beat.start) + selection.lateJudgementMs;
        if (endMs > maximumAuthoredTimelineMs) throw new RangeError("Activity recovery exceeds supported timeline");
        occupiedIntervalsMs.push({ startMs, endMs });
        // Canonical notes/arcs/punches carry an explicit hand. Guards, obstacles
        // and other whole-body activity have no singleton hand: reserve both.
        handActivityIntervalsMs.push({ startMs, endMs, hands: beat.hand === "left" || beat.hand === "right" ? [beat.hand] : ["left", "right"] });
      }
    }
    chartBindings.push({ packageId: pkg.packageId, packageHash: entry.packageHash, chartIds: chartIds.sort(compare) });
  }
  if (occupiedIntervalsMs.length > 65_536) throw new RangeError("Too many complete musical activity reservations");
  chartBindings.sort((a, b) => compare(a.packageId, b.packageId));
  return { timing, durationMs, occupiedIntervalsMs, handActivityIntervalsMs, chartBindings };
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
  const selected = input?.profile === 'selected-v1' ? normalizeSelectedMusicalProfile(input) : undefined;
  const selection = selected ? selectedMusicalConfiguration(selected) : normalizeMusicalVariants(input);
  if (!selection) throw new TypeError("Explicit musical selection required");
  const analysis = bundle.audioManifest?.musicalAnalysis;
  if (analysis?.schema !== "bsgen.musical-analysis" || analysis.schemaVersion !== 1 || analysis.algorithmVersion !== "1.0.0" || analysis.timing?.audioLeadInSeconds !== bundle.audioManifest.edits.leadSeconds) {
    throw new TypeError("Musical variants require baked current aligned analysis");
  }
  for (const [index, entry] of (bundle.packages ?? []).entries()) {
    const validated = await validateAuthoredPackage(entry.package);
    const failures = [];
    if (!validated.valid) failures.push(validated.issues[0]?.code ?? 'invalid package');
    if (validated.packageHash !== entry.packageHash) failures.push('hash mismatch');
    if (entry.packageId !== entry.package?.packageId) failures.push('id mismatch');
    if (failures.length) throw new TypeError(`Musical variants require valid unchanged authored package hashes: package[${index}]: ${failures.join(', ')}`);
  }
  const reservations = collectMusicalVariantReservations(bundle, selection, selected ? selectedMusicalReservationPolicy : {});
  if (selected) {
    const annotation = await bakeSelectedMusicalAnnotations(bundle, selected, selection, reservations);
    if (annotation) bundle.musicalVariants = annotation;
    else delete bundle.musicalVariants;
    return;
  }
  const { timing, durationMs, occupiedIntervalsMs, handActivityIntervalsMs, chartBindings } = reservations;
  // Approved knee priority: ordinary and supplied global activity remain
  // authoritative. Generated globals yield to every full knee window across
  // ALL requested profiles sharing the root chart bindings; finish12 stays hard.
  const kneePlans = selection.knees?.profiles.map((hands) => bakeMusicalKneePlan({
    analysis, durationMs, hands, durations: selection.knees.durations, handActivityIntervalsMs,
  }));
  const globalReservations = kneePlans ? [...occupiedIntervalsMs, ...kneePlans.flatMap((plan) =>
    plan.reservations.map(({ startMs, endMs }) => ({ startMs, endMs })))] : occupiedIntervalsMs;
  const typed = selection.version === "3.0.0";
  const plans = selection.variants.map((variant) => {
    const policy = typed ? { ...selection.policy, cueLeadMs: variant === "mixed"
      ? musicalTransitionCueDurationsMs.mode : musicalTransitionCueDurationsMs.turn } : selection.policy;
    const plan = bakeMusicalVariantPlan({
      analysis, timing, durationMs, occupiedIntervalsMs: globalReservations, policy, variant,
    });
    if (!typed) return plan;
    // Existing v3 contract combines selected global kinds. Reserve the entire
    // accepted typed window before the next kind; never trim ordinary activity.
    for (const transition of plan.transitions) globalReservations.push({
      startMs: transition.cueTimeMs, endMs: transition.cutTimeMs + policy.recoveryMs,
    });
    return { ...plan, cueDurationMs: policy.cueLeadMs };
  });
  const annotation = {
    schema: "aerobeat.musical-variants", schemaVersion: typed ? 3 : selection.version === "2.0.0" ? 2 : 1, plannerVersion: selection.version,
    durationMs, policy: structuredClone(selection.policy), lateJudgementMs: selection.lateJudgementMs,
    activityIntervalsMs: structuredClone(selection.activityIntervalsMs), chartBindings, plans,
    ...(kneePlans ? { kneePlans } : {}),
    ...(typed ? { stanceActions: phraseStances(readRulebookMoments(bundle, durationMs).sections,
      plans.find(plan => plan.variant === 'mixed'), durationMs, globalReservations,
      plans.find(plan => plan.variant === 'lane-turns')) } : {}),
  };
  validateMusicalVariantAnnotations(annotation);
  bundle.musicalVariants = annotation;
}
