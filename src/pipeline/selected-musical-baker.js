// @ts-check
// Selected-v1 CPU bake over the immutable analyzed base; only approved selected
// big-turn windows produce a changed derived family. Raw/audio remain exact.
import { bakeMusicalVariantPlan, bakeMusicalKneePlan } from '@aerobeat/web-content-authoring/musical-variant-planner';
import { validateMusicalVariantAnnotations } from '@aerobeat/web-content-authoring';
import { musicalTransitionCueDurationsMs } from '../domain/musical-variants.js';
import { fitSelectedBigTurnWindows, mapSelectedNinetyRoute, selectedBigTurnProtectedSpans } from './selected-musical-windows.js';

// Private generation policy, not request fields or runtime immunity. Normal renderer
// defaultTestPresentationConfig uses prelude1000; native early180/late1000 remain.
// Genuine90 warnings use71-approved4500ms below; old30degree cues stay600ms.
export const selectedMusicalReservationPolicy = Object.freeze({ presentationPreludeMs: 1000, nativeEarlyMs: 180 });
export function selectedMusicalConfiguration(selection) {
  return {
    policy: { cueLeadMs: musicalTransitionCueDurationsMs.mode, recoveryMs: selection.lane === '90' ? 2500 : 500, maximumShiftMs: 2000, minimumSpacingMs: 8000, beatStep: 0.25 },
    lateJudgementMs: 1000, activityIntervalsMs: [],
    ...(selection.knees ? { knees: { profiles: [['left'], ['left', 'right'], ['right']], durations: { prepareMs: 2000, holdMs: 600, descentMs: 600, recoveryMs: 800 } } } : {}),
  };
}

/** Use the EXISTING musical candidate/grid/safety planner, then assign genuine
 * 90degree out/return states. No new timing search or mislabeled old ninety.
 * An unmatched trailing opportunity is omitted; no return is manufactured.
 */
export function bakeSelectedNinetyPlan(input) {
  const opportunities = bakeMusicalVariantPlan({ ...input, variant: 'mixed' });
  return mapSelectedNinetyRoute(opportunities.transitions, input.durationMs);
}

/** Called only with the strict normalized DTO and complete normal reservations. */
export async function bakeSelectedMusicalAnnotations(bundle, selection, configuration, reservations) {
  const { timing, durationMs, occupiedIntervalsMs, handActivityIntervalsMs, chartBindings } = reservations;
  const analysis = bundle.audioManifest.musicalAnalysis;
  const kneePlans = configuration.knees?.profiles.map((hands) => bakeMusicalKneePlan({ analysis, durationMs, hands, durations: configuration.knees.durations, handActivityIntervalsMs }));
  const globalReservations = [...occupiedIntervalsMs, ...(kneePlans ?? []).flatMap((plan) => plan.reservations.map(({ startMs, endMs }) => ({ startMs, endMs })))];
  // When mode and heading coexist, share musical opportunities rather than let
  // an all-candidate Mixed plan consume every lane opportunity. The existing
  // planner still owns timing, bounded shifts and all safety admission.
  let modeAnalysis = analysis, laneAnalysis = analysis;
  if (selection.mode === 'mixed' && selection.lane !== 'off') {
    const opportunities = bakeMusicalVariantPlan({ analysis, timing, durationMs, occupiedIntervalsMs: globalReservations,
      policy: { ...configuration.policy, cueLeadMs: musicalTransitionCueDurationsMs.mode }, variant: 'mixed' });
    const modeKeys = new Set(opportunities.transitions.filter((_, index) => index % 3 === 0).map((cut) => `${cut.sourceCandidateKind}:${cut.sourceCandidateId}`));
    const subset = (mode) => ({ ...analysis,
      sections: analysis.sections.filter((entry) => modeKeys.has(`section:${entry.id}`) === mode),
      drops: analysis.drops.filter((entry) => modeKeys.has(`drop:${entry.id}`) === mode),
    });
    modeAnalysis = subset(true); laneAnalysis = subset(false);
  }
  const plans = [];
  let selectedPackages = bundle.packages;
  const add = (plan, cueDurationMs) => {
    for (const cut of plan.transitions) globalReservations.push({ startMs: cut.cueTimeMs, endMs: cut.cutTimeMs + configuration.policy.recoveryMs });
    plans.push(cueDurationMs === undefined ? plan : { ...plan, cueDurationMs });
  };
  if (selection.mode === 'mixed') {
    const policy = { ...configuration.policy, cueLeadMs: musicalTransitionCueDurationsMs.mode };
    add(bakeMusicalVariantPlan({ analysis: modeAnalysis, timing, durationMs, occupiedIntervalsMs: globalReservations, policy, variant: 'mixed' }), policy.cueLeadMs);
  }
  if (selection.lane !== 'off') {
    const policy = { ...configuration.policy, cueLeadMs: selection.lane === '90' ? 4500 : musicalTransitionCueDurationsMs.turn };
    const mixedPlan = plans.find(plan => plan.variant === 'mixed');
    const occupied = selection.lane === '90' ? selectedBigTurnProtectedSpans(bundle, configuration, kneePlans, mixedPlan) : globalReservations;
    const input = { analysis: laneAnalysis, timing, durationMs, occupiedIntervalsMs: occupied, policy };
    let plan;
    if (selection.lane === '90') {
      const candidates = bakeSelectedNinetyPlan(input);
      const fitted = await fitSelectedBigTurnWindows(bundle, selection, configuration, kneePlans, mixedPlan, candidates.transitions, durationMs);
      plan = fitted.plan; selectedPackages = fitted.packages;
    } else plan = bakeMusicalVariantPlan({ ...input, variant: 'full-circle' });
    // Expected musical no-gap is a VALID negative result, not a failed base job.
    // Keep a closed empty route and all accepted Mixed/knees. Existing pipeline
    // selectedMetadata reports false + the exact unavailable message; hosts must
    // not activate/count this empty route as positive or silently change intent.
    add(plan, selection.lane === '90' ? undefined : policy.cueLeadMs);
  }
  if (!plans.length) {
    if (!kneePlans) return undefined;
    // 71-confirmed existing v3 carrier: annotations never auto-activate it.
    // Flow/Boxing laneoff callers clear authored selection with null, then use
    // normal selected-knee composition. This is NOT a positive360 route.
    add({ variant: 'full-circle', initialState: { clockPosition: 12, headingDegrees: 0 }, transitions: [] }, musicalTransitionCueDurationsMs.turn);
  }
  const v4 = selection.lane === '90';
  const { cueLeadMs: removedLead, ...v4Policy } = configuration.policy;
  const annotation = { schema: 'aerobeat.musical-variants', schemaVersion: v4 ? 4 : 3, plannerVersion: v4 ? '4.0.0' : '3.0.0',
    durationMs, policy: v4 ? v4Policy : { ...configuration.policy }, lateJudgementMs: configuration.lateJudgementMs,
    activityIntervalsMs: configuration.activityIntervalsMs.map((span) => ({ ...span })), chartBindings: chartBindings.map(binding => ({ ...binding,
      packageHash: selectedPackages.find(entry => entry.packageId === binding.packageId).packageHash })), plans,
    stanceActions: [], ...(kneePlans ? { kneePlans } : {}),
  };
  validateMusicalVariantAnnotations(annotation);
  bundle.packages = selectedPackages;
  return annotation;
}
