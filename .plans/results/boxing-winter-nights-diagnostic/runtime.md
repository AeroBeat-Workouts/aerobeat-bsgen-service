# Winter Nights Boxing: bounded runtime diagnosis (h3dir)

## Result and evidence boundary

**Source shows a concrete height-flattening path, but the observed Quest build is not yet bound to it. Valid same-side guards have explicit import, schedule, render and score paths; no general guard-removal filter was found.** These are separate symptoms and may have separate causes.

C4 reports physical Quest Boxing had no blocks and no varied punch heights for Winter Nights daily maps 567, 238a, 16894, 27306. That report is the observation; this worker did not rerun hardware/browser. Expected: authored guards remain visible/scored, and authored punch tiers remain distinct at calibrated heights. No observed difficulty, recipe, chartKeys, package hashes, modifiers, game setup or frozen assembly/dependency tuple has been supplied to this worker as of this report. Therefore this report does **not** establish the observed-build root cause or actual-song event counts.

Read-only sources inspected (paths below relative to `/home/derrick/.dsh/projects/aerobeat/`):

- `aerobeat-web-assembly`, HEAD `240a787190b42634e901744bea7c14ae0885f2ca`. Canonical checkout is divergent and heavily dirty; cited source files below had no working diff against HEAD. This is NOT an observed-release pin.
- `.normal-lane-turns-gameplay-71`, clean detached `89a5c2893de486fbe4e9615febfe46ffcde28373` (G below).
- `aerobeat-web-content`, clean tracked state, `471902d3511058cf6669f3575ffab976c6fc74ef` (C).
- `aerobeat-web-renderer`, clean tracked state, `445e1d18801c522f1ce1a6e6ffc12d54ec23d0ba` (R).
- `aerobeat-web-input`, clean tracked state, `77f52d3ae7f9fb8e0a7ef41cb0278b8b4548d9ba` (I).

Their READMEs were read before tracing. No runtime source/dependency/branch was changed. The similarly named `.lane-change-prototype-review-71` is an evidence directory (build/import-smoke files), not a source repository; an initial Git/README probe failed and it was not treated as a source pin.

## Exact execution path and producer contract

### 1. Import and selection preserve explicit supported beats

C `src/package-content.js:101–135`: Boxing chart `prototype.contractId` is `aerobeat.boxing.prototype.v1`; collider rulesets include `boxing_collider_v1`, `boxing_collider_knee_v1`, `boxing_collider_vr_v1`. Collider charts must OMIT `prototype.recipeId`; legacy Grid/Lanes require one of the exact recipe IDs. Hash validation binds `beats`, `sourceHash`, `rulesetId`, and optional converter profile. Unsupported/hash-invalid content rejects; it is not silently converted to Flow.

C `rejectLegacyCrossedGuards`, `src/package-content.js:694–707`: crossed type/flag/modifier or opposite-hand columns rejects with `crossed_guard_reimport_required`. This rejects a package, not individual valid guards from a playing chart.

C `composeRuntimeVariant`, `src/package-content.js:220–239`: `no_squats` removes squats; `no_weaves` removes weaves; Flow `no_obstacles` removes Flow obstacles. `any_punch`/`cross_body` tag punch modifiers. None of these filters removes ordinary guards or rewrites punch `targetCell`.

Assembly `src/gameplay-mode-selection.js:42–59`: this canonical source chooses collider Boxing by exact ruleset, prefers knee chart when enabled, otherwise existing no-knee chart. It is not evidence of the newer observed VR selection: this source's selector/presentation list does not include the VR ruleset although C and G support it. Do not infer a VR fallback defect from this old canonical selector without the actual frozen assembly.

C `timelineFor`, `src/content-runtime.js:642–655`: every selected chart beat becomes a version3 resolved envelope with exact `authoredBeat`, `eventId`, `variantId`, `chartId`; `centerTimestampMs = beatToTimelineMs(beat.start)`, plus mapped interval bounds for events with `end`. There is no guard/height filter here. Assembly `src/index.js:1841–1853` filters only exact selected variant/chart before configure; if none match it passes through for strict rejection rather than silently configuring empty content.

### 2. Native schedule retains targets or rejects invalid fields

G `normalizeEvents`, `src/session-coordinator.js:2727–2755`: spreads the authored beat into the envelope without changing `spatialTarget` or `guardTarget`, checks unique event IDs and source lineage, requires selected chart/variant identity, validates and sorts by time.

G `validateEventForVariant` / `validateGuardTarget`, lines2783–2819:

- Punch `type` must be one of `straight_left/right`, `hook_left/right`, `uppercut_left/right`; collider punch requires `spatialTarget.targetCell` integer0..11. This row-major 4x3 cell is the native authored height field: `floor(targetCell/4)` = top0/middle1/bottom2. A producer-only height alias does not substitute for this field.
- Guard requires literal `type:"guard"` and `guardTarget.leftCell/rightCell`, each integer0..11, left column0/1, right column2/3, with no `crossed` own field. Renderer additionally requires same-height distinct cells. A different producer word such as `block` is not a supported native action.
- Squat/weave walls are NOT guards. They require source interval, source/gameplay geometry, exact masks and safe-cell checkpoint; obstacle enable/modifier decisions apply to these, not guards.

### 3. Calibration does not erase beats; live tuning can erase height distinctions

I README22–48: camera T-pose captures averaged shoulder Y, `2.5 - 3 * normalizedShoulderY`; retained invalid calibration is not scoring authority. On Quest the relevant transform is Assembly `xrPointToJudge`, `src/xr-equipment-source.js:88–93`: judge Y = `1 + (physicalY - shoulderHeightM)/cellMetres`. Shoulder is judgeY1 by construction, not an authored chart height.

Assembly `boxingHeightTuning`, `src/index.js:2729–2733`: VR uses `{shoulderWorldY:1, offsets:desiredGameSetup.boxingHeightOffsets}`. Camera uses captured shoulder/fallback1. Neither passes `tierSpacingWorldUnits`. Default offsets are ALL ZERO (`src/game-setup-coordinator.js:19–20`). The advance path calls `gameplay.setBoxingHeightTuning(...)` (`src/index.js:2225`).

G `setBoxingHeightTuning` / `boxingTargetCenter`, `src/session-coordinator.js:539–562`: validates exact five offsets, bounded shoulder and optional spacing0..1 atomically. No tuning uses legacy row-reach centers. Once tuning exists, center Y uses shared `boxingTargetHeightWorldY`, `src/boxing-collider-collision.js:155–157`:

`shoulderWorldY + offsets[family] + (1 - floor(cell/4)) * (tierSpacingWorldUnits ?? 0)`.

**Thus omitted spacing flattens every row within each family. With all-zero family offsets, EVERY ordinary punch family and guard anchor is Y1 in this VR caller, regardless of valid authored row.** This is deterministic in these sources, not a guess about calibration quality. Distinct family offsets can create family differences, but cannot restore within-family authored tiers while spacing is zero.

Pure existing-helper arithmetic was run read-only via Node import in G: cells1/5/9 with shoulder1 and zero offsets returned `[1,1,1]` with omitted spacing, `[1.4,1,0.6]` with explicit spacing.4. This is a SYNTHETIC arithmetic check, not actual-song, built-app, or physical acceptance. Existing G plan `.plans/2026-12-03-boxing-shared-height-helper.md:11–14,32` explicitly documents omission/zero compatibility and remaining Assembly integration.

### 4. Visual targets preserve guard identity but override authored Y

Assembly `src/session-render-projection.js`:

- `createSessionTargetIndex:21–62` indexes authored type/time and spawn/bounce/sky timing, including guards.
- `projectSessionTargets:84–157` includes `guard` among supported feedback types, respects spawn/late/feedback windows, has a shared128-target frame cap. Missing spawn timing returns no targets for ALL classes. Only arcs/bursts are explicitly omitted. Neither explains guards alone disappearing without a matching data/timing condition.
- `renderFeedbackTarget:227–231` maps guard to `{kind:"guard",hand:"both",cells:[leftCell,rightCell]}`; punch maps exact family/hand, `cell:spatialTarget.targetCell`, direction from `entryDirection`.

Assembly `rendererFrame`, `src/index.js:2798`: only obstacle kinds are removed by `obstaclesEnabled`. For collider punches/guards/knees, it then supplies `heightWorldY = shoulderWorldY + offsets[family]`, AGAIN omitting authored row. R `targetPositions`, `src/gameplay-scene-model.js:533–561` honors finite supplied `heightWorldY` over row reach, preserves punch X and both guard Xs; `assetForTarget:531` chooses the guard GLB. Same-height left/right guard cells are required; malformed pairs throw, not silently disappear. Bounce/sky Y are additional presentation motion, not distinct target-tier truth.

### 5. Native score supports guards; judgement failure is not content absence

G `evaluateBoxingColliderNotes`, `src/session-coordinator.js:2121–2218`: requires current admitted input/equipment/calibration; skips already judged/ineligible events. Punch target uses original `targetCell` via `boxingTargetCenter`. XR hits also require real velocity/direction (`xrPunchQualifies/At:1347–1363`), not held-hand contact. Hook inward share remains0.4. No proposal here weakens these predicates.

Guard branch2191–2204 uses both authored cells through the same height function and requires BOTH resolved glove sweeps. `guardCountMode:"gesture"` instead uses `evaluateBoxingColliderGestureFrames:2273–2285` with measured guard gesture and checkpoint/default time window. Miss finalization2300–2317 retains the distinct guard deadline. These gates can produce missed guards, not erase scheduled guard icons.

Accepted punches and guards call `recordJudgementAt:2428–2444`; event IDs are consumed once and scores routed through the same bound partition. `updateScore:2471–2484` updates hits/combo/misses and XR partition identity. No guard-specific score omission was found.

## Ranked causes, likelihood and impact

1. **Height flattening at Assembly live-tuning/render boundary:** demonstrated for the inspected sources; HIGH reproducibility whenever those callers run with omitted spacing, and all-zero offsets collapse even inter-family heights. Impact: all authored tier variation becomes one scored/rendered plane. Attribution to this Quest observation remains conditional on frozen source/setup comparison.
2. **Selected producer chart contains zero/few guards:** plausible leading explanation for guard absence because valid guards survive all traced boundaries. NOT proven here; sibling owns actual cached data. Need exact selected difficulty/ruleset/hash, not aggregate guards from another chart in the family. Potential full-song impact.
3. **Wrong/stale family or selected profile:** plausible until actual chartKeys/persistence binding arrives; a chart with guards elsewhere in the family does not prove selected runtime should contain them. Canonical selector predates supported VR path, so it cannot settle this. Potential whole-playlist impact.
4. **Producer guard replacement settings:** Assembly converter settings include `repeatedGuardReplaceChancePercent` (`src/index.js:1717`), default0. Cached server conversion may differ. If actual emitted guards are already replaced, runtime cannot recover them; inspect final bytes and bound converter profile. This is an authoring hypothesis, not a runtime filter finding.
5. **Guard visual crowding/timing or pair error:** possible only if actual positive guards survive import and selection. Inspect the first such event's indexed spawn/late window and real target pair; the128 cap could matter in dense frames but is not a demonstrated normal-use cause. Invalid crossed/pair fields would normally reject/throw rather than yield an otherwise normally playable guard-free chart.
6. **Calibration/direction/scoring failure:** can explain missed punches/guards, not absence of authored events. Lower likelihood for the reported content symptom. No reason to weaken calibration, velocity, timing, two-hand guard, or score guards.

## Unknowns and smallest distinguishing check

No previous fixes were attempted in this task. No actual-song package, observed frozen build, or run diagnostics were available to this lane. Minimal conditions reproducing the SOURCE height issue are two same-family punches with different row cells plus non-null tuning omitting spacing; proving the PHYSICAL incident needs its actual binding.

Next read-only check, owned jointly by parent/Integration and producer: bind observed build/difficulty/recipe/chartKeys/package hash/modifiers/setup to retained frozen source and dependency revisions. Count literal `guard` and target-cell rows **in the exact selected final Boxing chart**, then compare with its selected resolved events. For the first guard, compare authored cells -> resolved envelope -> projected `kind:"guard"` -> two render instances and native outcome. For two same-family different-row punches, evaluate actual frozen tuning/judge/render base Ys. This separates absent producer content, wrong selection, flattened heights and presentation loss without generation or hardware rerun. Do not use a convenient synthetic package as song evidence.

## Smallest conditional proposal (not an implementation request)

If the observed frozen tuple has the demonstrated flattening, Assembly owns the smallest correction: reuse existing public `boxingTargetHeightWorldY` with the approved nonzero tier spacing in live judge tuning, render target Y and aftermath, consistently. Do not change helper's compatibility default, invent a second height formula, alter calibration, or change schemas. Confirm the intended spacing with the owning approved014 path; .4 above is arithmetic illustration, NOT a new physical default.

If exact selected packages contain no guards, runtime changes cannot invent truthful authored blocks. Producer owner should diagnose only the responsible existing guard-conversion/profile rule and propose the smallest data-supported correction; no specific producer patch is justified by this runtime-only evidence.

Required focused regression after approval: actual selected cached song chart through closed load/selection/native configure, positive guard count preservation, first guard both-hand geometry and score, multiple same-family row Y equality between judge/render/aftermath, unchanged zero-spacing compatibility and invalid/crossed rejection, unchanged XR motion/calibration/timing/score identities. Genuine private014 assembled/Quest verification belongs to Integration after separate approval. **Stable0.1.2 unchanged;0.1.3 abandoned; no build40 fix/rerun/promotion or review-button change.**

## Debugging record

Problem: Winter Nights physical Boxing lacks blocks and varied punch heights.
Observed symptom: C4's Quest report; not rerun by this lane.
Root cause: observed build unproven; inspected Assembly flattens authored tiers via omitted spacing and direct render override.
Evidence: exact field/function chain above; synthetic existing-helper arithmetic only.
Failed approaches: none; non-source evidence-directory probe discarded.
Corrective action: evidence-only; conditional shared-helper Assembly integration, producer action only after actual guard counts.
Verification test: compare same exact selected song bytes and frozen source at each field boundary, then approved014 genuine product check.
Related components: content timeline/variant selection, gameplay native Boxing, Assembly height tuning/render projection, renderer target positions, XR calibration.
Remaining uncertainty: observed tuple/setup/selected final data and actual first-guard boundary.
