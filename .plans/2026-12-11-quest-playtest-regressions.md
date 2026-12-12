# Quest playtest regressions — December 11, 23:30 ET

## Decision and next check

C4 assigns Backend2 to diagnose the actual Quest 2 playtest regressions, coordinate the renderer with C19 and identify the server error from two failed cold BeatSaver attempts. Diagnose before patching. No repeat generation, model/GPU, cache preparation, deployment or whole-branch integration is authorized by this diagnosis. Current installed server is lane-only dc0ef66, preset 1.2.3, ZIP d8cca8a4616a9bf415bbfa3ebf2ed928ccf13f983734fcb2cda027c152322ee7, revision 4dd64f7b-1579-4c4d-a1c4-4607d8032e85, 2048 MB/240 seconds. Paired review source already contains separate knee 1.2.4 and an optional raw Flow guard ancestor; neither is deployed. Do not conflate its behavior with the actual server.

Next: recover the exact played songs, selection, packet and client build from Root467; inspect frozen deployed producer code and genuine retained packets; read the existing server logs for the actual failure without replaying it. A saved December 11 packet is a useful reproduction, not proof of the unknown played packet. Root's currently served Daily set may have changed at UTC midnight.

## Observed failures and expected behavior

1. Derrick reports lane changes of roughly 45 degrees, not the requested 30-degree clock steps, in Daily 360/Mix. Compare actual absolute headings AND per-transition differences; do not infer angle from visual perspective. Exact packet unknown initially.
2. No ordinary notes appear through the multi-change sequence until the final cue. Notes should continue through changes, with only a SHORT grace before the first notes in a new lane. Inspect the actual reservation intervals and filtering, not only the four-note final cue count.
3. Mixed mode showed no stance-change signals. Inspect authored Mixed switch cues and their annotation/native representation, then compare host forwarding and renderer visibility. C19 owns renderer fixes.
4. The first BeatSaver search result for “Linkin Park” failed cold generation twice in the game. Root will supply the screenshot and, if captured, exact map ID/time/request/body. Diagnose actual server errors before choosing a repair. Do not resubmit generation to obtain evidence.

## Ownership and execution

- Backend2 owns this plan and Bead aerobeat-web-assembly-w4hsi for lane/Mixed producer diagnosis and any subsequently approved bounded repair.
- New Bead aerobeat-web-assembly-v1hzl tracks the separate observed cold-generation server error.
- Ordinary worker a3c0583a inspects deployed 1.2.3 note suppression and actual routes. Worker 21962410 inspects Mixed cue emission on genuine source inputs. Both are read-only except their bounded diagnostic reports under /tmp/aerobeat-2330-diagnosis/.
- Backend2 traces API/worker error logs, reconciles exact artifact facts and writes the causal report before product edits.
- C19 owns renderer yaw/sign placement, Mixed sign geometry/visibility, movies and fresh visual review. Root467 owns exact client/build/network/screenshot handoff.
- Exact deployed source is /home/derrick/.dsh/projects/aerobeat/.w4hsi-lane-held-535-service. Read current paired source only to identify already-unreleased differences.

## Validation and delivery

Use existing tests and the smallest genuine reproduction with actual saved packets or raw outputs. Do not create a parallel simulation. Compare notes, cue windows and absolute headings through the affected intervals, and validate normal packages/hashes/bindings after any approved repair. Retain legacy authoring rules; use a new version if a changed contract requires it. Source/native results are not installed Quest acceptance.

No new visual design is proposed by Backend2; the requirement is the existing clock-step and continuing-note behavior. C19/Root own real screenshot/movie evidence. API diagnosis is nonvisual.

After diagnosis, record demonstrated root cause, alternatives, unknowns, failed assumptions, smallest repair and its focused verification. Checkpoint before consequential code changes. Update affected README/plan and Beads; commit/push coherent changes. Any backend rollout requires C4's separate explicit bounded intake. Preserve the already-warm ordinary, selectedOFF and selected90 families; do not evict or replay passed requests.

## State

Diagnosis in progress. Exact played packet and Linkin Park failure screenshot are still awaited. No product repair or rollout has occurred.
