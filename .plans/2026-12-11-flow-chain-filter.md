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

All five agree with the clarified rule. Do not implement the earlier contradictory straight-arrow adjacency interpretation.

## Executable slices
1. IN PROGRESS — claim3dlvy, inspect the existing shared generation/reconversion/cache path, checkpoint before product edits. One ordinary coder owns the filter and focused regression tests. Parent owns integration, real-case recovery and docs. Keep code small and explainable; reuse the existing archive/parser/converter machinery.
2. PENDING — integrate at the common post-generation boundary so normal generation, CPU reconversion and pre-baked intake cannot omit the filter. Record counts using existing metadata/reporting rather than a new telemetry framework. Use existing converter cache identity/versioning so old cached artifacts are not silently treated as filtered. Keep raw originals immutable where possible. Confirm the actual current implementation before choosing the seam.
3. PENDING — find genuine offending groups from Dec10 Daily (including Stay Gold b769) and today's63ea/a83b/b7aa/18cc, using existing raw/cache data and read-only stores. Test the actual recovered groups through the real product function. Exercise the normal generated archive→native converter path, verify both hands/other beats unaffected, and native packages/hashes validate.
4. PENDING — tell prebake Lead pico/session-4a820ce6-2f8f-4cd2-b591-ecd1def69656 whether existing raw charts need only CPU re-conversion or a producer refresh. Coordinate actual shared-source intake with C4. Do not silently change an active producer or publish a worker.
5. PENDING — run relevant existing tests and actual paired build. One fresh independent reviewer inspects the actual affected artifact/real cases and counts. Fix demonstrated in-scope findings, not speculative architecture. Update README/Bead/native rows, commit/push exact owned paths and report C4.

## Release boundary
Root467 is preparing one coherent latest client, then natural DailyMix4+5E. Hold current installed service535475f/ZIP7411737d2b71/revisionf3ef3f6f/2048MB stable through its pinned run. Source work/builds may proceed, but NO filter deployment or shared worker publication until that hold is released by Root/C4. This plan does not authorize paid generation, IAM changes or broader configuration changes.

Use NVMe/tmp for large scratch while Pico's work volume recovers from ENOSPC. The first Bead create failed before commit; a title lookup after recovery returned empty, retry created3dlvy. Do not duplicate it. Protect foreign dirty main-worktree work. Service/AWS use the existing review/paired-014-recordings branch and explicit HEAD push, not a branch switch.

Documentation is part of this slice. UI fidelity is not applicable; this is a nonvisual chart transformation. Native acceptance will use new3dlvy functional rows in the owning Backend2 session, preserving all historical rows. Do not count source fixtures as installed playback.
