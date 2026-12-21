# Song score storage and chart counts

## Current checkpoint — December 21, 6:15 PM ET

See 2026-12-21-song-completeness.md for superseding #2141 requirements. Outage approved, GPU not cleared. Nearest Daily first, then popular, then rest. Both strict 30-second cutoffs override earlier runtime guard alignment. Three KTX2 covers in the job and AWS serving checks required. Checklist reviewers b21f6c24-2e33-47f6-b995-867054494c91 (artifacts) and c7af6020-15a1-414e-850d-eebbb4f3890a (serving) verified running. Ending coder 5e8a7588-c230-4859-9c4a-27b782acf852 and provider coder 69e9a493-9ca8-4167-8a7a-fdbc1601c424 finished; D CPU testing started. One approved score batch passed from 11601 to 11611 on PID 1729427. No concurrent writer.

## Earlier checkpoint — December 21, 6:04 PM ET

Backend3 xyquq.4 #2063 and xyquq.5 #2141. Derrick wants all four Sparks together until popular songs and variants are ready. Hold individual failed keys and continue; fix offline. No launch until outage approval, Center unload and claims, candidate verification and Coordinator clearance. B yields to Apex (precheck hold, 20 GiB reserve); preserve C Blender and locks, A firewall unchanged. Use detached renewable supervision. Report hourly. Drain all before returning to serving.

Next: verify 19 outputs and error handling on D CPU only, align endings with n60jx and assembly 6073b085, then split keys. Child roles verified running then finished: ab8394bc-a9fe-4ad4-b867-eefc55522e47 same-job fixture, 03fb73eb-d628-4aad-9b65-f4dae2a4a92a generation research, c47bebdd-e405-4535-91d1-9694dfdd1b0b mirror history (Cookie originals, no confirmed move), c29c254c-90cb-447f-b542-173a7f0f60c8 per-key worker tests and recovery. No child deployment.

Diagnostic: D stock authoring lacks the planner export. Isolated 23ec274 plus contracts and canonical ignored bsgen ZIP get past module and fixture failures. Worker bin PATH restores ffprobe and duration. Now the real lane rulebook fails with candidates=0 accepted=0 because the fixture supplies zero sections and drops. Two intentional failure cases pass. Use the existing selected-baker analysis fixture and repeat without changing validation. This is not yet proof of an installed worker. Pilot generation matches 48e468e, not D stock or the paired tip. Preserve deployed base identity and 1.2.3 selection keys.

6:05 PM ET: D isolated paired candidate with real section/drop-shaped synthetic fixture passed 15/15, zero skips, including exact lease failure handling, 19 lookup outputs and two levels. Not deployed namespace or end-rule proof. Verified Cookie internal aerobeat-mirror/maps via read-only directory stats: 9,725 maps with nonempty ZIP, 9,729 ZIPs, 67,645,859,383 bytes. No digest or current-version inference. Children confirmed running: 5e8a7588-c230-4859-9c4a-27b782acf852 ending guard alignment (4 s and last played target; strict 10 s Mixed) and 69e9a493-9ca8-4167-8a7a-fdbc1601c424 one ZIP per job, mirror first. Linked d9kbq, n60jx, e81fe and mhs5i to xyquq.5 in Dolt.

### December 21, 5:33 PM ET

xyquq.5 — Backend3, approved offline only. Derrick at 5:31 PM ET: “For the song variants, when we request a conversion, we should be requesting the variants as well, no reason to partially convert when its quick to batch them all together so any game mode and modifier work.”

Next check: one analyzed conversion on demand or in backfill produces the base and all 18 selected packages before job completion, without a follow-up poll. Reuse existing selection and validation logic. Preserve cached reads, lease fencing and failure visibility. Check worker and API integration, document the contract, estimate CPU/storage impact and send deployment needs to the Coordinator. No live deployment or production writes.

xyquq.4: C CPU claim released. Fresh reviewer 96ff3f4d-793d-4db5-9783-c4adea580e0c verified running then finished: d168fca offline scope GO. Existing nested failure handlers can send a second stale failure write after a downstream error. Not a job retry. Check this when integrating generation changes.

### December 21, 5:30 PM ET

xyquq.4 (#2063), Backend3: CPU follow-up complete on Spark C (4 GiB assignment 42936ce4). Next: Coordinator and Spark Center decide whether to schedule a new window. No live launcher changed on C. No recovery, retry or new conversion authorized.

The old worker treated every generic generation failure as fatal, interrupting healthy siblings. The new partition loop moves on only after the queue confirms the exact job failed with `read ECONNRESET`. It logs service and operation, not request arguments. Unknown failures and unconfirmed writes still stop the run. An explicit STOP without a fatal exit now drains workers already in flight. Emergency shutdown and deadlines still override drain. Supervisor coder 8a02cc76-63f5-4006-9000-ccb4245cb2af was verified running and returned the two Python files. Parent integrated and tested in isolated scratch, then removed it.

Offline on C: Node 5/5, zero skips (`PILOT_PIPELINE` set to the installed generation module, synthetic stores and provider). Injecting a reset at BeatSaver resolve logged that operation, failed one job and advanced once to a different key without STOP. Python 14/14 with dummy workers, including sibling finish before deadline, emergency and deadline during drain, memory and descendant cleanup. Not a live GPU test. The original reset endpoint remains unknown.

Seven strongly consistent catalog reads, one request each: 6765, 4af05 and 35d03 matched identity, recipe, five difficulties and receipt digest. No audioBlobKey or audioExpiresAt on those records. No matching chart for 3ec67, 33941, 23c80 or 3921c. No queue or blob access, scans, retries or GPU. This confirms three base records, not audio delivery, variants or gameplay.

### December 21, 5:23 PM ET

xyquq.4: GPU claim released at 5:14 PM ET. Center and serving owner notified. A separate CPU-only assignment allowed four exact, strongly consistent queue reads. Each took one request. All four jobs had one attempt. 3ec67 was failed with `read ECONNRESET`. The connection reset explains the generic generation error, but the queue does not identify the endpoint. Worker failure triggered the supervisor shutdown described below. 33941, 23c80 and 3921c remained leased with expired leases and no recorded error. Expiry permits reclaim; it does not prove that no catalog write occurred. No scans, retries, queue writes or new GPU work. Both coordinators received the diagnosis. CPU claim release requested.

Next proposed check: inject a connection reset offline. Verify intake stops and existing siblings can finish without weakening emergency shutdown or deadlines. Reconcile catalog state before any separately approved recovery. No clearance for another GPU window, ranked 1784 or Pico production writes.

### December 21, 5:09 PM ET

xyquq.4: Pilot stopped early. Three verified bases (6765, 4af05, 35d03), one failure (3ec67), three interrupted (33941, 23c80, 3921c), 93 untouched. No retries. No variants counted. Cleanup reported to bb75 for release. Confirm release with Spark Center and the serving owner. Four exact queue reads requested, not yet granted. No additional Spark window or Pico writer clearance.

**Diagnosis.** At 5:05:21.715 PM ET worker 3 returned `generation_failed` instead of a verified base. The installed `generate.js` processNext catches both generation and downstream errors. It attempts to store the message as `lastError`, but only returns the code. The pilot wrote STOP and exited 1. The supervisor terminated the three peers with SIGTERM and finished at 5:05:22 PM ET. This explains the interruptions, not the original exception. Neither deadline nor memory triggered. Chart generation, sanity validation and transport errors remain possible. No reliable reproduction or fix yet. Check the failed row's message and three interrupted states before proposing any change. Never replay these keys unchanged.

**Cleanup.** The four process groups exited, GPU compute list was empty and the lock was free. Removed the seven pilot temporary audio directories and four scratch directories, verified absent. Logs and existing ranked and rollback data remain. Disk free 3.0T. Sampled peak unified memory drop 23.30 GiB, recovered to 110.9 GiB available. NVIDIA did not expose separate GPU memory.

**Capacity proposal, not authorization.** One worker completed one in 85.8 seconds (42/hour). Four completed two in 79.3 seconds (91/hour combined). Overall 65/hour. This short failed sample cannot establish sustained speed. First diagnose, then test one controlled window on untouched keys. Stop intake on failure and let valid in-flight work drain within the deadline. Preserve immediate shutdown for resource or safety trips. Recheck sustained rates and clean exit before scaling.

With future clearance, prioritize existing ranked variant sets on dedicated CPU capacity, then feed verified new bases into the same 18-selector publishing path. Partition keyed public jobs by rank across up to three GPUs with separate claims and no overlap. Reconcile changed, held, failed and interrupted rows separately. At 65–91/hour, the remaining 13,753 active-list candidates would take about 151–212 GPU-hours if eligible. At 250–435 sets/hour, up to 21,773 remaining popular sets would take 50–88 CPU-lane hours. Three GPU machines and one CPU machine in parallel imply roughly 51–88 active hours before exceptions and downtime, not a delivery date. Preserve old serving packages until replacements pass. The 149 previously failed and 23 unresolved analysis cases are not normal queued work. Recompute after the next bounded run.

### December 21, 5:04 PM ET

xyquq.4: Spark Center handed off C and bb75 confirmed the replacement 64 GiB GPU claim. The detached supervisor started at 5:02:37 PM ET with one worker and 110.9 GiB available. The first analyzed base (6765) passed catalog readback for five difficulties at 5:04:02 PM ET. Four workers were running by 5:04:03 PM ET. This does not certify any variants or gameplay. Do not relaunch, rescan, enqueue or retry.

Next: reconcile all four worker logs after intake closes at 5:45 PM ET. Confirm process exit by 5:55 PM ET and report memory, GPU and disk to bb75 by 5:58 PM ET. Only bb75 releases the claim. Confirm actual release to Center and serving owner. Use measured rates to size separate analysis and hosted variant work. Pico writers remain held after the planned restart.

### December 21, 4:40 PM ET

xyquq.4: API Lead confirmed deployed 105a65b55f8c and default profile. Spark C's installed fingerprint function matched the full deployed worker fingerprint. This confirms configured cache identity, not identical source. Spark Center and bb75 notified. Center expressly accepts restart-independent launch for the December 21 window. No launch until 5:00 PM ET, serving owner's four-host absence and handoff, and bb75's replacement 64 GiB GPU claim confirmation. No automatic extension. Pico writers and scan remain on hold separately.

### December 21, 4:35 PM ET

xyquq.4: Detached shutdown tests passed all nine dummy cases on Spark C, including grouped and detached descendants, deadline and memory stop. The supervisor child settled. The 48 GiB drop in available memory is a sampled early stop, not a hard allocation limit. The launcher passed offline with CUDA disabled. No GPU run or queue mutation. Normal installed workers explicitly use the pinned converter identity despite source drift. Existing 56fc and 2c761 packages match the pin. Both API releases changed code only. Await bb75's identity decision, Spark Center explicit handoff and replacement claim. Do not infer clearance from the clock.

Resume in Spark C's existing aerobeat-prebake/xyquq4 directory. Only after clearance use launch.sh with cleared and the replacement GPU claim ID. Inspect supervise.log, supervise.pid and pilot-0 through pilot-3 JSONL results. Never relaunch. Stop intake by 5:45 PM ET, TERM by 5:54 PM ET, kill by 5:55 PM ET. Check GPU processes, memory and disk before reporting release readiness. Keep rollback files and co-tenants untouched. The measured rate must count verified analyzed bases separately from variant sets.

### December 21, 4:28 PM ET

Derrick prioritized completing at least the popular songs and their variants across the Sparks. Send bb75 a multi-Spark schedule after measuring the pilot. No additional hardware window is implied. bb75 approved isolated offline testing. The keyed claim tests passed on Pico and Spark C. The installed Spark processNext path with a simulated conditional conflict made one attempt with no fallback. Offline checks confirmed all 100 saved keys, analyzer imports and model weights without AWS or GPU access. Installed converter 578837d799e2 differs from the configured cache identity 105a65b55f8c; confirm the API pin before use. No pilot launched.

Supervisor coder 31d14ac2-cc5d-447f-9d50-86b8ea54b35c (verified running): test an independent Spark-local shutdown deadline and memory stop with dummy child processes. Require tested controls and Spark Center clearance before launch. Keep post-restart timing unless explicitly revised. Preserve both encrypted API rollback objects.

### December 21, 4:20 PM ET

xyquq.4: Hold production writers and metadata scan. The API Lead reported 4dmr8.1 live, but Chip's R7.22d restart takes precedence. Score cursor 11601; private covers 5430. Ranked 1704 finished 77/80: 1,754 of 1,784 served, 30 held. Across all batches 32,290 distinct upload and serving receipts match on key, song, digest and bytes (10,505,894,279 bytes; 1,833 songs). Next ranked offset 1784 when released. Signed playback remains unverified.

The authorized 100 keyed reads are exhausted. All 100 matched untouched queued public backfill jobs with exact recipe and archive digest; no claims made. Installed CPU driver rejected new analysis before compute. Spark Center accepted a provisional Spark C budget, not a launch: 64 GiB including GPU and host, start one CUDA worker, maximum four. Require tested scan-free conditional claims, explicit serving handoff, bb75's replacement GPU claim and post-restart Pico control. December 21 only: no earlier than 5:00 PM ET; C must independently stop intake by 5:45 PM ET and stop workers by 5:55 PM ET. Verify no pilot GPU processes and at least 100 GiB available, target release by 5:58 PM ET. No retries, new submissions or private Create work.

### December 21, 4:07 PM ET

xyquq.4: Derrick authorized coordinating a DeepSeek unload at 4:01 PM ET. No GPU start until Spark Center allocates a window and the Coordinator releases the pilot. Reconciliation against the December 21 scheduled inventory found 13,756 active and 149 failed entries among 13,905 unconfirmed non-Daily ranked songs. No unclaimed missing candidate. Respect queue ownership and do not resubmit. The installed Spark worker atomically filters BeatSaver backfill at priority zero, but scans the entire queue per claim. Seek keyed reads and scoped claim authority before running. Compare successful analyzed bases/hour separately from CPU selector sets/hour. Prior four-worker benchmark was roughly 140 maps/hour on one Spark, not a current projection.

Research child a3bc98ea-de95-4459-9d7f-0f5e99583e35 (verified running, settled) inspected queue-free entry points. The compute runner alone omits admission, analysis and publication. Do not use shared inline generation, which can claim unrelated work. Ranked 1704: hold c072 package 0 prototype hash and 7d9c package 4 and a8a1 package 1 Flow hashes (cc8hv). Serial recovery at index 41 after five uploads, no switches there. Signed symptom reported with knee strikes on; actual failing request is still unknown.

### December 21, 4:00 PM ET

Backend3 xyquq.4: ranked batches 1544 and 1624 verified 77 and 80 songs respectively. The three prior validation failures remain held. Across all runs 30,904 distinct uploaded keys match serving receipts on 1,756 songs (10,062,595,983 bytes). Ranked 1,677 complete out of 1,704 attempted, 27 held. Batch 1704 started; check receipts before recovery. The API lead found no request details in the 3:18–3:22 PM ET runtime logs, even for successful guest reads. Signed trace pending.

xyquq.1: Coordinator released one writer below 3.8 GB RSS. Ten scores created, eleven verified across 55 levels; health 5/5 before and after. Cursor 11601, historical total 163,757/189,907. Observe through 4:09 PM ET and report before another writer. Stop at 4 GB RSS, 5 GB anonymous memory, about 2.8 GB heap used or any restart. Scan remains held.

### December 21, 3:50 PM ET

Backend3 aijim: all 80 Daily songs now have analyzed bases and 1,440/1,440 stored selectors verified by hash and five levels. 1,415 use 1.2.8; 56fc and 860 retain 25 older files. For 66e6, 567 and 238a we preserved the previous objects, conditionally updated the three base records and published 54 selectors. Silver Screen and Saturday already had all 144 current files before those repairs. Undefeatable 2c761 also passed 18/18 against version 3e62a0ad, including Mixed and Flow 360 with knees off and on. API and Latest leads own signed request resolution and playback through Results; storage does not prove either.

l48h8: 29be2 now has matching public PNG 256, KTX2 256 and KTX2 512. All three GETs returned 200 and matched the uploaded checksums. The PNG visually matches the requested album. Picker rendering remains with Latest QA.

xyquq.4: Derrick prioritized completing conversions at 3:44 PM ET. Resume ranked batch 1544 serially from 48 after five confirmed uploads and no switches there. Reconcile receipts before continuing at 1624. Then 7,898 frozen slots remain before skipping previously served 2b4e6. Estimate 18–32 active hours at 250–435 songs/hour, not counting validation holds or new bases. Non-Daily ranked inventory also has 13,905 unconfirmed and 23 unresolved bases. No GPU window granted. Pico first writer released subject to admission, currently over the 3.50 GB start guard. Scan last, still held.

### December 21, 3:24 PM ET

Backend3 aijim: all 20 live Dailies audited on Spark C. All 80 songs have five-level packages matching playlist versions. Verified 77 analyzed bases and 1,386/1,440 selector files by SHA and levels. Excluded embedded legacy variants when resolving eight ambiguous bases. 56fc and 860 remain held with 25 older selectors. Silver Screen and Saturday Dance Floor both have 72/72 generated selectors. Guest Silver readiness all true and first two generated GETs 200. Child 0c1f2771-a2a0-4cb5-bfe2-e7e861ae14b4 (research, verified running then settled) traced the generic preparation error; signed-in failure remains with Latest QA and API lead.

Original coverage 72 → 75 songs: published 6b55 Hard/Expert, 1a705 Normal through ExpertPlus, 133b Hard/Expert. Preserved exact Daddy.egg spelling after audio hash match. Installed GETs returned all eight without fallback. Leave Chroma or Noodle maps abbf, 90c3, 200bd, 35766 and 6b8c unlisted. No evidence these explain signed-in failures.

Next: CPU analysis and 54 selectors authorized for 66e6, 567 and 238a only. Existing Dec 6 keys already equal the analyzed identity but both stored package and raw manifest lack analysis. Fresh-insert check stopped before writing; preserve old objects and switch conditionally after validation. l48h8 both Sonic songs hosted 18/18 each (8,843,534 bytes), installed originals both exact ExpertPlus 200. Backfill 29be2 cover next. Ranked resume index 47; 28,816 serving including Sonic. Do not replay 2b4e6 when reaching rank 6148. Pico writers and scan held.

### December 21, 3:16 PM ET

Backend3 l48h8: prioritize Flower_Power 29be2 then 4orizon 2b4e6. Problem: Search playback unavailable. Staging 29be2 via stage-local → bakeStoredVariant:28 produced “Expected the pinned analyzed BeatSaver base”. The frozen ledger marked it missing. The live 2:54 PM ET base matches the package SHA and converter, but recipe.musicalAnalysisVersion is null; direct staging cannot supply analysis. No original row either. ChroMapper is the editor name, not Chroma; the original ExpertPlus passed conversion. Use Winter CPU analysis, verify 18 selectors and original GET. The client symptom still needs Latest QA. Vandalize already has ExpertPlus and 18 older 1.2.5 selectors. Upgrade in place without a cache flush.

Hero 56fc original validation passed both levels. Published Hard and Expert; installed GET returned exact source without fallback, 2/5 absent, and picker lead confirmed readiness [3,4]. Remaining Daily gaps need eligibility checks. Ranked 1544 served through 46 except three holds, then connection reset at 5519 (index 47, five uploaded, zero switched). Resume 47 serially, then 48–79. 28,780 serving keys before Sonic. Pico writers and scan remain held.

### December 21, 3:03 PM ET

Backend3 aijim: Winter catalog repaired. Spark C CPU analyzed verified original audio for 7886 and 74e4 in 754 and 584 ms, respectively. Reused five-level 1.5.3 charts with the same generator settings and converter as 74ec, aligning analysis to the original raw manifest lead. Conditional uploads and new catalog keys preserved old packages. Published 18 selectors per repaired song plus 18 for 74ec (20,609,951 compressed bytes). Read back all four songs including unchanged 119e9: 72 distinct selectors, matching checksums and 360 named difficulty entries. First check mistakenly expected numbers; the native bundles use Easy through ExpertPlus. Requested playback QA; this is not a playback pass.

Next: verify original converter and policy for 56fc. Both levels require Mapping Extensions and each has 476 of 620 obstacles outside the standard lane range. Research child finished; historical scratch scripts gone. Do not list unsupported charts. Ranked 1544 indices 0–10 served; 12 has five uploads and no switches. Resume 12–22, 24–35 and 37–79. Total 28,186 serving keys including Winter, 9,171,889,892 bytes. DB writers and scan remain held.

### December 21, 2:57 PM ET

Backend3 aijim takes priority over xyquq.4. Coordinator authorized Winter CPU bases and missing selectors, then hosted original index corrections including 56fc. Check all four songs × 18 selectors × five generated levels; playback requires four natural finishes through Results. Original conversion tooling research child c543729d-a19c-4d18-90a9-2dbb2c932f38 verified running. No GPU or queue changes. Pico restarted 2:37 PM ET; writers and scan still held. Ranked 1544 interrupted at index 12; reconcile before resuming. Hold 1a2ff, 60eb and f24e (cc8hv).

**Diagnosis.** Quest Winter Up Next showed “server conversion pending” instead of loading. 74ec submitted at 2:19:09 PM ET; last queued observation two minutes later, worker bootstrap finished 2:22:13 PM ET and job finished 2:29:33 PM ET. Polling ended before the base could supply selected charts. Exact queue versus compute split unknown. The earlier Daily batch covered eligible analyzed bases only. Keyed reads at 2:57 PM ET still show no selectors on 74ec, 7886 or 74e4 and no analyzed base on the latter two. Neither Pico writer feeds this path. Separately, metadata GET for 56fc reports generated ready with empty originals because the original index lacks its published hash, not because the picker hid Hard and Expert. Savior correctly has Expert only; Easy is outside the installed original contract. Verify by rereading the installed endpoints after correction, not by replaying paid generation.

### December 21, 2:23 PM ET

Backend3, xyquq.4. Batch 1464 served 78/80. Verified 27,934 matching keys across 1,591 songs (9,090,313,973 compressed bytes). Ranked: 1,520 complete and 24 held. Held 4f43 for a Flow hash mismatch (cc8hv) and 2ea5 for a missing return route (0hsvs, one staged, none served). After a reset at index 18 with five uploads and no switches, serial recovery covered 18–49 and 51–79. Next fresh offset 1544. Pico writes and scan remain held; RSS 3.571 GB exceeds start threshold. The scan guard still pins the previous process.

### December 21, 2:01 PM ET

Backend3, xyquq.4. Batch 1384 served 79/80. Verified 26,530 matching keys across 1,513 songs (8,640,687,143 compressed bytes). Ranked: 1,442 complete and 22 held. Map acea failed package 0 validation (cc8hv). Recovered only indices 71–79 after five uploads and no switches in the interrupted group. Next fresh offset 1464. Pico writes and scan await explicit clearance.

### December 21, 1:52 PM ET

Backend3, xyquq.4. Batch 1304 served 80/80. Verified 25,108 matching keys across 1,434 songs (8,185,423,221 compressed bytes). Ranked: 1,363 complete and 21 held. The reset at index 65 left five uploads and no switches in that group. Serial recovery covered only 65–79. Next fresh offset 1384. Pico writes and scan still held.

### December 21, 1:42 PM ET

Backend3, xyquq.4. Batch 1224 served 80/80 after recovering four base read resets. Verified 23,668 matching keys across 1,354 songs (7,735,643,526 compressed bytes). Ranked: 1,283 complete and 21 held. Next fresh offset 1304. Pico writes and scan still held.

### December 21, 1:34 PM ET

Backend3, xyquq.4. Batch 1144 served 79/80. Confirmed 22,228 matching keys on 1,274 songs (7,267,863,231 compressed bytes). Ranked: 1,203 complete, 21 held. Map 1d490 failed local authored validation on package 2 (cc8hv). The planned R7.22b restart left 79 songs staged with no switches. Resumed without restaging. Resets at indices 5, 67 and 77 left no switches in their affected groups. Reconciled before each recovery. Offset 1224 started; inspect receipts before recovery. Chip requires explicit clearance after its 2:15 PM ET check for Pico writes or the scan.

### December 21, 1:03 PM ET

Backend3, xyquq.4. Batch 1064 finished 78/80. Verified 20,806 matching upload and serving keys across 1,195 songs (6,782,419,694 compressed bytes). Ranked: 1,124 complete, 20 held. Excluded indices 13 and 45 (Flow hash mismatches, cc8hv). Offset 1144 started. Inspect receipts before any recovery.

Pico hit its second unplanned restart today at 12:36 PM ET. Chip and the AeroBeat Coordinator require an explicit release after R7.22b and about 30 clean minutes. No Pico catalog writes or metadata scan until then. Spark C CPU work continues. After the restart the Spark lock was free and receipts matched at 19,582 keys through index 9. Recovery resumed at 10 without replay.

### Debugging record — interrupted ranked uploads

- Problem and observed symptom: `Error: read ECONNRESET` at `TLSWrap.onStreamRead`, attempts 1. Expected 18 verified uploads per song before switching any pointer in its group.
- Root cause and evidence: a TLS connection reset interrupts the single-attempt run. The exact network cause is unconfirmed. Batch 1064 groups starting at 5, 39, 51 and 56 stopped with 5, 0, 50 and 5 confirmed uploads respectively, no switches. Partial groups locate the failure in the conditional PUT / checksum HEAD phase of `ops/spark-prebake/serve-batch.mjs`. Zero uploads can also mean a catalog precheck failed.
- Failed approaches: serial requests also reset, so concurrency alone is insufficient to explain this. A transient transport failure is more likely than invalid content: the same bytes passed on recovery. Stale pooled sockets are possible but not proven.
- Corrective action: inspect the receipt boundary, then use existing conditional writes and checksum checks only for unswitched groups. No change to retry policy.
- Verification test: a five-song group is enough to observe this intermittently. Reconcile distinct key, song, checksum and size after recovery. Remaining uncertainty: distinguish PUT from HEAD or catalog reads with operation-level error context if further diagnosis is needed.

### Previous checkpoint — December 21, 12:31 PM ET

Backend3, xyquq.4. Verified 19,402 distinct hosted keys on 1,117 songs (6,321,868,149 compressed bytes). All 80 songs in each of batches 904 and 984 are serving. Resume at offset 1064. Eighteen ranked holds remain. No Pico scan or writer started.

- Batch 904 recovered two interrupted base reads and one upload interruption at 1fb44. Spark C receipt177/through0983.sqlite matched 17,962 hosted and 63 staged-only selections. To count analyzed gaps, left join variants to spark_coverage using (id,mode,lane,knees) and count pending variants without hosted receipts. That snapshot had 155,275 gaps, including staged-only work.
- Batch 984 recovered three interrupted reads and two upload interruptions at 2ece and a85. Each affected group had five confirmed uploads and no switches before recovery. Serial serving completed the last 65 songs.

### Previous checkpoint — December 21, 12:08 PM ET

Backend3, xyquq.4. Upload and serving records match for 16,522 distinct keys across 957 songs (5,392,822,066 compressed bytes). This covers 574 Daily variants and 886 ranked songs with 18 variants each. Offset 904 started on Spark C. Inspect receipts before recovering an interrupted group. Pico memory still prevents the one-time scan.

- Batch 744 added 79 songs, reaching 15,136 keys. Hold 23d7 for a Flow hash mismatch.
- Batch 824 added 77 songs. Hold 1d3f5 for a prototype hash mismatch (cc8hv now 13). Both 356b and 1e4ea stopped at 12 of 18 for missing Mixed anchors (6xt5d now five). No partial set published.
- Each batch recovered three interrupted base reads. Both upload interruptions had five confirmed uploads and no pointer changes in the affected group. Serial recovery finished those groups without replaying switched songs.

### Previous checkpoint — December 21, 11:45 AM ET

Backend3, xyquq.4. Batch 664 added 79 songs after four interrupted reads. Hold 820f for 6xt5d. Next offset 744. Eleven held for cc8hv and three for 6xt5d. The public receipt projection on Spark C (xyquq4/receipt177/current.sqlite) independently matched 13,714 hosted selections, 801 songs, 4,494,674,226 bytes: 574 Daily and 13,140 ranked. All 39 partial selections for the three anchor holds are staged only. The source ledger has 146,042 public songs. This snapshot uses December 21 scheduled data and frozen playlist membership, not the pending metadata scan. Query spark_coverage for status, not the frozen variants view used for ranked batching. Coder finished 1775025 and parent reran both synthetic tests successfully. No Pico database write or scan.

### Previous checkpoint — December 21, 11:35 AM ET

Backend3, xyquq.4. Batch 584 added 77 songs after recovering three interrupted reads. Verified 12,292 distinct serving keys and 4,021,563,599 bytes across 722 songs. Hold 32b18 at 13/18 for 6xt5d and 725 and 58e for cc8hv. Batch 664 started. Coder 2acd459c-b695-4a60-aeeb-e8c6865c0f7e verified running: add optional staged and hosted Spark receipt import to the existing SQLite projection, test with synthetic data, never change the frozen batching snapshot. Parent verifies real public receipts on Spark C.

### Previous checkpoint — December 21, 11:25 AM ET

Backend3, xyquq.4. Verified 10,906 distinct serving keys, 3,566,123,621 compressed bytes on 645 songs. This includes 574 Daily variants and 574 ranked songs with 18 variants each. Ten ranked songs remain held. Batch 424 added 77 songs after five interrupted reads and one upload interruption. Batch 504 added 80 songs after four interrupted reads and two upload interruptions. The serial runner recovered group 65. Each interrupted group had zero pointer switches before recovery. Batch 584 started on Spark C. Pico remains above admission; no metadata scan started.

### Previous checkpoint — December 21, 11:08 AM ET

Backend3, xyquq.4. Spark C CPU serving receipts match 8,080 unique uploads, 2,663,860,519 bytes across 488 songs through ranked offset 423. Batch 264 added 78 parents (6,640 cumulative keys). Hold 6100 for insufficient Mixed anchors (6xt5d) and 8790 for authored hash mismatch (cc8hv). Batch 344 added all 80 after recovering two interrupted base reads. Batch 424 staged 72 on first pass. Recover five uncached transport failures, skipping 7326, 1eb9 and 1495e for cc8hv. Reconcile the batch before advancing to 504. Pico scan not started: memory above admission.

### Previous checkpoint — December 21, 10:31 AM ET

Ranked staging resumed at offset 264 after checking the Latest 2b756538 Guest report. No storage repair or Daily replay needed.

- Problem and observed symptom: Guest requesting song 120, Expert Boxing, lanes off and knees on received HTTP 403.
- Expected behavior and root cause: selected Boxing and workout modifiers require Premium. `src/api/handler.js` checks `premiumRecipe` via `requireRecipeAccess` before map lookup. Guest denial is intentional.
- Evidence and reproduction: anonymous package GET with that selected-v1 recipe and originalDifficulty Expert returned `forbidden_tier` (“Boxing and workout modifiers are part of AeroBeat Premium.”). Flow/off/no knees returned 200. Strong catalog read matched the exact selector and converted key. Authenticated S3 GET returned 409,395 bytes with the expected SHA-256. Neither a wrong pointer nor a signed URL explains this API denial.
- Failed approaches: none. Corrective action: no backend change. Verification test: use plain Flow as Guest and a paid or admin account for Boxing. Remaining uncertainty: paid Latest playback has not been verified here.

### Previous checkpoint — December 21, 10:23 AM ET

Verified 5,236 distinct serving keys, 1,723,732,772 bytes across 330 songs. Popular: 259/264 parents switched (4,662 keys). Hold 474 alongside the prior four under cc8hv. A reset left five confirmed uploads and no switches for the group starting with 5c83. Conditional recovery brought the cumulative duplicate upload confirmations to ten, with no duplicate serving receipts. The ranked manifest generator a7a53ec matched the first four Spark manifests exactly (264 parents, 4,752 targets). Continue at eligible offset 264 with the same frozen SQLite ranking and scheduled inventory. Pico remains above the scan admission limit.

### Previous checkpoint — December 21, 10:14 AM ET

Verified 3,814 distinct serving keys, 1,258,781,757 bytes across 251 songs. Popular: 180/184 parents switched (3,240 keys). Next eligible offset 184. Hold 480, 5fc, 1fe5 and 1e99 under cc8hv for authored package hash failures. Commit 5472a7b passed on 78 songs. A reset after five upload receipts on 1230 had no switches in that group. Conditional recovery verified those five objects again. Count unique keys, not raw receipts: 3,819 upload confirmations, 3,814 serving confirmations, all distinct tuples matched.

### Previous checkpoint — December 21, 10:06 AM ET

Verified 2,410 serving keys on 173 songs (812,916,997 bytes). Popular: 102/104 parents switched, 1,836 keys. Hold 5fc alongside 480 for original package hash validation failure. The next 80 at offset 104 are staging. Serving 79 songs took almost 12 minutes serially. Test six concurrent selectors within one song, preserving song order, complete upload verification before switching, and stopping on failure after draining the group. Local concurrency and failure checks passed. The Pico scan remains unstarted.

### Previous checkpoint — December 21, 9:49 AM ET

Popular: 23/24 ranked eligible parents switched (414 selectors, 142,521,723 bytes). Hold 480: the original Easy Flow content hash failed validation before staging; do not retry unchanged. Four uncached jobs completed separately after worker interruption. Combined Daily and popular receipts match for 988 unique keys, 369,642,048 bytes. Next 80 parents starting at eligible offset 24 are staging on Spark C. Coordinator confirmed eight CPU workers and at most 1,000 keyed base reads per batch. For #1933, sent the owner cached per-level XR and camera counts for 11b49 and 120. No playback claim.

### Previous checkpoint — December 21, 9:35 AM ET

Daily: 574/574 eligible selectors on 71 songs uploaded and switched. S3 checksums and lengths matched before switching. Strong catalog reads and the Spark C batch ledger matched all 574 keys and 227,120,325 bytes. A connection reset left no completed records in the final eight-song group. Two four-song conditional batches finished that group without repeating any verified switches. No playback claim. Keep 56fc (18), 860 (7) and three unresolved bases (54) out. Also exclude 32b4b from popular. Next: highest-ranked eligible popular bases. Keep the single metadata scan held while Pico RSS exceeds the start limit.

### Previous checkpoint — December 21, 9:30 AM ET

Independent QA `e97025c8-7e44-46a0-b714-8b5e08f9b07d` passed all 574 Daily keys (227,120,325 compressed bytes), 71 parents, 503 annotations and 2,515 bindings. The 501 distinct payloads include identical bytes at different selector keys. Preserve each key. No staging defects. First serving batch at 9:29 AM ET: 11b49 and 120, 14/14 S3 checksum and length checks before 14 verified pointer switches, 5,514,508 bytes. IDs sent to bb75 for Latest. Not headset proof. Continue bounded Daily batches with `serve-batch.mjs`; Spark C `xyquq4/served.jsonl` records object and serving state. All 9,523 analyzed popular parent hashes matched the December 21 scheduled ledger, 9,522 after exclusions. Pico scan remains stopped before start by RSS.

### Prior checkpoint — December 21, 9:24 AM ET

Derrick lifted the 244-song playback hold at 9:23 AM ET (quote at original hold below). Keep individual exclusions. Daily generation finished on Spark C: 574/574 eligible outputs, 71 cached bases after 74 attempts within the amended 78 ceiling. GPU checks showed only the existing DeepSeek process. No uploads yet. QA `e97025c8-7e44-46a0-b714-8b5e08f9b07d` verified running against actual packages, paired annotations, hashes and selectors. Next: verify S3 batch bytes before switching the existing catalog pointers, then report first song IDs for Latest. Preserve old objects. Work through the approved popular list in rank order after Daily. Record each batch in the ledger.

### Earlier checkpoint — December 21, 9:22 AM ET

Backend3, xyquq.4 #2063. Derrick approved storage for Daily then the full ranked list through rank 23,539 (23,527 eligible including Daily). Estimated 422,771 new selectors, 159 GB, $3.65/month. Report size or cost more than 25% above forecast immediately. Preserve existing caches. Upload in batches and record each location. For 244 held songs stage bytes only, never switch the serving pointer. Unpopular non-Daily outputs remain on Sparks. No AWS compute or new resources.

Spark C: paired authoring `23ec274` passed the 18-selection reproduction. 532 private local outputs on 65 songs verified, no uploads. Three connection resets left six bases uncached with 68 attempts conservatively counted. Next: finish missing selectors within the approved GET limit, validate against the paired consumer, stage held bytes without enabling playback. One-shot metadata scan still awaits Pico memory admission. Keep score work and private Create transfers off.

### Earlier checkpoint — December 21, 9:15 AM ET

Derrick approved the xyquq.4 (#2063) Spark sequence in 6a155e7. Backend3 starts with private Daily staging. Coordinator bb75 chose Spark-only storage pending Derrick’s upload decision. No AWS compute, S3 or DynamoDB writes, metadata scan, private Create transfer or GPU use now. Cache each approved base read once. Keep staged locations separate from hosted coverage. Keep the Pico writer limits below.

Research `1cc3e64c-4838-4508-be0b-589cc7d19974` (verified running, then completed) joined the 244-song held roster against Daily gaps. Backend3 reproduced all counts and matched all 73 analyzed hashes to the December 21 ledger. Hold 25 excluded and 54 unresolved slots. Stage only 574 on 71 songs. Nothing may be published. Next check: locally read back pinned 1.2.8 packages, parent hashes and selectors on Spark C. Its installed 1.2.5 writer is obsolete. Use isolated code, the assigned CPU-only claim, exclusive prebake lock, empty CUDA visibility, nice 10, eight workers maximum and GPU checks before and after. The legacy GPU filler stays off.

### Daily diagnosis — December 21, 9:19 AM ET

Problem: private Spark C batch stopped partway, exit 123. Expected all eligible selections to validate before staging.
Observed symptom: `TypeError: Invalid alternating Mixed state` at authoring line 446 on five Boxing 360 starts. One independent `ECONNRESET` left an empty base directory. 266 selectors on 38 songs verified; 43 bases cached.
Root cause: `bakeStoredVariant` → `annotateMusicalVariants` → `bakeSelectedMusicalAnnotations` emits a constant Boxing stance. The old writer dependency requires Flow first. The current paired validator explicitly handles constant Boxing. A corrupt base is less likely because SHA checks passed. Socket failure occurred before a base was saved and cannot explain a deterministic validation exception.
Evidence: all five cached failures start at Boxing 360, knees off. Seven-selector songs pass; they do not exercise this combination.
Failed approaches: the pilot tested only seven selectors. No blind replay.
Corrective action: isolate the paired authoring dependency, leaving the shared writer unchanged. Resume missing outputs only. One interrupted base GET counts against the 73 ceiling even though no bytes were saved.
Verification test: run one affected cached song with the paired validator and check all 18 package bindings. Compare successful prior receipts before continuing.
Related files/components: service `54a753c`, selected-musical-baker.js:48,75, authoring `23ec274`, stage-local.mjs.
Remaining uncertainty: exact socket failure cause and whether other songs have distinct validator failures.

Derrick and Chip approved one read-only scan at 9:16 AM ET with no retries or AWS writes. Stop before 250,000 read request units. Report usage, price and failures. Coder `5849db4b-4300-49f7-a021-7a736c67e885` verified running then completed offline scan adapter checks. Pico RSS exceeded the start threshold; no scan yet.

### Prior checkpoint — December 21, 7:19 AM ET

Backend3 moved the reviewed xyquq.4 database to `.work/spark-prebake/coverage.sqlite` under both writer locks after Chip cleared local work on R7.21. Same file, mode 0600, ignored by Git. Reopened read-only: December 20, 4:37 AM ET snapshot, 146,000 eligible songs × 18 profiles, 715 recorded, 2,627,285 gaps, 24,894 cover objects including 5,434 with checksums. This is not the December 21 inventory. No refresh, AWS activity or generation.

Next: Coordinator to confirm metadata and Create scope with Derrick and Chip. No AWS; score and cover backfills remain idle. After the 6:09 AM ET heap crash and planned 6:39 AM ET upgrade, PID 645559 remained stable through the move (2.934 GB RSS, 2.876 GB anonymous). Serialize writers; start below 3.5/4.5 GB with unchanged service identity, stop at 4/5 GB or restart. Resume at most once per 30 minutes; two restarts in a day require renewed clearance.

### Prior checkpoint — December 20, 11:19 PM ET

Independent reviewer `ab6b8c1c-375f-4b07-94d2-33d3f88d579c` found no actionable defect in the actual local database built from `94bddd7`. All 146,000 states, ranks and selector complements matched. The 18 profiles reconcile to 715 recorded, 173,237 pending and 2,454,048 unconfirmed. Across 438,000 cover slots, 5,432/9,725/9,725 matched at 128/256/512. All 5,434 checksum-backed entries matched staged bytes. The 19 published Daily playlists were streamed, so the reviewer could verify precedence and totals but could not independently replay the 76 IDs. This is local inventory evidence only, not installed playback or publication.

The only remaining local step tonight is to move `.e5-recovery/coverage.sqlite` to the ignored service `.work/spark-prebake/coverage.sqlite` once main RSS is below 3.5 GB and anonymous memory below 4.5 GB. At 11:18 PM ET main RSS was 3.70 GB. No AWS reads, writes, generation or GPU until separate clearance. The Coordinator will take the metadata proposal to Derrick and Chip in the morning.

### Earlier decision — December 20, 11:09 PM ET

Backend3 `session-ddfe8229-ee45-4ebc-a769-5b38c96c8df0` owns xyquq.4. Derrick requires advance hosting of every variant for BeatSaver and Create, including 128/256/512 KTX2 covers. Preview reads only. Coordinator approved a local SQLite projection of the existing Spark ledger, not generation or service changes. Keep all other writers off, private uploads off Sparks, 128 unpublished and existing caches intact. Historical score packages 163,747/189,907 (next receipt 11,591); private covers 5,430/9,729 plus five pilots. No paid retry.

1. Extend `ops/spark-prebake` with song, source, priority, analysis, bsgen, selector, schema and cover metadata. Keep unknowns explicit. Document refresh and saved queries.
2. Reconcile local snapshots against the December 20 4:37 AM ET ledger: 146,000 eligible, 9,664 analyzed at bsgen 1.5.3, 715 current selections at heuristic 1.2.8. Check all 18 selectors and three cover sizes by Daily, curated, popular, rest. Review real database independently before Coordinator handoff. Nonvisual acceptance keys `ledger-charts`, `ledger-covers`.
3. Await separate release for writers. Spark-only catalog uses idle capacity after other work. Research worker `417302c5-d212-4fd0-a244-bdc24c50106b` completed timing review: historical B/C throughput implies roughly 2.5 worker seconds per selector, 9.5 continuous days with eight slots; bases about 140/hour per Spark. Not a current benchmark or a run approval.

### Projection checkpoint — December 20, 11:13 PM ET

First private SQLite build reconciles 715 current packages and 2,627,285 gaps. All 19 published playlists are Daily (76 songs). Cover adapter coder `844865ea-ad54-4000-9fe1-60c6543bad32` verified running then finished: join KTX2 listing and receipts by key and staged metadata by SHA. Of 24,894 distinct objects, 5,434 have known SHA, receipt date and KTX 4.4.2. Eligible catalog matches 5,432 small and 9,725 each larger; six versions unmatched. Next: move projection to durable private data, enrich versions and Create from read-only package metadata, test and independently review. No generation or non-ledger writers.

Proposed Spark run order (requires Derrick approval):

1. Daily: 599 analyzed gaps (~3 minutes at eight slots, 2.5 seconds per package). Hold 54 for three unresolved bases; inspect before estimating repairs. All 653 together would be ~3.4 minutes of selector work alone.
2. Remaining 172,638 analyzed gaps: ~15 continuous hours at eight slots using the existing `ops/spark-prebake/variants.mjs` on the Spark branch, not a new generation path. Refresh before launch.
3. Covers: 9,725 eligible matched songs already have 256 and 512. Resolve one ready song without a hash before deciding its cover work. Reconcile the six outside the match. Keep 128 private. The 4,293 matched small gaps are 172 batches of up to 25. At the recent supervised cadence of about five minutes per batch (including checks, score work and pauses), allow about 14 hours. This is not encoder time. The final 25 writes alone spanned about 3.8 seconds.
4. Resolve outstanding bases, curated then most-played then rest: 136,336 without confirmed analysis at 140/hour would take ~41 continuous days on one Spark if all required GPU work. Reconcile queued and held records first. Noncatalog jobs take priority. Coordinator must arrange the Spark Center GPU window and verify claims before use. Use assigned memory and shared CPU locks, admit at or below 89% and stop before 92%. No private Create transfer.

### Metadata decision — December 20, 11:16 PM ET

No AWS tonight. Do not run a scan or fetch more packages. Two verified gzip samples showed bsgen 1.5.3, heuristics 1.2.8 and 1.2.5 respectively, both with musicalVariants schema 4 and planner 4.0.0. Do not extrapolate to unsampled rows. Create is not in the local catalog export. Historical comparison is unknown on 168,556 distinct selector packages. QA `ab6b8c1c-375f-4b07-94d2-33d3f88d579c` launched and verified running for independent, local read-only review of the SQLite file. `python3 -B ops/spark-prebake/test_coverage.py` passed synthetic coverage, including completed bases and a separate Create input. See `ops/spark-prebake/coverage.md` for query and refresh instructions.

Morning proposal only, pending Derrick and Chip: one eventually consistent, throttled catalog scan, including provider, opaque source, base binding, recipe and version tags. The [scan charge](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Scan.html) depends on full bytes evaluated, not projection. For planning, 182,578 chart records averaging 4–8 KiB imply roughly 91,289–182,578 read request units, about $0.011–0.023 at [US East Standard on-demand pricing](https://aws.amazon.com/dynamodb/pricing/on-demand/) of $0.125 per million. This is not a cap: other providers and larger records can increase it. Confirm table size first; propose a 250,000 unit stop (~$0.031) with consumed capacity reported. No 63 GB package read is required for catalog tags. Envelope-only schemas remain unknown if absent from metadata.

### Earlier checkpoint — December 20, 10:14 PM ET

Chip renewed clearance at 10:09 PM ET after the whole service reached 5.081 GB of anonymous memory before a write. Start only below 3.5 GB main resident memory and 4.5 GB service anonymous memory. Stop at 4 GB resident, 5 GB anonymous or restart until cleared again. Serialize 10 scores or 25 private covers. Historical scores reached 163,657 after two more batches, each verified across 55 levels with health 5/5 before and after. Check receipts and xyquq.1 from offset 11,501.

### Earlier recovery — 10:05 PM ET

The 9:30 PM ET memory kill followed a completed score batch. The Bead note survived. Locked reconciliation matched 163,627 historical scores, 715 Latest and one standing fixture. The push completed before restart of work. Chip cleared only one writer at a time at 10:01 PM ET: 10 scores or 25 private covers. Start below 3.5 GB resident memory. Stop at 4 GB or a service restart and wait for fresh clearance. The first smaller batch added 10 and verified 11 across 55 levels. Health passed 5/5 before and after. Historical total 163,637. Next offset 11,481; check the latest xyquq.1 receipts before continuing.

## Create outcome — December 20

Create failed. Do not retry. The signed 10a648e8 uploader ran headlessly with original synthetic audio. Upload returned 201 and completion returned 200. The only g4dn.xlarge launched at 9:12:47 PM ET and was confirmed running twice. The job remained queued with zero attempts after 90 seconds. The approved exact conditional update marked it failed at 9:14:37 PM ET. No levels or chart counts were available. No playback. Instance-initiated shutdown was observed at 9:18:42 PM ET (355 seconds); EC2 confirmed termination at 9:25:06 PM ET. No further paid runs.

### Diagnosis — tobcd

The test submitted before the worker could poll. EC2 running twice confirmed capacity, not readiness. Kernel uptime 45.4 seconds at 9:13:42 PM ET puts the timeout at about 100 seconds. Console output shows the source download at 132 seconds, then worker service start, then cloud-init completion at 156 seconds. Template 65 starts the service only after the download and dependency installation. This explains zero leases without implying a conversion error.

Research child 3a2090dd-e4c3-4ae4-901c-1d094dcc2deb (verified running, returned) traced the installed queue and local worker filters. No conflicting selector found: aerobeat-queue, priority 2 above template minimum 1, upload outside the BeatSaver delay. Project and role tags count capacity, not job eligibility. Later poll success is unknown. To verify offline, replay these times against submission logic: a running VM must not release completion before worker readiness. For a future separately authorized test, require a positive worker poll before submitting, within the existing spend and shutdown bounds. Preserve the 90-second post-submit guard. No retry or shared changes.

Chip cleared serialized work at 9:02 PM ET. Earlier read rates included cached reads. Both inventories matched under lock. After repinning Pico, 25 additions passed readback with the previous package (130 levels), with health 5/5 before and after. Historical scores stand at 163,577 of 189,907. Private covers advanced by 100 to 5,155. After termination reconcile before returning to score offset 11,421. Stop at 4 GB resident memory or restart.

## Previous checkpoint — December 20, 7:56 PM ET

Hold scores at 11,396, private covers at 5,055 and Create unstarted. R7.19 memory passed (3.42, 3.65, 3.12 GB; no restart or memory kill), but reads averaged 64.45 GB/hour over the final half hour. Both leads notified. At 8:11 PM ET the current direction is hourly readings to Chip pending its next rollout. Resume only with explicit Chip clearance or hourly reads below about 10 GB/hour and memory below 4 GB. Keeping R7.19 is not clearance. Reconcile and repin before small batches, then the single AWS test.

## Previous checkpoint — December 20, 7:10 PM ET

R7.18 ran out of memory at 6:42 PM ET while both writers and Create were idle. R7.19 started at 6:56 PM ET. Keep paused unless all three memory readings at 30, 45 and 60 minutes are below 4.0 GB, the rise from 30 to 60 is at most 0.3 GB, reads are well below 46 GB/hour, there is no restart or memory kill, and the Chip rollout Lead has no objection. Report read deltas to both leads. Then reconcile, repin, run small batches and only then the single AWS test. Stop above 4.5 GB.

## Previous checkpoint — December 20, 5:47 PM ET

Keep both backfills and Create paused. After the 4:47 PM ET R7.18 restart, Pico memory rose from 3.56 GB at 30 minutes to 3.98 GB at 45 and 4.39 GB at 60. Both later readings exceeded the agreed 0.2 GB margin with this lane idle. No further restart or out-of-memory kill. Both leads notified. Wait for fresh clearance, then reconcile both inventories and repin the guards before small batches at scores 11,396 and covers 5,055. Pause at 4.5 GB. The one AWS test remains unstarted and follows small batches. Report start and end times to the rollout Lead.

## Previous checkpoint — December 20, 4:13 PM ET

Hold both backfills and AWS through Pico R7.18. Report memory at restart, +30 and +60 minutes to the Chip rollout Lead and bb75. Resume only after a flat +30 reading, fresh reconciliation and normal memory checks. At 3:57 PM ET Pico restarted after an out-of-memory kill while this lane was idle. Both locked inventories matched: 163,552 historical scores, 715 Latest and one fixture, 34,380 covers. Resume scores at 11,396 and covers at 5,055. No replay.

Create remains unstarted. bb75 approved the single tagged g4dn launch and conditional failure of only the matching synthetic job if still queued at 90 seconds. No retries, playback or shared changes. Check the one-shot marker before acting.

## Previous checkpoint — December 20, 3:27 PM ET

bb75 cleared PID 1571259 after reconciliation. The journal confirms an OOM kill during the earlier batch, not its cause. First resumed batch verified 25 additions and prior (130 levels), health 5/5 both sides. Historical 163,552/189,907. Hold at 11,396 until RSS falls below 4.5 billion bytes. Cover writer still waits for the Spark lock.

Create: read-only preflight passed with no eligible queue items or running workers. Use the exact 10a648e8 uploader function (not rendered UI) and original synthesized audio. bb75 approved launch-only idle 1 minute, fail-safe 6 minutes. Before paid execution, resolve the scheduled recheck risk if the worker never leases the synthetic job. No launch yet.

## Previous checkpoint — December 20, 3:16 PM ET

Backend3 (session-ddfe8229-ee45-4ebc-a769-5b38c96c8df0) holds both writers after the 2:54 PM ET restart. Locked read-only reconciliation found 21 additions, no unrecorded writes. SHA, metadata and pipeline checks passed on those plus the prior package (110 difficulty records). Historical 163,527/189,907; next offset 11,371 after coordinator clearance. Never replay 11,350.

xyquq, tracker create-installed: Derrick approved one short AWS Create test under $1. Use an original royalty-free clip and g4dn or cheapest working instance. Count all five served levels without playing and verify shutdown or terminate manually. No upload or launch yet. Check single-worker admission before signed submission; the installed launcher prefers g6.

## Previous checkpoint — December 20, 2:37 PM ET

xyquq.1: 163,431 of 189,907 historical packages verified. Latest and the standing fixture remain separate. Last batch added 25 and verified 130 difficulty records including the prior package. All five health checks passed before and after. Resume at `bash .e5-recovery/one-batch.sh song 11275` only if the latest Bead and receipts still agree. Use the newer verified checkpoint otherwise. Never replay an interrupted write.

## Backend3 — December 20, 1:01 PM ET

Owner session-ddfe8229-ee45-4ebc-a769-5b38c96c8df0, tracker song-backfill. R7.17 cleared by bb75. Recent and levels are live (033a4c51); signed checks pending. The older unscored-history assumption below was incorrect: completed songs store nested score.points. No legacy credit. After exact locked reconciliation, added 25 bound packages and read back all 25 plus the prior package (130 levels). Health passed 5/5 before and after. At 1:04 PM ET the next 25 also passed (130 levels and 5/5 health on both sides). Historical 162,931/189,907. Next: 10,775 receipts. Use the latest exact receipt count and Bead if newer. From workspace root `bash .e5-recovery/one-batch.sh song 10775` checks exclusions and admission, reconciles and processes one batch only. Checkpoint after each batch. Keep all earlier exclusions and private holds. PID 1364291.

## Backend2 handoff — December 20, 11:23 AM ET

Coordinator bb753827 requested a fresh session after Pico restarted at 10:50 AM ET. Both writers are idle. Wait for the ownership switch before new batches. The outgoing Lead is session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Beads are in aerobeat-web-assembly. Preserve shared edits and untracked node_modules. Work from the existing review/xyquq-song-pipeline and review/z56db-version-replay branches.

**First task after rollover — Library.** bb75 requested this after the checkpoint. Confirm the Library Bead and authorized scope with bb75 and c5fe8402 before any account lookup. For the single named account only, match the actual Recent filter and report only qualifying count and latest date, authored versus saved playlist counts, and today’s Daily date versus newest archive date with server time zone. Send aggregates only to pico/session-c5fe8402-4064-4112-8ebd-ea22b18862a6. No writes, identifiers, raw rows, sign-in or impersonation. This is separate from igdei; no Library lookup done yet.

For qa_pro_fixture, coordinate an exclusive check window and exact signed scope with bb75 before use. On Pico only, check private directory mode 0700 and file mode 0600 for .standing-qa/pro.json under the AeroBeat workspace. Use the existing approved local fixture reader in memory, not shell arguments, console output or transfers. Keep credentials off Spark. Stop if missing or expired and refer to the fixture owner. Do not replay setup, onboarding, signed probes, picks or plays. No fixture access granted by this handoff.

1. **igdei — decision pending.** Derrick’s exact words are on the Bead. feia6 and xyquq confirm approval of a per-chart adjustment on December 18: divide matching straight Flow targets by played targets once (316/323 = 0.978). Do not apply fixed mode or extra turn factors. tus4o’s proposed 0.90 far-spawn modifier is separate. n6g0 at 99cc9879 awards achievements free and permits Pro use of earned themes. Keep workout awards. Proposed to bb75: sum the already adjusted score of each legitimate completed song once, including repeats. Never add playlist totals. Start at level 1. Each step from L costs 100,000 × (1 + max(0,L−9)²). Level 10 costs 900k cumulative. At an illustrative 100k each, 22 songs yield 2.2M, level 12, 400k to 13. No positive points were recorded on those completions. A separate 100k progression-only credit per verified unscored legacy completion is a proposal, not measured performance. Await approval on scoring, legacy treatment and unlocks. No further account reads, signed tests or changes.
2. **xyquq.1 #1937 under xyquq #1933.** After the last 25 additions (130 levels checked, health 5/5 both sides), both locks were acquired and live inventories reconciled read-only after restart. Exact: 162,881/189,907 historical, 715 Latest, one private fixture. All 10,726 new tags matched. Remaining 27,026: 13,708 bound, 5,936 base, 41 legacy and 7,341 mapper. No replay. From the AeroBeat workspace, compare live song-scores/v1/ Key and ETag pairs with .e5-recovery/reconcile.py 10725 under .e5-recovery/writer.lock. Check the prior and next 25 unreceipted bound rows of reconciled/missing.jsonl against exclusions. Next approved operation after ownership confirmation: node --preserve-symlinks --max-old-space-size=256 .e5-recovery/resume.mjs apply 10725 25. Use aerobeat profile, us-east-1, one attempt, foreground, nonblocking exclusive lock. Read back each addition. Checkpoint receipts and Bead after each batch. Stop on restart, OOM or service RSS or anonymous memory above 5 billion bytes. Reconcile before resuming. Last PID 1227131. Keep heavy work off Pico.
3. **uo8qp / s4p8b.** See .e5-replay/.plans/2026-12-18-cover-variants.md. Client s4p8b.1 belongs to 992441ca. No duplicate Quest work. Library Lead c5fe8402 routed to bb75 for account and fixture scope.
4. **Remaining acceptance.** Check board visibility and outstanding surfaces with owners, update tracker (song-backfill, song-api, create-api, 3vrj6-personal, cover rows), then independent artifact review. API c5f7b29d installed once, not a client build. Keep 5r9nl.1 shelved. No replays of installs, captures, onboarding or 56fc. Former hold: keep 244 Daily slots private until compatible Live 0.1.12 headset evidence AND explicit bb75 clearance. **Lifted December 21, 9:23 AM ET** by Derrick via bb75: “Lift the hold, AeroBeat is just me testing right now with no active players”. For approved Daily and popular batches, verify uploaded bytes before switching pointers. This does not waive individual exclusions. Retain videos. No 860 attempts; exclude 32b4b, 66e6, 567 and 238a. No GPU, EC2, worker deployment, cache bust or releases. Earlier milestones below are history, not instructions to repeat.

December 20, 10:45 AM ET — Backend2, igdei. Quest 3 Latest c3c18990 shows dashes after completed workouts. The installed API c5f7b29d matches the saved deployment by SHA-256. Its achievements.progress returns null for both Level and Points regardless of completions (src/domain/achievements.js:59). GET /v1/me with a time zone passes those values through. The pinned UI 74202977 displays dashes for nonnumbers and preserves numeric zero. The named account’s read-only activity check confirmed completed songs and playlists but no positive points fields. No account writes or sign-in. Chart scoring metadata cannot repair this. The Coordinator asked Derrick for scoring and level rules. Hold changes until Derrick answers. Verify a signed Home refresh against the agreed rules, including older completions.

xyquq.1: Two more conditional batches of 100 passed read-back and health 5/5 on both sides. Continue at 10,700 receipts, 162,856/189,907 historical, 715 Latest and one private fixture; 27,051 historical gaps remain.

December 20, 10:16 AM ET — Backend2, xyquq.1. Full inventory matched 162,656 of 189,907 historical packages, all 715 Latest and one separate private fixture. All 10,501 new object tags matched. The final 25 additions passed read-back across 130 levels including the preceding package. Health passed 5/5 before and after. Continue from 10,500 receipts with 27,251 historical gaps remaining. Use the latest Bead and receipts for subsequent offsets.

December 20, 9:38 AM ET — Backend2, xyquq.1. After Pico restarted at 9:12 AM ET, the locked read-only inventory matched 162,156 historical packages, 715 Latest and one private fixture. All 10,001 new object tags matched. Added 25 missing packages and verified 26 including the previous one across 130 levels. Health passed 5/5 before and after. Now 162,181/189,907 historical. Continue small conditional additions from receipt 10,025. Reconcile again before writing after any restart.

December 20, 8:13 AM ET — xyquq.1: after Pico restarted, locked reconciliation matched 9,470 historical receipts and the separate private fixture. With the service stable, added 25 missing packages and verified 26 including the previous one (130 levels). Health passed 5/5 before and after. Next offset 9,495: 161,651/189,907 historical, plus 715 Latest and one private. Continue small conditional batches and checkpoint each offset. On restart stop, reconcile read-only and resume only after a clean check, per bb75 at 8:11 AM ET.

December 20, 3:17 AM ET — h2qm4 handoff complete. The authorized Daily 56fc Flow 360 knees-off selection matched the stored version and package. Metadata confirmed the exact cache hit before the pick. Metadata, pick and matching package each returned 200 once. Five levels, 5,199,766 decoded bytes, verified response digest db6f66ad3a9359168f916386e90a8da5759d8b3d4569a0fe1291485cddea6e26. Sent sanitized local replay paths to 6d349cb9. No audio, play, score submission or retry. a647 separately confirmed Latest Daily Personal empty, Friends off and Settings navigation. Next: reconcile 9,470 receipts before continuing the approved score batch.

December 20, 2:45 AM ET — Backend2 resumed after the context limit cleared. No service restart or OOM. Decision on 5r9nl.1: keep native revalidation. Performance (0b3dada8) measured HTTP 304 and 266 bytes transferred on Guest Preview after browser restart. The draft stays shelved. No version field, release or acceptance row is needed. This supersedes the earlier proposal below.

December 20, 2:53 AM ET — xyquq.1: reconciled 9,370 receipts, added 100 scores and verified 101 packages across 505 levels. Health 5/5 before and after. Exact historical count 161,626 of 189,907 plus 715 Latest and one separate private fixture. Next bound batch starts at 9,470 receipts. Continue approved conditional additions with health and read-back checks. The signed Daily/Settings check belongs to a647, once and read-only. No additional plays.

December 20, 1:47 AM ET — 3vrj6.1 installed once and closed. Revision c5f7b29d is Active/Successful, SHA-256 4d5e0092759a61a945edf588e399f6218073be010168816245484abe20e28b03. Health passed 5/5 before and after. Guest Personal returned 401 and Global 400. Paid adult with sharing off returned 200 private, no-store with mine and last null for an unused ID. Nonempty scores and isolation passed bundled tests only. Publication, boards and Coordinator notified. Do not replay. Next: 5r9nl.1, track the package after score enrichment without downloading the whole archive on each menu read.

December 20, 1:45 AM ET — Backend2: context recovered and goal resumed. bb75 cleared 3vrj6.1. Use process RSS and anonymous memory, not cache-inclusive totals. Both were under 4.1 GB with no restart or OOM. Pause above 5 GB on either measure, on restart or OOM. Release only the reviewed Best/Last patch once using the checks below.

Next, separately, 5r9nl.1 under 5r9nl: expose the delivered BeatSaver package version on playlist songs, not the stored chart or archive digest. Omit for takedowns. Document the field, test missing and stale metadata and change detection, review the bundle, then serialize with rollback and health before and after. Compare the installed field to actual delivery and notify Performance. Tracker keys 3vrj6-personal and 5r9nl-version, owner session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Signed upload reached Home and Preview with audio and package 200; Results timed out, no score and no replay.

December 20, 12:53 AM ET — 3vrj6.1: bb75 clarified that memory must be well below 6 GB. Restart alone is not clearance. Pico still used 6.27 of 6.44 GB after restart. No deployment attempted. Backend2 retains the verified candidate and rollback. Run the guarded checks below once safe and report installed results to a647, bb75 and 467.

December 19, 11:30 PM ET — 3vrj6.1 has not deployed. Pico reached 6.43 of 6.44 GB at 11:25 PM ET. Per bb75, wait for a restart or clear drop in memory before releasing. Candidate a9fd166 changes only the approved handler in the installed package. Independent review verified four unchanged files and all 11 bundled tests, including owner isolation and Friends off. Off-host rollback decrypted to the exact baseline hash. Recheck revision 20192984, health and headroom under both writer locks before the one-shot update. Verify installed Guest rejection and signed private response, then notify a647 and bb75. Do not replay after interruption.

Performance confirmed paid Latest XR Home at 10:53 PM ET. No more onboarding actions. Historical scores remain at 161,526 of 189,907; resume from 9,370 receipts separately from the private fixture.

December 19, 10:49 PM ET — Backend2: the API is active and healthy. Derrick approved synthetic onboarding via bb75. Confirmed rights were absent, recorded the promise once for qa_pro_fixture, then verified the same timestamp, adult Pro identity and sharing off. Health passed 5/5 before and after. 0b3dada8 is asked to confirm Latest Home. Do not repeat setup.

3vrj6.1 under 3vrj6: bb75 approved releasing a647’s 5e5e6d9 owner-only playlist Best/Last after the expected Pico restart. Local candidate passed 11/11 leaderboard tests. Preserve Create documentation, update README and inspect the installed baseline before preparing a handler-only change. Serialize with verified rollback, health on both sides and signed and anonymous readback. Notify a647 and bb75. No Friends or sharing changes.

xyquq.1: 161,526/189,907 historical, 715 Latest and one separate private fixture reconciled. At 9,370 historical receipts, 15,063 bound, 5,936 base, 41 legacy and 7,341 mapper remain. Reconcile again before resuming additions.

December 19, 9:52 PM ET — xyquq.1: 161,426/189,907 historical scores, 715 Latest and one separate private fixture reconciled. Added 100, verified 505 levels including the previous receipt, matched 9,271 new ETags and passed health 5/5 before and after. Backend2 continues at 9,270 historical receipts with 15,163 bound, 5,936 base, 41 legacy and 7,341 mapper gaps. Latest passed age and handle but stopped before Home at the music rights promise. Asked bb75 to obtain explicit authorization for that account-level commitment. No acceptance or bypass. This does not block storage work.

December 19, 9:39 PM ET — a647 confirmed the signed package returned 200 and all five expected timing lengths. Library showed the same private ready song. Personal returned 200 empty and audio returned 200. For xyquq.3, bb75 requested only a synthetic handle to clear Latest onboarding. Added it once. The first comparison expected the bare name, but the service appends a four-digit suffix. Fresh read-only checks of both profiles verified the same suffixed handle, paid adult, ageRequired false, Friends and search off and all five shares off. Health passed 5/5 on both sides. No tier or auth change. Requested actual Latest Home confirmation from 0b3dada8. Do not replay setup.

December 19, 9:34 PM ET — bb75 approved one derived object for the standing synthetic upload. Rechecked the exact catalog row and takedown state, conditionally added it and verified identical stored bytes and all five pipeline levels. Health passed 5/5 before and after. The private standing-score.json receipt is separate from the 9,170 historical additions. All 9,171 new ETags matched. No athlete, chart, visibility or worker changes. Asked a647 for installed signed readback. Next historical batch starts at 9,170.

December 19, 9:30 PM ET — xyquq.1: 161,326 historical + 715 Latest reconciled, 9,170 additions. Keep new uploads separate from this frozen inventory.

### Standing private upload diagnosis

- Problem: the signed default package should provide Flow and Boxing timing counts for XR and camera.
- Observed symptom: a647 got HTTP 200 twice but 0/5 levels had `scoreMetadata` or `forwardMs`.
- Root cause: the new upload has no derived score object. `fetchPackage` checks the compressed digest, calls `cachedScores` and returns the unchanged package when no scores exist.
- Evidence: one catalog row, matching package digest and zero objects at the expected key. With that real package, the pipeline returned 0/5 without the object and 5/5 with in-memory `packageScores` output. All four timing arrays contained 37, 168, 215, 290 and 298 entries respectively by level. A digest mismatch is ruled out. A client-only issue cannot explain the pipeline reproduction.
- Failed approaches: no repair attempted. Repeated reads do not populate the cache.
- Corrective action: requested confirmation for one separate conditional addition. No reupload or identity, sharing, chart or worker change.
- Verification test: verify stored bytes, then have a647 repeat the original signed GET and check five levels, unchanged song and privacy.
- Related files/components: `src/pipeline/generate.js:643–654`, `src/pipeline/score-package.js`.
- Remaining uncertainty: why the worker omitted the object needs worker version and conversion evidence. A single addition would not establish autosave for future uploads.

December 19, 9:24 PM ET — xyquq.1: the interrupted batch saved 27 of 100. Live storage matched all 9,045 additions, 161,201 historical and 715 Latest scores. Lambda 20192984 is active. A read-only check verified the last receipt and next candidate across ten levels. Health passed 5/5 before and after. Installed b769 now delivers Flow and Boxing counts for XR and camera on 5/5 levels with a matching response digest. Continue only missing scores from receipt 9,045: 15,388 bound, 5,936 base, 41 legacy and 7,341 mapper. No replay.

December 19, 8:32 PM ET — Reconciled 8,917 additions: 161,073 historical plus 715 Latest. Continue with 15,515 bound, 5,937 base, 41 legacy and 7,341 mapper scores. For xyquq.3, retain the one synthetic Pro fixture. Completed normal adult setup and disabled default sharing. Both signed profile reads confirmed adult Pro, Friends and search disabled and all five share switches off. Health passed 5/5 before and after. The synthetic upload completed on its first queue attempt. Notified a647 for installed signed checks. Do not recreate the fixture or replay onboarding.

December 19, 8:09 PM ET — Recovered both Pico interruptions. No writers survived. Storage matched 8,613 additions. Lambda 20192984 remained active and health passed 5/5. Added four default scores first: installed 6b55, 72eb, 38eb and 6d96 went from 0/20 to 20/20 levels with Flow and Boxing counts for XR and camera. Notified a647 for Personal testing. Added 100 bound scores and reconciled all 8,717 receipts: 160,873 historical plus 715 Latest. Next: 15,715 bound, 5,937 base, 41 legacy and 7,341 mapper. Use short locked foreground batches on Pico; never replay completed writes.

December 19, 7:18 PM ET — At 7:17 PM ET storage matched 159,586 historical, 715 Latest and all 7,430 receipt ETags. The next batch is interruptible. After the planned Pico restart reconcile actual receipts and live keys under lock, confirm Lambda state and health, and report to bb75. No deployment in flight. Prioritize the 20 default levels reported missing metadata by a647; confirm actual served packages and notify a647 when covered. Run long work on Spark-C; keep credentialed operations short on Pico. Never replay completed writes.

December 19, 7:00 PM ET — Pico stopped both local jobs mid-batch. No score writer or lock remained. The live list matched all 5,430 new receipts, 157,586 historical scores and 715 Latest. The remaining 32,321 are 18,998 bound, 5,941 base, 41 legacy and 7,341 mapper. Restarted locked bound additions at receipt 5,430. Reconcile after each batch or interruption; the next planned batch end is not a verified count.

December 19, 6:36 PM ET — Four locked batches added 4,000 selections. Exact reconciliation: 156,970 historical and 715 separate Latest, all 4,814 receipt ETags matched. Remaining: 19,614 bound selections, 5,941 base charts, 41 legacy and 7,341 mapper scores. Read-only package delivery passed for five base charts including b769 (25 levels with Flow and Boxing, both XR and camera). The runner now supports an explicit base argument and still defaults to bound. Next locked run starts at 4,814 with reconciliation and a base dry run before further bound additions. Installed b769 remains pending.

December 19, 6:02 PM ET — Recovered after another interruption. Storage matched 152,970 of 189,907 historical scores, 715 separate Latest scores and all 814 receipt ETags. The 36,937 remaining gaps were 23,614 bound, 5,941 base, 41 legacy and 7,341 mapper. Restarted one locked writer from receipt 814. It rechecks the last score and reconciles after each of up to four sequential 1,000-score batches. Treat only reconciled counts as verified. On interruption check the writer and lock, then reconcile the actual receipt count before restarting.

December 19, 5:34 PM ET — The writer stopped after 92 more additions. At 5:31 PM ET storage matched 152,493 historical plus 715 Latest, including all 337 receipt ETags. No extra keys. The restarted writer rechecked the last score against the source and five delivered levels before adding more. It locks .e5-recovery/writer.lock and flushes each success to new-only.jsonl. Reconcile the actual receipt count after every interruption, never the projected batch end. Current batch starts at 337 and targets 1,337. Keep AWS access on Pico; no credential transfer. Next: reconcile, continue bound selections, then bases, legacy and mapper.

December 19, 4:36 PM ET — Backend2 xyquq.1 #1937 resumed. Another 190 conditional additions passed checksum and package delivery (950 levels), health 5/5 before and after. Storage matched 152,401 historical keys plus 715 Latest and all 245 new receipt ETags. Continue sequential batches with reconciliation between them: 24,183 bound, 5,941 bases, then 41 legacy and 7,341 mapper. Check installed b769 after bases.

Assembly xyquq.1 under xyquq #1933. Active December 18. Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Maximum safe integer rounds. bb75 confirmed at 10:59 AM ET. Start isolated on service fbd2c0e and vendor a85a3dd. No Live, worker changes, chart regeneration or GPU.

December 19, 4:26 PM ET — Five interrupted groups repaired. Research child c4e8a0dc-0864-42d2-bbf6-f053ab8a4f22 verified running and completed exact reconstruction in .e5-recovery/reconciled. Checked counts and builder: 189,907 distinct historical keys, 715 Latest, zero extras. Verified 40 prior scores against chart digests, metadata and fetchPackage (200 levels). Dry run and conditional add of 55 gaps passed with full checksum and fetchPackage readback (275 levels). Health 5/5 before and after both runs. Only those 55 are in .e5-recovery/new-only.jsonl. At 4:27 PM ET storage matched all 152,211 historical and 715 Latest keys exactly. All 55 new ETags matched. Continue sequentially with 24,373 bound selections and 5,941 bases, then 41 legacy and 7,341 mapper keys (37,696 total). No API change.

December 19, 4:17 PM ET — Outage hold lifted by bb75. Sequential storage listing resolved all 168 gaps with older chart objects and 10 additions with none. All 537 displaced score hashes matched older paths (four also had flat files). Child 96f7f89a recovered 182,578 catalog rows. Combined with 151,619 surviving historical matches, 152,156 historical score keys are listed; 715 Latest are separate. This is not byte verification or rollback authority. Reconstruct the exact missing 37,751 keys before any writes. Five interrupted groups have 40 listed and 55 missing out of 95. Verify the 40 against their source bytes first. Resume sequential conditional additions only, verify checksums and health, and record only new receipts. Keep standalone b769, legacy and mapper checks in scope. Recreate any deployment rollback off Pico.

December 19, 2:47 PM ET — Recovery in progress. The December 18 batch stopped after 348 groups and 6,587 verified objects (32,935 levels). Final health failed DNS lookup at 9:34 PM ET. The initial storage failure is unknown. The host rebooted and the temporary inventory, scripts and rollback receipts are gone. No writer survived. DNS, AWS identity and guest health 5/5 now pass. A read-only listing found 152,871 score keys, consistent with 152,156 historical plus 715 Latest, not yet reconciled. Do not replay old group offsets or classify the listing as deletion authority. Rebuild exact inputs, separate Latest, compare keys and verify partial groups before adding missing objects. Keep recovery data in the private project directory .e5-recovery outside Git. Research child 96f7f89a-9455-4814-96ec-aa722e951ae1 verified running: recover catalog projection and identify changes. Parent owns storage comparison and mapper index. Installed mapper 570 passed all three difficulties at 9:29 PM ET December 18: XR and camera counts 462/639/825, matching arrays and response digests.

9:20 PM ET: Reconciled 145,569 of 189,907 keys through group 7723. No missing or extra keys. The resumed batch verified 4,518 objects and 22,590 levels. Health passed 5/5 before and after. One job now runs groups 7724–14018 in sequence, stopping on any failed health or reconciliation check at 8724, 9553 or 14019. Check standalone b769 after group 12608. Keep legacy and mapper writes on hold until 182,525 exact keys at 14019.

9:10 PM ET: Recovery passed. Restored the two receipts after exact byte, score, timestamp and checksum checks. Added 50 missing objects. All 95 objects and 475 levels in the five partial groups verified. Health passed 5/5 before and after. Reconciled 141,051 of 189,907 keys, zero missing or extra. Continue from 7483; check apply7483.log and reconcile7724.log for 145,569 before moving on to 7724–8723.

9:09 PM ET: Recovery checkpoint. `Error: unknown job bash-162`; no writer or final log. Expected 145,569 keys through 7723. Found 140,999 distinct receipts, zero extra, 4,570 missing. Five partial groups start at 7478. Two next objects (99330ef8 and 29578324) exist at the last successful write time, 8:47:44 PM ET. Three others are absent. This matches interruption between conditional creation and local receipt append, not duplicate keys. The interruption trigger is unknown. Prior repairs concerned different keys. Recheck the two stored checksums against regenerated metadata before restoring their receipts. Verify the five partial groups, then finish 7483–7723 and reconcile before advancing. No replay of complete groups. Test-only 9c315c5 corrected the plain digest expectation; focused suites passed 15/15.

8:18 PM ET: Batch 5724–6723 verified 18,800 objects and 94,000 levels. Health passed 5/5. Reconciled 126,797 of 189,907 historical keys, zero missing or extra. Batch 6724–7723 started. Check reconcile7724.log before continuing. Current API 20192984 includes the separately verified package error header fix. No scoring changes in that install.

7:40 PM ET: Batch 4724–5723 verified 18,843 objects and 94,215 levels. Health passed 5/5. Reconciled 107,997 of 189,907 historical keys with zero missing or extra. Continue 5724–6723, then reconcile 6724. No overlap with the Latest release. Signed Create proof remains separate: the local two-chart ZIP was generated output, not an accepted upload. Free accounts default to zero audio uploads.

7:08 PM ET: Guest b769 Global returned 200 with valid rows. Personal and Friends returned 401. Create lead c5fe confirmed local synthetic f61b4b8 Results, completed song_play (201), refreshed Personal Best and Latest all agreed at 101,900 points. Accuracy differed (87.8 vs 81.7); do not claim parity. Local da1e10d retry, reload and XR playback passed. Installed signed checks remain separate. No live athlete writes.

6:59 PM ET: Batch 4361–4723 verified 6,833 objects and 34,165 levels. Health passed 5/5. Reconciled 89,154 of 189,907 historical keys, zero missing or extra. Batch 4724–5723 started; reconcile 5724 next. Keep the 715 new Latest selections separate. The legacy and mapper tail remains dry-only until reconciliation at 14019.

6:40 PM ET: Restart interrupted five groups (4356–4360). Conditional writes filled 24 gaps and verified all 95 objects and 475 levels. Health passed before and after. Reconciled 82,321 distinct keys through group 4360 with no missing or extra keys. Continue 4361–4723, then reconcile 4724. Installed guest b769 selected Flow delivered five scored levels with a matching response digest. Its separate standalone base awaits backfill. Guest Boxing correctly returned 403.

5:44 PM ET: Installed ZIP 4fcda894 once. Verified settled revision 0e4791d8 twice after interim update ID differed. Configuration unchanged, health 6/6 before and after. Rollback guard uses settled revision. Verify score delivery on existing packages only. Batch 2724–3723 passed 18,873 objects, 94,365 levels and health 5/5. Reconciled 70,325 distinct objects without missing or extra keys. Batch 3724–4723 running; reconcile 4724 next.

5:41 PM ET: f61b4b8 + vendor ffae1ae built ZIP 4fcda894 from the installed 51fd6465 overlay. Normal consent-based boards persist across visibility changes; only authorized viewers may read. Local 5/5 and independent packaged review 20/20 passed including enriched and plain digests. Guard installation against revision 0be6f131 and rollback to 51fd6465 on regression. Check guest health before and after. Signed installed checks remain separate.

5:12 PM ET: Reconciled 51,452 distinct private objects through group 2723 with no missing or extra receipts. Latest batch verified 94,355 levels and health 5/5. Batch 2724–3723 running; reconcile 3724 next. QA reproduced a stale digest on eef617e1 when cached scores were attached. Service 2829dc4 hashes delivered bytes and integrates upload access. Rebuild the Lambda overlay and repeat packaged checks before installation.

3:53 PM ET: Built local integrated Lambda eef617e1 from rollback ZIP 51fd6465. Candidate tests passed 2/2 for conditional HTTP and 3/3 for generated and mapper delivery using the bundled pipeline. Independent QA 9d455058-5cf3-4643-a6a5-f76412f72962 verified running on the candidate. Check signed visibility, score recording and installed behavior preservation for song-api and create-api. Not deployed.

3:48 PM ET: Verified 32,581 distinct keys through group 1723 including pilot. Recheck covered 18,871 files and 94,355 levels, with 17,117 new writes and health 5/5. Three conditional writes landed at 2:44:55–56 PM ET just after the last recorded writes at 2:44:54 PM ET. Recovered these three receipts using matching checksum readbacks and storage timestamps; marked recovered separately. No missing or extra keys. Started groups 1724–2723. Check apply1724.log, then run reconcile.mjs 2724 before advancing.

3:03 PM ET: Groups through 723 passed, 13,711 distinct keys including pilot, 68,535 bound levels. Host interruption left 15,461 distinct ledger entries, no process and no final result for 724–1724. Resumed this range with conditional writes and checksum comparison of existing objects. Check reconcile724.log, health and ledger before advancing. Never count an existing object as a new creation.

Earlier: xyquq.1 #1937, service 14d2981 and vendor 284acd4. Offline QA e926c11a-dfec-4546-b092-8f12a1755c6f verified running to check all score keys and repeat Clarity delivery after the key change. QA returned 25/25 Clarity wrappers with unchanged chart data. There were 182,565 unique keys for 182,567 rows. Both duplicate pairs (751f Flow and a83b Mixed) have matching map IDs, input digests, package hashes and profiles. Recomputed all 44 legacy inputs from checksum-verified bytes. Both duplicate pairs had identical scores on every difficulty (10/10). Use 42 unique legacy outputs. First 124 of 9,553 bound groups passed conditional storage. Verified 2,352 files and 11,760 levels through fetchPackage after checksum readback. Health 5/5 before and after each batch. Rollback list had 2,356 distinct keys including the pilot. The current mapper index matched the saved index at 1:41 PM ET. Its 7,342 hashes do not overlap the generated bases. Target: 189,907 distinct keys. Five concurrent groups passed dry runs on 95 generated packages and five standalone bases. Started parallel.mjs apply 124 224 (end exclusive); reconcile before advancing. Indices 0–9552 are bound groups, 9553–14018 standalone bases. Legacy and mapper charts follow. Tracker rows song-storage, song-conversion, song-backfill and song-api.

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
