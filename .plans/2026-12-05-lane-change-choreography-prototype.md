# Local lane-change choreography prototype

Status: APPROVED prototype intent from Derrick08:53 through C4. Owner6364, Bead qp96j; consumer71 plays the resulting private package. No default activation or public release. This supersedes the earlier requirement to find empty ordinary-note gaps, not knee protection.

## Proposed behavior

- Use the existing approved6b55 cache/audio and normal content/export helpers. Generate30° steps, aiming for a complete circuit near halfway, another complete circuit by about85%, then hold12 for the final15%. Always finish a complete circuit at12 strictly before the authored end; no partial tail.
- Each turn REPLACES ordinary notes in its declared preparation/gesture/pivot window. Notes outside those windows stay exact. Bake knees first; never remove/retime a knee or overlap any full knee preparation-to-recovery window. Move a turn block instead.
- FLOW: four simultaneous left+right swing pairs directed toward the next lane. The current strict package grid is4columns×3rows, not four separate centre rows. Proposed trial mapping: turn-side two adjacent edge cells, row sequence middle→upper→lower→middle. This mapping is explicit for C4 feedback; do not expand the schema silently.
- BOXING:600ms note-free breath, then one existing left/right hook that turns the body toward the next lane. Reuse canonical hook geometry/hand rules.
- Pivot grace proposal:1000ms for30°,2500ms for90°. Grace starts after the outgoing gesture/turn; the new lane's first visible approach must start after grace, not merely its hit time. Keep the supported30° announcing cue initially;90° is a timing proposal, not required in the first package.
- Before one suitable cached musical drop, cluster a few30° lane changes with only2–4 ordinary notes per lane between turn blocks; hold the drop lane for at least8s. Derive the drop and beat alignment from the actual cached analysis. Keep the same complete-circuit/end12 and knees-first rules.

## Smallest implementation and checks

1. Checkpoint this plan. Original producer worker f1b implements one isolated LOCAL prototype entry using existing authoring/grid/timing/knee/export helpers and the existing runtime package format. No production default/API/cache setting, shared link or validator relaxation; no new analysis/model/download/spend.
2. Generate one private prototype package on6b55, with Flow/Boxing choreography and actual turn/replacement-window metadata. Preserve original audio. Recompute normal changed chart/package identities and source trace truthfully; do not pretend replaced notes are original.
3. Run focused tests for gestures, pivot approach timing, protected knee windows, exact notes outside replacement windows, pre-drop hold, complete12-step circuits and strict end12. Strict export/load/reload must pass. No unrelated403suite or synthetic substitute for the actual package.
4. Parent reviews the changed data/safety boundary and hands71 the exact package path/SHA/pins, selected drop/turn times and replacement counts.71 owns in-engine play/FOV/sign visibility and physical feedback; do not claim those from data tests.
5. Record outcomes/limitations, commit and push owned source/tests/docs only, close the bounded task and archive when delivered. Keep copyrighted audio/package private and the old9586/negative artifacts unchanged. Further design changes remain with C4/Derrick.

Screenshot N/A for producer data; the genuine consumer check is71's real in-engine run. Old goal717's human hold remains untouched; execution uses this plan, Beads and taskwatch.
