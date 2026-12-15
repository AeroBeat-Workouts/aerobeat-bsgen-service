# Public playlist descriptions

In progress · Backend2 · assembly xarfp · Maximum safe integer

Derrick approved via Coordinator at 2:41 PM ET December 15. Write short, plain, upbeat copy grounded in the songs, theme and pace. No paid generation. Existing 14 public entries overlap the daily calendar; verify current records before writing. Coordinator accepted three samples and approved only playlist draft automation. No chart or variant producer, watchdog, worker, athlete or paid changes. Copywriters 81e0e57d-a06c-4e98-b766-24ebc13ef706 (December 16–31) and 4f159192-2830-41fa-acf2-4576120fd218 (January) verified running and collected. Combined with Backend2’s 14 archive descriptions, all 61 IDs match. Both Preview owners notified.

Current: 301b398 installed December 15 at 2:53 PM ET, revision 1dcf84b3-472a-46c2-9058-fbafd47a4dd0. Health passed before and after. Saved prior ZIP and conditional reverse updates under /tmp/descriptions-zyRIswx7. All 61 records changed only by adding description in a single conditional transaction. Never repeat. Daily, 14 archive, 14 Popular and 14 detail reads agreed with copy and preserved other fields and order. Independent QA 1f1a4b0c-efca-43eb-9af8-6bb1668fca21 verified running then collected: confirmed ZIP, config and public data; found two fallback errors. Backend2 corrected both in 860f03e after checkpoint d9cde53. The January regression failed before the change and passed afterward. All six focused and 44 isolated playlist checks passed.

At 3:28 PM ET, installed only the draft helper under revision 64b8bba8-524c-42dd-94ba-ea832f3bdace. The revision guard matched the prior release, preserved as candidate.zip. Configuration unchanged. Health passed before and after. Daily, archive, Popular and all 14 details stayed byte-identical. No additional record writes. Evidence: /tmp/descriptions-zyRIswx7/bs9ul. Fresh reviewer 9840ed81-e3b8-4e11-8eb6-8301c3fdc860 verified running and collected: no actionable findings. Replaying both releases locally reproduced both old errors and confirmed both fixes. All 61 authored descriptions survived resave. The installed public responses and configuration matched. Next: verify the first natural curator draft for xarfp; no live test draft.

Tests: 2 description and 3 discovery tests passed. Direct legacy imports lacked fflate; isolated check with existing dependencies and playlist suites passed 44/44.

### bs9ul diagnosis

- Problem and observed symptom: createDraft without authored text saved “Pick up the pace with Kids” on December 2 and “Radiant Signals opens with Zedd ft. Foxes” on January 31 in local replay. Expect the closing transition and actual song name.
- Root cause and evidence: dailyDescription used opener 101 rather than preceding 171 for the 123 BPM finish. Splitting the title at every separator kept only the credit after Clarity. Replaying the original ordered four songs through createDraft with an empty store reproduces both before any API projection; storage drift and authored text are ruled out.
- Failed approaches: no earlier fix. Two-song tests cannot distinguish opener from penultimate song. No live fallback invocation observed.
- Verification test and corrective action: assert the January four-song draft keeps the full ambiguous name and eases from 166 to 145 despite opening at 128. Compare adjacent closing tracks, shorten only simple artist/title pairs. Recheck authored preservation and public reads. Related files: src/domain/playlists.js and test/playlist-descriptions.test.js. Remaining uncertainty: next natural curator save.

1. Checkpoint and draft copy for December 2 through January 31. Send three examples to Coordinator and `description` contract to 92 and 467. Propose automatic copy in the existing daily path separately.
2. Test and expose only the public string through archive, daily, detail and Popular. Preserve ordering, visibility, IDs and song lists. Update README.
3. Check shared health and keep rollback code and original records. Apply only the approved API change and conditional description-only updates against matching daily records. Verify health, compare public responses and read back every changed record. Stop on drift.
4. Independently review the installed result, record evidence, commit and push. Correct only the approved draft fallback, check the installed API again and verify on a natural new daily when available.

References: discovery plan, src/api/handler.js, vendor playlist store. Session e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb: descriptions-public, descriptions-calendar, descriptions-producer (three new required installed functional rows; no UI screenshots for this API). Preview belongs to 92 and 467.
