# Diagnosis: incoming sky-prelude mesh appears before big-turn grace ends

Status: COMPLETE — causal diagnosis was committed before code; corrected840b passed BOTH full actual native modes. Owner71 Flow1131 exit0/5m48.768s(case20261205T185757Z-3702045) and Boxing1134 exit0/5m44.037s(case20261205T190533Z-3710957) verify all14GPU/natural routes/end12/preparation judgments/real score/actual1500-2500msgraces/heldbody/audio/fulltransport/freshnormalrestart/cleanup on unchanged3899/370/562/2d/731/29. Driver-only ordinaryTpose65a53/Boxshadow726 corrections did not change product/data/observer/gates. Parent1ggl0 CLOSED normally; q3rtv/samd3 retain actual public verification. Not physical Quest/original-six approval; failed03c evidence remains failed. Bug1ggl0 is parent6364-owned; worker ledger READ ONLY. Master checkpoint95fa28e and frozen consumer/observer are read-only.03c's rendered-grace claim FAILED; prior numerical PASS is not native acceptance.

## Exact observed failure

Valid actual Flow1107 result: `.mixed-angle-prototype-review-71/qa/20261205T180523Z-3682847/native/result.json:7990` reports incoming Flow event118:0 in the CURRENT gameplay-camera opaque/transparent draw candidates at125250.33333333334ms. Cut0014 is123924.41860465116ms; requested60° grace ends125424.41860465116ms. The mesh is174.08527131782ms early. Enabled directional-arrow GLB world AABB center is(1.4999999851,8.9842519760,-5.6491627693), half extents(.3900000006,.3900000155,.0900000036).

This is actual enabled target-root/mesh admission after current camera frustum culling, not raw model alpha, rawY, flat projection or visibleThisFrame. The earlier raw-alpha124514 sample was offscreen and is not the failure metric. failure.png is an END frame near215s/score8700, not an image of the125s failure; it is not used to infer the offending camera view. All14 GPU cues/score8700 otherwise ran.

## Expected behavior

For a big cutT with1500/2500ms graceG, no incoming ordinary target should be admitted to the actual gameplay camera target layer while T<=now<T+G. Keep requestedG, exact14turn times/angles/cues/preparation, knees, native180/+1000, original audio and unaffected notes. Adjacent30° remains zero extra grace/choreography. Source tests are not a native PASS.

## Execution path

1. Service `src/prototype/lane-change-choreography.js` removes original ordinary notes around big preparation/grace using noteSpan.start=max(0,C-reactionTimeMs). CLI and mixed-angle tests use that same nominal boundary for their 'first visible' check.
2. Frozen assembly `gameplay-visual-runtime.js:38–51` selects normal spawn distance from original reaction time when override is disabled. `index.js:3593–3618` passes distance/worldUnitsPerMs and sky-prelude configuration to `createSessionTargetIndex`.
3. Frozen `session-render-projection.js:20–40` sets normalSpawn=C-normalLead and skyPreludeStart=normalSpawn-1000 for this actual prelude configuration; indexed targets carry BOTH timestamps. This source is under `.mixed-angle-prototype-review-71/build/aerobeat-web-assembly/src/`.
4. Frozen renderer `gameplay-scene-model.js:399–402` permits an unresolved target from skyPreludeStart, NOT only normalSpawn. `iconRenderPosition:501–516` adds the actual sky offset to the final body/reach baseY and uses timestamp-derivedZ. `test-presentation-config.js:30,37–40` gives50WU/1000ms/in_out_sine prelude.
5. `renderer-facade.js:1044–1067` disables pools each frame, enables/stages current objects by object.id and parents their real GLBs under gameplayRoot. Lines194–202 rotate that lane around the calibrated body pivot; world/HMD/camera and real mesh extent determine actual camera admission.
6. VALID observer a4fb6bd1, `.mixed-angle-v4-assembly-71/scripts/e2e-generated-typed-transition-review.mjs:114–127,484–496`, reads r.cameraEntity.camera and gameplayTargetLayer.getCulledInstances(camera.camera), matches enabled assetPools roots/object.id and checks mesh membership in opaque/transparent lists. It found a REAL early submission.

## Causal root and exact arithmetic

03c Flow chart beat118 is a right-hand note at authored beat361.75/placement3 (direction0). CanonicalC=126191.86046511628ms; original reactionR=697.6744186046512ms.

- Service nominal first approach C-R=125494.18604651162ms,69.76744186046ms AFTER grace end. Thus all old numerical checks pass.
- Actual normalSpawn is that same125494.18604651162ms, but skyPreludeStart is124494.18604651162ms.
- At the observed125250.33333333334ms, the target is already756.14728682172ms into its1000ms prelude,243.85271317828ms BEFORE normalSpawn.
- q=.7561472868217243; skyY=50*(1-(1-cos(pi*q))/2)=6.984252207710911WU. Base gridY2 plus skyY=8.984252207710911WU, matching the recorded icon/AABB center to float precision. Z=(now-C)*.006=-5.649162790697592WU, also matching the actual result.

The source bug is equating NORMAL lane join/nominal reaction start with EARLIEST renderable approach. It omits the actual sky-prelude interval. A mesh can enter the actual XR frustum during that interval, before its normal join. The arithmetic reproduces actual position; this is not a guessed camera threshold. Geometry/calibration/mesh half extents determine which part of the prelude is visible, so a padding value tuned only to174ms from one sample is not justified.

## Alternatives, ranked

1. Omitted sky prelude: confirmed by exact timestamp/Y/Z reproduction and the renderer hard-gate source.
2. Camera/mesh extent/height variation: real contributor to the actual crossing time, not an alternative to the omission. It explains why high rawY does not prove invisibility.
3. Raw-alpha/offscreen observer bug: contradicted for this a4 result by current camera/layer/root/mesh membership. Earlier raw-alpha evidence alone was insufficient.
4. Bad authored timing/audio offset: contradicted by matching canonicalC, originalR and exact actualZ/Y. No new analysis/retiming is warranted.
5. Native180/+1000 or knees: unrelated to this early visual submission; those judging/fullphase checks remain mandatory and unchanged.

## Why nine numerical checks missed it

The CLI, producer and data test reused C-R as 'first visible'. Their common premise was wrong, so agreement was correlated rather than independent. Geometry tests covered hands/cells/arrows, not current-camera mesh admission. Native configureAuthoredHeadingPlan checks active/late judging windows, NOT prelude visibility. No rendered-camera assertion was run by the producer. This is the first actual visibility correction; no prior padding fix was attempted.03c structural/codec/native-binding results remain historical, but rendered grace is FAIL and cannot be counted as passing.

## Unknowns and limits

The exact earliest frustum crossing for every target/body/HMD and the independent Boxing1115 result are not known. The end-frame PNG cannot resolve that.71 must rerun the frozen current-camera observer on the replacement for actual Flow+Boxing acceptance. No camera/FOV/extent simulator will be built as acceptance. No guarantee is claimed for arbitrary presentation overrides/speeds; the affected frozen run has override disabled, prelude1000ms, speed1. Existing decoded270.759s versus authored259s axes remain separate.

## Minimal reproduction

Use unchanged03c actual Flow event118, cut123924.41860465116 and current run configuration. Old source calculation says125494.186>T+1500 and passes. Actual renderer can stage the object from124494.186; the recorded real camera admits it at125250.333<T+1500 and fails. This distinguishes omitted-prelude behavior from a chart-offset error without substituting a projection simulator for native proof.

## Proposed verification BEFORE fix

Keep03c/evidence immutable. Add a regression using its actual event and frozen assembly's EXISTING createSessionTargetIndex: it must reproduce normalSpawn125494.186 and skyPreludeStart124494.186 and explain why the old nominal check passes despite the recorded admission. For the replacement, use that same existing index on ACTUAL normalized incoming events and require no ordinary target to be eligible for scene-object creation before requested grace ends. This is a conservative source availability check, NOT a camera-visibility PASS. Preserve exact plans/preparation/knees and verify only incoming ordinary conflicts changed; run affected9 checks plus regression/all4 unchanged SDK bindings.71 then runs the SAME actual camera observer; only that can establish the native result.

## Smallest conservative fix

KeepG1500/2500 and all cue/cut/preparation times. Add one explicit LOCAL generation-only incoming-sky-prelude lead1000ms, derived from the affected frozen presentation configuration—not an arbitrary174ms pad or wire/runtime knob. Only after BIG cuts, additionally remove incoming original ordinary point targets whose normal C-R is already beyondT+G but whose actual earliest model hard-gate C-R-1000 is beforeT+G. Use exact original-note index selectors, not an enlarged blanket warning window, so preparation, previous contacts, small turns and innocent neighbors remain exact. Existing full knee/body protection stays unchanged.

Why sufficient conservatively: before skyPreludeStart, the unchanged renderer emits no unresolved icon and disables unused pooled roots every frame; therefore no camera, lane transform or finite GLB extent can submit that nonexistent incoming icon. Waiting through the entire known prelude avoids inventing a frustum crossing estimator. It may withhold a target that would have remained offscreen longer; disclose this conservative baked data clearance and let71 measure the real replacement. Only necessary incoming eligibility conflicts are selected; no global padding/default/schema/codec/render/camera/test gate is altered.

## Debugging record

Problem: big-turn incoming visual grace violated by actual camera-admitted sky-prelude mesh.
Observed symptom: event118 at125250.333ms,174.085ms before grace125424.419ms; actual AABB recorded.
Root cause: producer/CLI/test treat C-R normal join as first appearance and omit1000ms sky prelude.
Evidence: actual a4 camera-layer result plus exact C/normal/sky/Y/Z arithmetic and frozen renderer gate.
Failed approaches: old shared nominal-span proof; no padding fix attempted.
Corrective action: generation-only actual-prelude availability fence, exact incoming-only selectors, same14turn/prep/knee/audio data.
Verification test: actual03c counterexample/existing frozen target index; replacement availability+affected9/native bindings; final SAME observer Flow+Boxing by71.
Related files/components: service prototype pipeline/CLI/tests; frozen assembly target index and renderer gate (READ ONLY).
Remaining uncertainty: actual replacement current-camera visibility and physical timing/comfort until71/Derrick review; source checks do not earn native PASS.

## Independent Boxing1115 reconciliation (arrived after generic correction)

No new producer patch or bake is needed. The SAME03c cut0014 failed the SAME valid
camera-layer metric for `boxing-uppercut-right-21c7a8ee668b:0` at125239.66666666667ms,
184.75193798449ms before125424.41860465116ms. Actual result is
`.mixed-angle-prototype-review-71/qa/20261205T181538Z-3687943/native/result.json:8036`.
World AABB center(.4999999851,8.3414659500,-5.7131628990), half extents
(.3900000006,.3900000155,.0900000036); actual model positionY8.34146623188143.

This is an ordinary uppercut_right at beat361.75/center126191.86046511628ms,
targetCell6 (middle row), not a preparation hook. Thus the SAME normalSpawn
125494.18604651162 and skyPreludeStart124494.18604651162 apply. At observedBoxing
125239.66666666667ms, q=.74548062015505; actual50WU/in_out_sine sky offset is
7.5750922262843465WU and Z=-5.713162790697621WU, matching the record. The modelY
implies a calibrated baseY.76637400559708, not Flow's fixed base2. Frozen
boxing-collider-collision.js155–158 uses shoulderWorldY+family offset for targetCell6
row1; assembly index.js3618 passes that live calibrated height into the renderer.
This explains why copying a Flow row/camera174ms padding would be unjustified.
No frustum threshold is inferred from the highY alone; actual draw-list membership
and finite mesh extent establish the observed visibility.

The already-built840b generic correction applied to ALL four chart bindings and
selected this exact original uppercut as an incoming prelude conflict. Its new
Boxing first-model eligibility at this seam is125627.90697674418ms, AFTER grace;
Flow is125540.69767441861ms. The original34 extra removals already include both
observed cases. Add both actual counterexamples to the focused source regression
and rerun only that affected regression on the UNCHANGED840b packet. Do not rebake,
change any pin/config/producer/observer, or count this source reconciliation as
native acceptance.71's same frozen Flow+Boxing reruns remain decisive.
