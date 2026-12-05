# One mixed-angle lane-change timeline

Status: DRAFT / PLANNING ONLY. Bead samd3; producer6364 + consumer71; Coordinator43415. C4 requested this next slice09:12. No schema, SDK, default, release or paid-work implementation is authorized by this draft. R2/final394 now passed71's actual local Flow24-cue/transport run; local tasks qp96j/hqvar are closed and import-only publication9hlzi is active. This draft still needs71/C4 review before any new contract implementation.

## Goal and observed need

Deliver one real song timeline mixing adjacent30°steps with actual60°/90°turns. Existing v3 full-circle/ninety sequences cannot express that; the namedninety profile actually uses30°bounces. Never disguise a big turn as rapid microsteps or loosen an old decoder.

## Smallest proposed contract

- Add one explicitly selected, paired producer/consumer annotation version (proposed v4) and one choreography heading-plan kind. Keep the AEROPKG container and current chart/note schemas. Old v1/v2/v3 parsing, hashes and default recipes stay exact.
- Reuse existing cueTimeMs, cutTimeMs and clock/heading state. Derive actual signed angle changes from consecutive states and warning duration from cut-minus-cue; do not add duplicate angle, gesture or live-grace fields merely for reporting.
- First mixed slice supports30/60/90°steps, both directions, one heading timeline per export.71 and producer must settle the exact closed v4 root-policy/per-plan duration shape before code, since v3 assumes uniform cue duration. Freeze their paired pins together.
- Keep grace baked into actual note-visible timing. Easy local producer config controls warning, swing cadence, breath and grace; no new API/settings UI.30°has no special gesture/breath/grace; proposed60°1500ms/90°2500ms remain Quest-tuning values, not comfort approval.

## Choreography and safety

- For≥60°only: four paired Flow swings using confirmed `design/prototypes/lane-change/flow-swings-grid-v2.png` (d43db2db), or Boxing breath followed by a canonical hook toward the next lane. Propose inner→outer pair twice, ending at the turn-side edge; sequence/cadence must be explicit in the implementation plan.
- Flow1-basedLEFT: L-red5/6 above R-blue9/10, arrowsLEFT. RIGHT: R-blue7/8 above L-red11/12, arrowsRIGHT. Geometry was confirmed by Derrick09:36; the diagram is a positional rule, not a screenshot golden.
- Never follow the final opposite full-body motion with a turn. Keep knees first with complete phases, required body intervals and exact original audio. Declare replacements truthfully and retain unaffected notes.
- Complete a circuit roughly by halfway, face12 before the final stretch and strictly before the authored endpoint. Pre-drop rapid adjacent changes/few notes then a long energy-lane hold remain music-led. Record authored259s and measured decoded270.759s separately for this cached song.
- Preserve the existing native cut gate. Its180ms early/1000ms late bounds impose≥1180ms point-note spacing; codec expansion alone does NOT provide continuous dense30°judging. Any change to that runtime rule is a separate explicit design decision, never bundled silently into a decoder change.

## Executable sequence after approval

1.71 and producer agree minimal versioned fields, actual-angle validation, uniform-duration replacement and exact owning worktrees; update this draft and obtain C4's implementation disposition.
2. Implement only the paired authoring/consumer change and opt-in producer path, with old-version/backward-identity regressions. No frozen-tree edit or default activation.
3. Generate one private cached-song mixed package. Verify actual angles, warning durations, big-only gestures/grace, opposite-motion repair, knees, native spans, untouched notes/audio and end12.
4.71 imports the FULL changed package and runs real normal VR Start, left/right big turns, adjacent transitions, sign/new-lane visibility and final forward hold. Use actual screenshots and results; no schema-only or synthetic physical PASS.
5. After the genuine check, freeze the supplier tuple and update the already approved import-only prototype route in place through the sole publisher. No hosted song/chart/AEROPKG or extra card; no default release.

Documentation: update owning READMEs and this plan, record pins/results and remaining Quest tuning, close completed Beads, commit/push exact owned paths. Source/data checks have screenshot N/A; actual visible/physical acceptance remains71/Derrick's, not this draft.
