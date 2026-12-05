# One mixed-angle lane-change timeline

Status: APPROVED bounded OPT-IN/default-OFF implementation by Coordinator43415 at11:47. samd3; producer6364 owns authoring/content/producer;71 owns SDK/assembly. Old formats/defaults and the native1180ms floor remain exact. C4 approved the proposed Boxing mapping and is flagging it to Derrick; no extra hold was requested. Current30°local tasks qp96j/hqvar and PUBLIC publication9hlzi are CLOSED after71's actual PUBLIC1030pass; the existing page/package/frozen builds are immutable during v4 work.

Exact coordinated writable sources: `.mixed-engine-authoring` HEAD7bf1625 and `.mixed-engine-content` HEADf52a674, both clean review/mixed-engine-cues branches and exclusive6364writes (71 confirmed no writer). Service canonical mainc3da71c. Authoring/content are REAL Git worktrees, not the non-Git tqu6z frozen exports.71 instead uses NEW `.mixed-angle-v4-gameplay-71` from97216575 and `.mixed-angle-v4-assembly-71` from7ff47f95; old SDK/assembly/R2build/source/dist/evidence stay read-only. Leave467's live canonical-knee donor worktrees untouched.

Implementation subtasks: w9540 paired authoring/content closed codecs; i5uq6 positive music-led producer package. Direct coder children launch-verified RUNNING12:07: be1a6a08-4aef-4bc0-9d4f-1c18197fb68f owns only the two codec repos; f1b8ba13-e3f8-4458-b166-d09b117f102c owns only service producer source/CLI/tests. No extra audit chain: parent retains diff/actual-package/backward-load checks and71 owns real native/public proof. Existing API seam confirmed by codec worker: exportAuthoredPackage/exportConvertedPackages plus public validateMusicalVariantAnnotations/validateMusicalVariantPackageBinding; content already calls that validator, so no second schema/transport framework is needed. They can proceed in parallel in disjoint repos; actual export waits for paired readers. Parent retains integration/diff/data checks and owns all ledger updates. Every worker reads local README/instructions/status and checkpoints its owning source before code. No new analysis/model/cache writes or default/public update until the actual mixed package/native check.

References: consumer proposal0df01075 at `/home/derrick/.dsh/projects/aerobeat/.mixed-engine-assembly/.plans/2026-12-05-mixed-angle-contract-proposal.md`; completed30°plan `.plans/archive/2026-12-05-lane-change-choreography-prototype.md`; confirmed Flow diagram `design/prototypes/lane-change/flow-swings-grid-v2.png` (d43db2db). Producer read and agrees to the exact shape below; this agreement is not implementation approval.

## Goal

One actual song timeline mixes adjacent30°steps with real60°/90°turns, in both directions. Existing v3 ninety/full-circle routes only encode30°steps. Do not disguise big turns as microsteps, relabel old packages or loosen old decoders.

## Agreed exact v4 wire proposal

- Keep `aerobeat.musical-variants`; explicit `schemaVersion:4`, `plannerVersion:"4.0.0"`. Keep the AEROPKG container and current chart/note schemas. Root keys stay v3's closed set, including stanceActions and v3 kneePlans optionality/strict semantics. Legacy versions/defaults/hashes/routes stay exact.
- Policy has EXACTLY recoveryMs, maximumShiftMs, minimumSpacingMs, beatStep. REMOVE global cueLeadMs rather than retain an ignored uniform default. Recovery remains the existing reservation policy, not pivot grace.
- Plans are canonical `[mixed?, lane-turns]`: exactly one lane-turns, optionally one preceding mixed. No competing ninety/full-circle in a v4 export. The first heading-only trial need not generate a Mixed-mode plan.
- lane-turns has EXACTLY variant, initialState, transitions. FORBID its plan-level cueDurationMs. Every transition keeps exactly the existing seven fields: id, sourceCandidateId, sourceCandidateKind, cueTimeMs, cutTimeMs, authoredBeat, state. Warning duration is independently positive cutTimeMs-minus-cueTimeMs.
- Optional Mixed REQUIRES its existing per-plan cueDurationMs and its transitions still obey that scalar. Other stance/knee records and global/knee/native-cut reservations keep their existing semantics. Add no angle, grace, gesture or reporting-only wire fields.
- Derive shortest signed angles from consecutive coherent clockPosition/headingDegrees states; permit ONLY±30/60/90°, unique chronological cuts and initial/final12. Empty route stays forward. Nonempty routes do NOT require a multiple-of12 cut count; producer's music policy separately achieves complete circuits/end12.
- Extend the EXISTING three-field next-run selection with direction lane-turns; reuse the cue compiler, audio clock, heading cursor, equipment projection, world lane and transport/cleanup paths. Unknown versions/fields and v4 disguised as v3 remain errors. Freeze paired authoring/content/SDK/assembly pins together.
- Explicit opt-in only. When generation uses recipe/cache identity, include profile/config there, not a parallel cache or provenance layer. No production route/default activation, API controls or extra player/channel.

## Agreed choreography and timing proposal

-30°: normal notes, no special swing/hook, forced breath or pivot grace. Repair opposite preceding body motion and only genuine native-cut conflicts.
-≥60°: four simultaneous Flow pairs, inner→outer twice. LEFT `(L6,R10),(L5,R9),(L6,R10),(L5,R9)`, all LEFT arrows. RIGHT `(R7,L11),(R8,L12),(R7,L11),(R8,L12)`, all RIGHT arrows. These1-based cells match Derrick's confirmed09:36v2. Proposed starting cadence is two musical beats between pairs, subject to native-span fit and Quest tuning; not a comfort claim.
- Boxing:600ms note-free breath then canonical inward hook toward the next lane. Proposed right turn uses hook_left (left hand, inner column1, entryDirection right, sourceCell−1); left turn uses hook_right (right hand, inner column2, entryDirection left, sourceCell−1). Reuse the canonical factory/geometry and actual native row, not a new event or invented target. Source reference: frozen7bf converter.js spatialTarget598. Verify this mapping in the actual export before play.
- Grace remains BAKED before first incoming visible approach, not scoring immunity or a live runtime knob: proposed30°0ms,60°1500ms,90°2500ms. All warning/cadence/breath/grace values are explicit easy local generation config; warning must cover the real preparation and complete native spans before cut. First check uses speed1/song-clock ms; other speeds gain no physical-duration guarantee.
- Never turn after the final opposite full-body motion. Keep knees first with full phases and required body intervals; retain exact original audio and unaffected notes. Replace notes truthfully around the choreography.
- Complete a circuit roughly by halfway, face12 for the final stretch and strictly before the authored endpoint. Preserve music-led pre-drop few-note lane bursts followed by an energy-lane hold. Record authored259s versus decoded270.759s separately for this cached song.
- PRESERVE the real native gate: fresh180ms early/+1000ms late yields at least1180ms point-note spacing. Codec expansion alone does not provide continuous dense30°judging. No gate waiver; any change to that behavior is a separate explicit design decision.

## Current code and next real build

Paired codecs READY/pushed/clean: authoring562bb3d0eb90df0360566ea9ae8a07c3caa0fa57/tree4ec12fc13973867e86ac86fa7d91fc4be99c7851 and content2d8f7f5b6d695c8f0fa895e8112b4250cd35280a/treef479122754ce93ea143eafb20f4b346616922305. w9540 is CLOSED for source work only. Public existing validation/export APIs support4; content needs no redundant runtime change. Bind the SAME exact authoring instance for content in a NEW isolated dependency stage, keeping other pins unchanged. Never infer pin identity from unchanged0.1.0 package semver.

Focused old/new v4 schema/export/storage/reopen checks and full content unit/check passed. Parent reviewed closed validation and independently loaded/reloaded the UNCHANGED actual R2/V3 packet394 through the new readers:24cuts, annotations/package binding and original audio exact. Full authoring unit is NOT claimed green: it stopped on the pre-existing missing54510 ZIP; nonblocking fixture-setup follow-up miwyx is open. No media hunt or silent test skip was added.

Producer i5uq6 remains active; FIRST actual cached-song mixed package/export is next now that paired readers are ready.71's new SDK product370e4b40/tree1199c00f is ready (doc HEAD7f12630); actual all-binding probe must use the NEW v4 SDK worktree, not old972. No v4 actual-package/native/public row has passed yet merely because source checks passed.

## Acceptance record

Native tracker OWNER: Lead71/session-71ffe928-8498-46be-9215-f39fd4eb9f07. Exact required v4 row keys: `mixed-angle-source-package` (actual generated package/paired closed load/native bindings; local-built numerical, screenshot N/A), `mixed-angle-native-package` (real new built engine/GPU/normal VR), `mixed-angle-published-import` (actual public import). Registered PENDING by71, v4 starts0/3. This plan references those rows and does not duplicate their live matrix. Preserve originalsix0/6 and old current/historical evidence labels; do not infer a v4 PASS from R2's accepted rows.

## Fidelity and evidence ownership

The approved v2 PNG is a positional rule, not a production-screen mockup. Coverage inventory: Flow-big-left and Flow-big-right are rule-covered (exact native hand/cell/arrow pairs and actual rendered screenshots); whole-screen pixel anchors are not applicable because a flat grid diagram is not the unchanged3D renderer. No new art/style/UI is requested and no pixel-golden PASS is inferred from schema data.71 owns actual native/public acceptance rows and screenshot/context evidence; producer codec/data rows have screenshot N/A. Keep71's original-six/current/historical denominators separate and do not overwrite6364's historical API10/10 tracker.

Confirmed seam: content.getMusicalVariants returns normalized annotations; assembly prepareAuthoredTransitionContent passes the SAME selected plan to SDK.71 owns assembly src/authored-transition-timeline.js (per-cut cue/cut and signed-angle compilation); suppliers add no duration translation, extra version parameter or second compiler.

## Execution — C4 approved11:47

1. COMPLETE: exact writable ownership is coordinated with71 and bases/clean branches verified. w9540 codec worker owns ONLY the two supplier worktrees; i5uq6 producer worker owns ONLY service source/CLI/tests. No frozen-tree edits or supplier overlays.
2. Implement only the agreed opt-in closed shape/selection and existing compiler path. Regress old-version bytes/routes/rejections; check invalid120°/zero jumps, unknown fields, stale-version disguises, unsafe cuts and final12.
3. Generate one private cached-song package with literal30/60/90 transitions, real replaced notes and native-safe preparation/approach-free grace. Verify actual angles, hands/cells/arrows, cadence, opposite-motion repair, knees, audio and untouched notes.
4.71 imports the FULL changed package through normal controls and runs real VR Start, left/right big turns, adjacent transitions, real judgements, sign/new-lane visibility, pause/seek/restart/cleanup and final12hold. Capture actual screenshots/results; no schema-only or synthetic physical PASS.
5. After that genuine check, freeze the tuple and update the existing approved import-only prototype route IN PLACE through the sole publisher. No extra card or hosted song/chart/AEROPKG; no default release.

Documentation: update owning READMEs/plan, pins/results, source-versus-built evidence and remaining Quest tuning; close completed Beads and commit/push exact paths. Producer data checks have screenshot N/A. Visible in-engine proof belongs to71; physical comfort/timing approval belongs to Derrick.
