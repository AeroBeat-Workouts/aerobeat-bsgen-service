# Remove impossible same-hand Flow collisions

Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Coordinator: pico/session-43415b9f-d800-4133-977e-393b093a76a8. Bead: aerobeat-web-assembly-3dlvy, P1. C4 relayed Derrick's new task13:50ET December11 and approved the clarified geometric rule14:01/14:06. This follows completed e81fe backend/cold acceptance. Existing paired branches retained.

## Outcome
All newly generated and pre-baked bsgen charts must drop same-hand, same-beat notes that cannot form one flowing sweep. Keep the original first note. Record dropped-note counts per chart. Preserve original source/audio and unrelated safety/ownership rules. Do not run another model or GPU job just to prove this CPU filter.

## Approved geometry
Canonical AeroBeat cells are row-major:0–3 top,4–7 middle,8–11 bottom. Raw Beat Saber/bsgen x/y instead start at bottom-left; convert coordinates once. Arrows mean swing direction, not reversed approach.

For each same-hand, same-beat group, find a hit ordering. Snap each consecutive cell delta to the nearest of eight directions. A directional note must be within45degrees of both its incoming and outgoing step, where present. Any-direction accepts any step. Keep the longest valid chain that includes the original first note, even if that note is not the start of hit order. Drop all others. Use a deterministic tie-break preserving original input order. Do not invent a new timing tolerance, movement limit or physical gate.

Five required golden tests:
1. Cell0 up +cell1 any: keep0, drop1.
2. Cell0 up +cell4 up: keep both; hit order4→0.
3. Cell0 up +cell4 up-left: keep both; hit order4→0.
4. Cell0 up,4 up-left,5 left,6 any: keep all; hit order6→5→4→0.
5. Cell0 up-left +cell8 down-left: keep0, drop8.

All five agree with the clarified rule. Do not implement the earlier contradictory straight-arrow adjacency interpretation. Notes, not cells, are the chain members: there is no approved one-visit-per-cell restriction. A zero-length consecutive step has no direction and cannot connect two notes. This does not add a new geometric rejection gate.

Producer facts confirmed by4a82 at14:25ET: no separate producer patch. Sparkb/c run the same published3ced worker archive and worker.js→processNext→runClaimed→generate/convert. Only existing m1vj8 AWS index overlay008f833c differs. Current pins match Lambda: generator1.5.3/weights9616d…235c, authoring105a65b55f8c/profiledefault, analysis1.0.0. Approximately1440 analyzed raw maps share the same catalog/S3. Existing raw can be CPU-reconverted; no GPU regeneration is needed. Both Spark processes will need the exact new archive/source intake after C4 releases the held runtime; producer will not change pins/source early. A service-file hash alone must not be hidden by the pinned CONVERTER_VERSION override. Prefer a small explicit filter version in the existing converter fingerprint/compatibility rule; preserve generator identity.

## Executable slices
1. IN PROGRESS —3dlvy claimed Backend2; checkpointdba7f02 pushed before product edits. Coder8fc627f9-e67b-4c3e-9d58-c1186fd907db owns service product/filter/cache/count integration and focused tests. Data worker6af677d7-0a36-49da-9d89-373f146ba54c recovers actual raw Daily cases read-only into NVMe/tmp. Both launches verified direct/running via list_agents14:24ET. Parent owns integration QA, docs and final commits/build/release; no product-file overlap. Both workers are standalone ordinary children, no commits/cloud mutations/new children. Keep code small and reuse existing archive/parser/converter machinery.
2. PENDING — integrate at the common post-generation boundary so normal generation, CPU reconversion and pre-baked intake cannot omit the filter. Record counts using existing metadata/reporting rather than a new telemetry framework. Use existing converter cache identity/versioning so old cached artifacts are not silently treated as filtered. Keep raw originals immutable where possible. Confirm the actual current implementation before choosing the seam.
3. PENDING — find genuine offending groups from Dec10 Daily (including Stay Gold b769) and today's63ea/a83b/b7aa/18cc, using existing raw/cache data and read-only stores. Test the actual recovered groups through the real product function. Exercise the normal generated archive→native converter path, verify both hands/other beats unaffected, and native packages/hashes validate.
4. PENDING — tell prebake Lead pico/session-4a820ce6-2f8f-4cd2-b591-ecd1def69656 whether existing raw charts need only CPU re-conversion or a producer refresh. Coordinate actual shared-source intake with C4. Do not silently change an active producer or publish a worker.
5. PENDING — run relevant existing tests and actual paired build. One fresh independent reviewer inspects the actual affected artifact/real cases and counts. Fix demonstrated in-scope findings, not speculative architecture. Update README/Bead/native rows, commit/push exact owned paths and report C4.

## Current diagnosis and next check (14:40ET)
**Observed:** the reported impossible Daily chords have not been reproduced in source. Worker6af recovered all eight maps: Dec10 b769/d771/37bb/fc05 and Dec11 63ea/a83b/b7aa/18cc. All604 same-hand/exact-beat groups from14 immutable raw archives/70 charts admit full chains under the clarified rule. The existing real a83b native packet also has no offending group. These are genuine no-drop controls, not fabricated failing fixtures. Scratch and exact entries: `/tmp/aerobeat-3dlvy-real-cases-20261211-1429/HANDOFF.md`.

**Expected:** all five approved synthetic goldens and original real no-drop controls must pass through the actual product function. Per-chart dropped counts must be truthful, including zero. A generic source filter passing does not prove the athlete-reported visual fault was fixed.

**Execution path:** immutable generated raw → service convertGeneratedPackage → authoring source material/worker conversion → native package → selected choreography → client rendering. The new filter belongs at transient difficulty intake; its actual output hashes are then bound by the existing converter. Worker6af is checking the actual published b769 native packages for conversion/rounding differences. C4 has been asked for the exact failing selection, difficulty/beat or screenshot.

**Root cause:** unknown for the reported Daily example. The leading possibilities are a later conversion/rendering difference or a different published selection; source-extraction/diagnostic error remains possible until the independently implemented product filter checks all604 groups. Do not assume a coordinate flip without evidence. No earlier filter fix was deployed, so there is no failed filter rollout to repeat.

**Minimal reproduction and verification:** synthetic goldens1/5 must drop one,2/3/4 keep all. Real b769 Expert beat52.26198 cells4/0 both up must remain intact. The actual product function, normal archive→native conversion and fresh built-artifact review are next. If all real groups remain valid, state the reproduction gap honestly rather than tightening geometry to force a drop.

**Concrete build failure:** the first paired-loader attempt stopped at ERR_MODULE_NOT_FOUND forfflate. The service's existing untracked node_modules link chain ends at an absent old canonical target. Coder is recovering task-local existing dependencies, not replacing shared links blindly. This is a local test dependency failure, not evidence that filter behavior passes or fails. Installed ZIP741/f3 remains untouched.

**Corrective action:** implement the explicitly requested small post-generation policy/counts/cache version, validate real no-drop controls, and isolate any genuine published/rendered mismatch before claiming the original observed case fixed. No extra physical gates, paid recook or speculative security/provenance layer.

## Product and dependency result (15:00ET)
Coder8fc completed the shared transient filter/counts and mandatory `converterPostprocessVersion=flow-chain-1.0.0` in the existing conversion fingerprint. The frozen authoring105a pin is unchanged; selected and ordinary keys both change, while generator/raw identity stays unchanged. Historical fixed artifact references stay historical; ordinary current recipe POST CPU-reconverts, and selected polling already re-derives. No silent native/hash rewrite was added to GET.

Latest retained coder checks:50affected/43selected-and-source pass; full562pass/5knownreferrals567cases in `/tmp/3dlvy-service-tests.stdout`. They initially used a temporary dependency resolver. Parent restored only missing local declared links: paired service's own dangling node_modules link became a local directory bound to existing frozen libraries/fflate0.8.3; the vendor's absent node_modules received only its existing declared hash/contracts/fflate links. No source/manifest/lock/dependency version changed. Normal paired-loader imports and converterIdentity now pass without the temporary loader.

Parent ran the ACTUAL filterFlowDifficulty over all70 original difficulty files/604 groups. Every dropped count is0 and every original source byte/SHA stays exact. Product moduleSHA91a880d4f4419d372e100610e0adefc791141c6dcfa5f08d8c339217b8743f5d. Actual result: scratch `product-controls.json`. This is source-only evidence, not installed Auto playback.

C4 refined the observed case: yesterday's Daily, WEBCAM, Auto difficulty, Flow. Source and published b769 native are clean. Root467 owns Auto in `aerobeat-web-assembly-menu-integration/src/athlete-adaptive.js`, using contentc36e4d and gameplay44bcfcd, not arbitrary canonical HEAD. Worker6af is tracing that exact controller and final Gameplay targets read-only; Root prohibits live index/app edits during VR work. A patch, if needed, must be handed to Root for integration. The paired older SDK's four genuine b769 swaps already showed no same-time mixed-difficulty groups, so that result is not proof about the actual Auto controller.

Next executable backend slice: review/stage exact owned files, commit/push, run actual paired build and fresh independent source/artifact review. In parallel, obtain the actual Auto/webcam causal path before claiming the reported user case resolved.

## Release boundary
Root467 is preparing one coherent latest client, then natural DailyMix4+5E. Hold current installed service535475f/ZIP7411737d2b71/revisionf3ef3f6f/2048MB stable through its pinned run. Source work/builds may proceed, but NO filter deployment or shared worker publication until that hold is released by Root/C4. This plan does not authorize paid generation, IAM changes or broader configuration changes.

Use NVMe/tmp for large scratch while Pico's work volume recovers from ENOSPC. The first Bead create failed before commit; a title lookup after recovery returned empty, retry created3dlvy. Do not duplicate it. Protect foreign dirty main-worktree work. Service/AWS use the existing review/paired-014-recordings branch and explicit HEAD push, not a branch switch.

Documentation is part of this slice. UI fidelity is not applicable; this is a nonvisual chart transformation. Native acceptance will use new3dlvy functional rows in the owning Backend2 session, preserving all historical rows. Do not count source fixtures as installed playback.
