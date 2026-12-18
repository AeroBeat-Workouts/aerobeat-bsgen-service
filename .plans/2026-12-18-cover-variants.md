# Faster song and playlist covers

Backend2 · aerobeat-web-assembly-9c93t.1 under 9c93t · Dec 18 · active

Derrick approved stored PNG and KTX2 siblings. The client Lead (992441ca) owns conversions, visual comparisons and performance. Backend2 owns the private files, API and future conversion pipeline. At 7:42 AM ET Derrick specified CPU-only PNG and both 256 and 512 KTX2 for every BeatSaver conversion, including pre-bake. Generate covers before bsgen and original chart conversion. Do not serve or generate 1024. Coordinate any worker deployment through bb75 and the active worker owner. No Latest, schedule, permission or paid compute changes.

1. Inventory the exact hosted song versions and playlist positions, including future openers privately. Hand the deduplicated list to conversions.
2. Keep cover and coverLarge. Add optional coverVariants links for the PNG, small KTX2 and available hero sizes. Reuse release and takedown checks. Test missing, held and released songs and document the contract.
3. Coordinate storage and serialized deployment with bb75 first. Verify files and API health, preserving unrelated installed code and configuration. Compare catalog results, test actual asset responses, obtain fresh review and hand off.

Dec 18: exported 182,577 catalog rows. Joined pinned versions with original charts, Daily sources and 31 legacy archive digest matches. Sent 9,730 versions including 244 Daily slots to conversions. Excluded tombstones and held 32b4b. Scratch: `/tmp/ktx-backend-dSlHPbCU`. bb75 authorized private additions only. First 156 objects (21,132,562 bytes) verified by checksum, length and type. Daily, archive, Popular and For You returned 200 and guest paid stats 403 before and after. Eight already-stored 1024 candidates remain private and unused.

## Installed API · 8:07 AM ET · #1923

Verified all 732 Daily assets and the first 750 catalog assets against private storage. API source 20df6ca passed 10 focused tests. The isolated build on 3c88335c passed six tests and combined route checks. With bb75 clearance, installed code only (8866fdec-46a7-4290-b4ed-03ee218b1a36, configuration unchanged). After strong reads for identity and takedowns, one conditional transaction added links to 244 songs on 61 playlists. No schedule changes. Rollback: exact inverse updates in scratch `api/undo.json`, then previous Global bundle against the current revision. Two installed checks passed: 17 public playlists unchanged except links, Daily opener and third song plus Search bytes and CORS matched, future, held and 1024 returned 404; public health 200 and paid guest stats 403. Guest testing handed to 992441ca. Independent review a8eb6875 passed 12 live Daily assets, all three future denials, 1024 denial and bundle scope. Corrected stale README status. Do not reuse the one-off line offsets on other builds.

## Conversion worker · not installed

Main service c731081 and vendor 97eec0c passed 18 pipeline/usage and seven adapter tests. A real archive matched all three reference hashes. Paired topics `review/9c93t-cpu-covers` service 77746b9 and vendor 8b6cec0 passed 13 pipeline and 12 adapter/ledger checks. No worker entrypoint change. Normal worker requires CUDA and cannot target a single job. bb75 corrected scope to ONE CPU cover-only invocation on an approved queued map on Spark-B, 8 GiB claim c66103b659c644b2ab4a5143147c697d. No dequeue, lease, bsgen, GPU or installed worker changes. Check idle and claim before isolated staging. Verify files and unchanged queue, then notify bb75. Review full worker integration with 4a82 and bb75 before proceeding. Continue private catalog batches from 250.

Acceptance owner session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb: 9c93t-inventory, 9c93t-storage, 9c93t-api, 9c93t-pipeline, 9c93t-prebake.
