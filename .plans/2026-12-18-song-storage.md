# Song score storage and chart counts

Assembly xyquq.1 under xyquq #1933. Active December 18. Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Maximum safe integer rounds. bb75 confirmed at 10:59 AM ET. Start isolated on service fbd2c0e and vendor a85a3dd. No Live, worker changes, chart regeneration or GPU.

Current: xyquq.1 #1937, service 14d2981 and vendor 284acd4. Offline QA e926c11a-dfec-4546-b092-8f12a1755c6f verified running to check all score keys and repeat Clarity delivery after the key change. QA returned 25/25 Clarity wrappers with unchanged chart data. There were 182,565 unique keys for 182,567 rows. Both duplicate pairs (751f Flow and a83b Mixed) have matching map IDs, input digests, package hashes and profiles. Compare derived scores before coalescing duplicates. Next verify exact-bound batches. Tracker rows song-storage, song-conversion, song-backfill and song-api.

11:42 AM ET: Pilot passed. Four private files added conditionally for 26a (two bases and one legacy Mixed selection) and mapper 570. Full checksum readback matched. Local API pipeline returned all 15 generated wrappers plus the requested mapper difficulty from the readback. Health 5/5 before and after. Rollback list of four new keys and checksums: /tmp/xyquq-e5-0JbPZz3C/rollback.jsonl. No chart edits or API deployment. Next expand to exact-bound selections and verify the full catalog in batches.

11:32 AM ET: Do not write score files with the package digest alone. Inventory of 182,567 BeatSaver rows found 160,115 package digests. Of these, 22,438 span multiple profile/base combinations, including 9,398 Flow and Boxing pairs with turns and knees off. Identical chart bytes do not mean identical target counts. Bind selected score files to profile and forward digest as well. Verify that two modes on the same bytes return separate scores before any backfill. Of 168,548 selections, 168,504 reference an inventoried base and 44 lack a forward digest. Investigate those separately. No score objects written.

11:38 AM ET: All 44 old selections have two candidate forward charts each. Exactly one matches the generated raw chart key and the complete source and timing objects on all 220 difficulties. Only the title slug in the package ID differed. The offline helper uses a comparison copy, never changes the archived package and rejects a changed source hash. All 220 returned positive counts; 44 altered-source negative controls rejected. Stored mapper 570 returned three levels with 462, 639 and 825 forward targets. Next connect the legacy-only key to the reader and exercise an add-only pilot with checksum readback and rollback list.

11:33 AM ET: Score keys now include the forward digest and selection. All 182,523 bound rows gave distinct keys. The 44 unbound selections still play unchanged. Cached tests 3/3 including same-byte mode separation and wrong-base rejection. The regression test now decodes raw Uint8Array fallback bytes before JSON parsing. Next isolate the unbound rows and test extraction against private chart files.

11:25 AM ET: a647’s endpoint and timing arrays merged through 231d9fd5. Song tests 12/12. On 25 verified Clarity wrappers, both inputs had sorted timing arrays matching their counts. Gzip sizes were 530,335 bytes for base and 417,777–447,887 for selections. Vendor Lambda compresses responses over 4 MB. Next verify cached responses with optional gzip score files keyed by the SHA-256 of the actual stored bytes. Missing metadata must not interrupt playback. Then check Create and inventory coverage.

1. Test private, latest and current public epoch scores with duplicate and out-of-order song events. Vendor social.recordSong stores per-song data, not playlist data. a647 owns score calculation, API domain, handler and local adapter.
2. Integrate a647’s songScoreMetadata with exact forward Flow and served selection packages for BeatSaver and AeroBeat Create. Verify per-level XR and camera counts with real local packages. Resolve Auto spans with a647. Do not guess missing counts or substitute regenerated charts.
3. Inventory eligible catalog selections and test CPU-only metadata extraction locally first. Backfill private metadata add-only with checksum readback and rollback list of new objects only. Keep existing packages untouched. Report missing coverage.
4. Document interfaces in READMEs. Review actual integrated candidate with fresh QA. Tell bb75 before serialized API install. Verify health before and after with exact guarded rollback to previous ZIP. Hand off signed Latest checks to 467. No client work here.

At 11:02 AM ET coder 3b5d9b1e-ae40-4edd-82c7-30b02b7a45f2 was verified running on review/xyquq-song-storage. Assignment: implement and test idempotent DynamoDB recordSong with best, latest and epoch-specific global scores. Parent owns the pipeline and integrated QA. Coder delivered vendor 284acd4. Parent reran the adapter tests (19/19 with the required .tmp directory, mock DynamoDB only). Verify per-athlete unique completion IDs and current public consent and epoch with a647’s handler.

At 11:10 AM ET, integrated a647 count export 22b68bd on the isolated branch. Added wrapper metadata after annotation in generation, reconversion and request-local mapper conversion. Count tests 4/4 and selected conversion tests 12/12 passed with the paired authoring loader. An earlier broad baseline on default symlinks had 41 failures of 437 before pipeline edits, including queued generation. Do not claim full suite success. Next: verify real stored packages, legacy and Create paths, nonselected mode handling, checksum-keyed backfill and served wrapper. No deployment.

At 11:14 AM ET, added separate unmodified Boxing counts on base wrappers. Verified 25 difficulty wrappers on the exact private Clarity base and four selected bundles after checking their stored SHA-256 and base binding. First level: 300 forward targets, 204 Boxing and 225 Mixed. Selected conversion tests 12/12. a647 is adding Auto timing arrays and hand-specific knee support. Recheck compressed response sizes before backfill; the uncompressed base alone is 7,469,532 bytes.

11:28 AM ET: Cached package and stored mapper readers now join compressed score files by verified package digest. Two focused tests passed, including absent and corrupt files. Real Clarity pipeline reads returned unmodified bytes without metadata and matched all 25 difficulty scores with it. Removing the new fields restored identical chart data. Local only. Next: verify Create intake and prepare the offline backfill.

### Local Create diagnosis, 11:29 AM ET

Problem: The paid upload should return playable scored packages after local queue processing.
Observed symptom: `generation_failed` at music.test.js:86; six of eleven cases failed.
Root cause: The test compute adapter calls writeFakePackage before conversion. It cannot copy the ignored bsgen-two-diff.zip in this worktree.
Evidence: queue.json in /tmp/aerobeat-music-qRhpOE/q records `ENOENT` on that copy. The source fixture exists in the main service tree. Conversion and new score assertions are downstream, so neither caused this error.
Failed approaches: No code fixes attempted. The paired loader alone cannot supply the fixture.
Corrective action: Supply the existing ZIP locally only, not a product change.
Verification test: Run the same music suite before and after restoring the fixture; require successful generation and score checks on the authenticated package response.
Related files/components: test/music.test.js, test/fixtures, local queue.
Result at 11:29 AM ET: Restoring only the fixture fixed all six cases. All 11 music tests passed. Local authenticated upload, queue, conversion and package retrieval exposed both Flow and Boxing timings for XR and camera. Compute used the existing two-difficulty ZIP, not GPU generation. Installed UI and worker behavior remain unverified. Next: inventory existing chart objects and verify offline count extraction.

Functional tracker keys song-storage, song-conversion, song-backfill, song-api. Screenshots N/A for backend checks. References: xyquq #1933, feia6, generated chart service API December 12 decisions. Create is our own server, not a BeatSaver upload.
