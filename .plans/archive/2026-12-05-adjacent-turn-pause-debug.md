# Diagnosis: adjacent30° turns create unwanted note pauses

Status: RESOLVED for the approved local30°prototype; hqvar closed. R2/final394 keeps the original349ms dense contacts by moving the cut into an existing safe gap, not clearing full visual/warning windows. All4native API bindings pass onSDK972 and71's actual compiled Flow24-cue/transport run passes1017. Remaining native-required1.4–2s spacing is disclosed; no physical/zero-pause/knee proof. Source7aa764f/results809a8f5 are pushed. The diagnosis below is historical, not a request to rerun or weaken native protection.

## Exact observed failure

Parent compared the ACTUAL6b55 R1 converted charts with the original, using the existing canonical authored beat-to-timeline mapper. At the ordinary Flow cut124273.2558ms, original adjacent contacts are124186.0465→124534.8837ms (348.8372ms gap). R1 contacts are122441.8605→125232.5581ms (2790.6977ms gap). Several other dense cuts similarly grow from174–698ms to2.7–4.8s. Metadata says forcedBreathMs=0, but actual notes demonstrate a pause. This is source/data behavior, not a claimed engine observation.

## Expected behavior

Derrick08:59: adjacent30° changes have no special choreography and little or no break. Ordinary notes should continue unless an actual opposite-body-motion correction or the explicitly requested pre-drop thinning requires an edit. Keep full knee/body protection.

## Execution path and root cause

buildLaneChangePrototype in src/prototype/lane-change-choreography.js adds a window for EVERY adjacent turn at line99, from cueTimeMs to cutTimeMs+turnRecoveryMs. applyPrototypeEdits in choreography-package.js removes every ordinary beat whose FULL visible-approach→active→1000ms-late support intersects that window. A600ms warning therefore removes notes with contacts well before and after the cut. This carries the old empty-gap assumption into the new normal-adjacent behavior. Opposite-motion repair windows can also remove unaffected neighboring notes unless they are retained/re-added.

## Alternatives and unknowns

Natural song gaps explain some unchanged long pauses, but not the dense124273ms example; the same original chart has a349ms gap there. A timing-map error is contradicted by using the same canonical map on both actual packages. Knee/body protection is not the cause at124s: knees occupy64800–68800ms and this real input has no obstacle/body beats. Actual in-engine overlapping-heading behavior remains for71 to check; no new runtime grace field is assumed.

## Previous fixes

None. This is the first genuine prototype build and the first parent cadence comparison. Passing schema/load tests and zero nominal grace did not check actual adjacent contact continuity.

## Minimal reproduction and proposed verification

Load original .tmp/typed-knee-priority-6b55-Hard/converted.json and R1 .tmp/choreography-prototype-6b55-30-r1/converted.json. Compare sorted Flow note contact times around124273.2558ms using createAuthoredBeatToTimelineMs. Inspect other non-burst dense cuts. Add a focused regression ensuring a normal30°cue itself removes no ordinary notes; intentional pre-drop and opposite-motion edits remain explicit. Verify the ACTUAL corrected export, not only a synthetic count or nominal0ms grace.

## Native consumer boundary — new source finding09:40

Consumer71 reports session-coordinator.js authoredEventSpan2605–2621 uses the native active interval plus timingWindow/offscreen late deadline, NOT the full visual approach. configureAuthoredHeadingPlan432–434 rejects a cut inside selected spans. Preserve that existing gate. Parent requested the exact source path/current numeric inputs; do not guess those or claim that keeping every active note across a cut is safe. R2's normal imported Start will check the real binding.

## Recommended smallest fix

Remove the generic full-visual-approach/warning clearance. Retain ordinary notes wherever the actual native cut bounds allow; shift the cut or minimally replace actual native conflicts rather than blindly retaining unsafe active spans. Reuse existing timing/bounds, not a new parallel runtime policy. Limit opposite-motion correction to offending notes, or retain unchanged neighbors when using a windowed edit. Preserve pre-drop thinning, full knee/body reservations, audio and exact notes outside edits. Report actual residual contact gaps rather than a nominal zero-grace claim. Re-export to a NEW R2 directory; keep R1 unchanged. Repeat only affected prototype checks and hand71 the corrected packet for genuine normal Start. If the real native bounds prevent the intended little/no break, report that concrete design constraint without weakening the gate.

## Debugging record

Problem: forced pauses around normal adjacent30°cuts.
Observed symptom:349ms original Flow gap becomes2791ms at124273ms.
Root cause: blanket cue-window deletion expands over full note support.
Evidence: actual original/R1 data comparison; planner line99 and helper full-span intersection.
Failed approaches: none; first-build metadata did not measure rhythm continuity.
Corrective action: remove generic adjacent clearing; preserve nonoffending repair neighbors.
Verification test: affected real export/contact continuity, focused regression, then71 engine run.
Related files/components: local prototype planner, package edit helper, focused prototype tests.
Remaining uncertainty: actual engine/FOV/physical behavior remains unproven.
