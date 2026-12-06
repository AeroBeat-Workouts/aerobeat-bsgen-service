# Recording participant kinds and player-only Start

Approved bounded patch from parent6919e8bbfc53fd4c5f55599f5ed1110db39fa000. Owner: session-fd9f091f-71f8-4f43-a97a-a95ef6062c20; Bead aerobeat-web-assembly-ejzjm.2. Isolated worktree .backend2-recording-roles; push review/backend2-recording-roles. Root paired QA observed dedicated front camera auto-start racing VR/side registration.

## Contract
Registration accepts additive kind player|camera. Missing kind infers player only from role player, otherwise camera. Validate provided kind and refuse camera+role player. Store kind and authorize Start from that stored value, never Start body claims. A single player+front participant must still start, upload, finalize and save video. Video eligibility remains front/side role, regardless of participant kind; VR player-only can start with ready dedicated front/side cameras. No two-tab requirement or unique-player gate.

## Steps
1. Add minimal kind validation/storage and stored-player Start guard in workout-recordings domain.
2. Extend existing TCP HTTP tests and helper: deny dedicated front/side Start without state/controller changes; test body kind spoofing, combined one-page full media save, and VR plus ready cameras. Preserve existing gates and runner.
3. Run focused existing HTTP tests and normal full checks using existing pinned dependency target and ignored synthetic ZIP fixture.
4. Update README contract, inspect scoped diff, commit explicit files, push and verify remote hash. Parent/worker3 review/integrate; never cherry-pick into their live trees.

## Boundaries
Only domain register/start/command kind lines, relevant HTTP test/helper, README and this plan. No controller-end, pause clock/math, cap/budget, processor, CLI, vendor, deploy, credential or Ghost changes. Do not restart ac7-owned19455. Worker3's concurrent tree is untouched. This is local source/API evidence; parent owns combined-model and installed paired QA.

## Evidence
Use existing HTTP runner and normal npm run check; no new proof framework. Native acceptance scope is this role patch, nonvisual API, local-built only. Required row keys recording-camera-start-denied, recording-combined-player-front, recording-vr-player-ready-views. Complete local API validation: normal npm run check passed448/448 existing runner cases plus11/11 admission cases, seams check passed. The two added TCP HTTP cases pass, including unchanged snapshot on camera Start denial/spoof, legacy kind inference, ready-view VR start and real ffmpeg/ffprobe one-participant combined player+front binary upload/finalize/save/playback. Log /tmp/backend2-recording-roles-check.log. Existing runner has no per-file focus option, so the normal full run exercised these HTTP regressions directly without a new runner. Reused parent dependency target .backend2-musical/.tmp/mixed-node-deps via own temporary symlink and approved ignored synthetic bsgen-two-diff.zip; no dependency install or foreign edits. Temporary dependency symlink removed after checks; ignored ZIP intentionally retained. Diff review confirms only registration/Start/command kind lines in product source, relevant helper/tests, README and this plan. No pause/end/math/budget/processor/Ghosts/vendor changes. Source/local-built only; parent/worker3 own combined integration and actual paired model QA. Commit/push exact pin recorded in owning Bead and completion handoff.
