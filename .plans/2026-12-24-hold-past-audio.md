# Hold songs whose notes run past the audio (no note cutting)

**Status:** sent to fcb for review Dec 24. Nothing live has changed.

## Problem

The converter cut notes that ended 0.25 to 5 seconds past the audio. It did this after the
package was validated and hashed, so the later hash check failed (`flow_content_hash_mismatch`
or `prototype_content_hash_mismatch`). It also broke Derrick's rule that notes are never cut.
Backend3 diagnosed this and reproduced it with a synthetic song.

## Change

- `trimPastAudio` is deleted. New generation and reconversion both use the read-only `chartSanity`.
- The check runs before annotation and before the converted package is stored.
- Any note ending after the audio holds the song. One microsecond is allowed for rounding (agreed by fcb).
- Validation is not relaxed and nothing is rehashed.
- Messages show three decimals, because an overrun can now be a few milliseconds.

## Versions

- Git: `aerobeat-bsgen-service`, branch `fix/hold-past-audio`, based on `a74b30b`.
- The deployed `service-a74b30b` folder is not identical to Git `a74b30b` (it lacks the Flow chain
  filter, among others). `ops/spark-prebake/hold-past-audio.patch` is therefore made against the
  deployed folder (tree `b8b0c8a5…`) and gives tree
  `296a0d1aedf3266a1e6bf03c7bc6bd64fa915e4aee9381875e01d84732d46e43`.
- `chart-sanity.js`: `20140d6d3f770cb3790286a9228ae252e069899af4a1d2197509913e7bfe796d`
- `generate.js` (deployed): `e13b248bff697682efc86ff9eee0c8a56c91f03626009e6beafde8b11e378443`

## Test results (offline, Spark C)

- Deployed folder with the fix: 16 of 16. Git version with the fix: 16 of 16.
- Phase code (`hold-continue.offline.mjs`, `gpu-split.offline.mjs`) with the fixed service: 6 of 6.
- Negative control: both end-to-end hold tests fail on the deployed folder without the fix.
- `pipeline.test.js`: 9 tests fail with "Lane rulebook cannot fit…". The same 9 fail on unmodified `a74b30b`.
- Not tested: a real late song on the GPU.

## Effect on existing songs (Backend3 counts)

33 of 4,160 checked songs on A and D end 2.54 to 239.82 ms past the audio. They were accepted with
every note intact, and new songs like them would now be held. No trimmed song was found in storage.
Spark C's GPU songs are not counted yet.

## Rollout, after fcb approves

1. Spark C at its next phase end: new service folder with the tree above, same phase code (pin `8003871c…`).
2. Spark A only after C holds a real late song and stages the next one.
3. Rollback: point `service` back at the previous folder and start a new phase.

## Rebased on the live canary (3:15 AM ET), replaces the patch and rollout base above

- `hold-past-audio.patch` is now made against C's live folder `service-a74b30b-hold-length`
  (tree `8e98383f…`). Patch SHA-256 `081081682f5716a5af7c42ac704a0af2dbdbc861908a9fd0c4e9f0e1c46df7b9`.
  The result is the same tree, `296a0d1a…`; hold-and-continue and the length fix are kept.
- New batch test in `hold-continue.offline.mjs`: songs 0.1 s and 1 s late are held, the next song stages,
  and a different failure ends the batch. Phase tests: 7 of 7 with the fix. Without it, that one test fails.
- The first version of that test failed because it assumed the wrong fixture tempo. Only the test changed.
- fcb's order: C gets this only after the canary holds a real late song and stages the next one. One change per switch.
- Git-versus-live drift: Bead `da54-fj7`.
- fbfc: its audio was deleted after the crash, so no offline rerun was possible. bb75 approved one private
  download and generator-only rerun, but only if a second song crashes the generator.

## Independent review (3:20 AM ET)

GO on patch `081081682f57…`, tree `296a0d1a…`, no blockers. Follow-ups:

1. `playlist-check.js` uses the same check. Before this code reaches the API, count stored songs that end up to 0.25 s late, because they would start failing the playlist check.
2. `auto-relaunch.sh` refuses to relaunch after any held row. Update it before Spark A gets hold-and-continue.
3. Already in the base: `chartSanity` ignores tempo stops and lets NaN note times through.
4. Already in the base: a phase where every song is held ends as "no-first-ok" and looks like a failure.

Backend3's final counts: 41 of 6,401 checked songs end 0.725 to 239.82 ms late, and no trimmed songs were detected. For CPU-made songs it checked one Flow variant as a stand-in.

## fcb GO for Spark C, with conditions (3:28 AM ET)

- Baseline on the real trees, Spark C: 49 of 59 pass on both unpatched `8e98383f…` and patched `296a0d1a…`, with the same results and same error lines.
- That is 10 failures, not the 9 seen on the Git version. The extra one, "themeId-only PUT preserves scheduled playlists", fails on both live trees. The Git tests expect a newer `playlists.js` (drift, Bead `da54-fj7`).
- Staged on C, not linked: `service-a74b30b-nocut`, tree `296a0d1aedf3266a1e6bf03c7bc6bd64fa915e4aee9381875e01d84732d46e43`.
- Switch only at a natural phase end, after the canary has held a real late song and staged the next one. Keep `service-a74b30b-hold-length`. thuah goes to C at a later phase end, rebased onto `296a0d1a…`.
- On any unexpected failure: relink to `../service-a74b30b-hold-length` and stop.
- If C has not held a late song by 6:00 AM ET, say so in the hourly report; fcb will decide.

## Spark A combined switch: prepared, not applied (3:54 AM ET)

fcb approved preparing one switch for A: thuah + hold-and-continue + length fix + no-cut.

- `spark-a-combined.patch` (SHA-256 `55ed5ad2…`) on `3bdc1fc7…` gives tree `b3bc271dfc6e9d645f8fa4c59b758301af261a329677dbee94f6ef99bf5b86cb`. Phase code: C's two patched files, pin `8003871c…`.
- `auto-relaunch-held.patch` (SHA-256 `c67ad312…`): held late songs no longer block a relaunch, and their IDs are added to the holds file. 13 of 13 fake-phase cases pass.
- Tests on the combined tree: phase 10 of 10, focused 16 of 16, thuah 38 of 39, baseline 37 of 47. The 1 thuah and 10 baseline failures are the same, with the same error lines, on unpatched `3bdc1fc7…`.
- Independent review is running. Then fcb gets the hashes.
- Switch A only after C runs no-cut, holds a real late song on it and stages the next one.

## Spark A combined switch: independent review GO (4:10 AM ET)

GO on `spark-a-combined.patch` (`55ed5ad2…`) and `auto-relaunch-held.patch` (`c67ad312…`), no blockers.
The reviewer did not rerun the 47-test baseline; it read the author's logs.

At the switch:

1. Disarm the old watcher before anything else, and only then replace `auto-relaunch.sh`.
2. Check the rollback folder `service-a74b30b-thuah` (it matched `3bdc1fc7…` at 4:09 AM ET).
3. Arm the new watcher with pin `8003871c…` and tree `b3bc271d…`.

Rollback on A: link back to `../service-a74b30b-thuah` and restore both phase files (`gpu-split.mjs`
`27b757f9…`, `pilot.mjs` `c8791566…`), giving pin `da7bf139…`. After a STOP, launch by hand, because
`relaunch.sh` refuses. Keep the current `gpu-ready.py`.

## No-cut fix proven on Spark C (Dec 24, 6:46 AM ET)

- C p28 held 2de02: notes end at 91.166 s, audio ends at 90.831 s, 0.335 s late. The old code would have cut notes here (0.25 to 5 s range).
- The phase kept running and staged the next song, 3cd4d, at 6:46:11 AM ET.
- 2de02 left nothing in the spool. D's reader (`27f36152…`) ran cleanly on p28: 105 staged songs listed, 3cd4d included, 2de02 skipped.
- fcb's condition for Spark A is met. The old watcher is disarmed, `auto-relaunch-held.patch` is applied to `auto-relaunch.sh`, and A switches when p38 ends on a known failure.

## Combined code proven on Spark A (Dec 24, 7:28 AM ET)

- A p39 held 28d0c: ExpertPlus/flow notes end at 199.531 s, audio ends at 199.500 s, 0.031 s late.
- Only the strict limit catches this one. The old 0.25 s allowance would have accepted it with every note intact.
- The phase kept running and staged the next song, 35a63, at 7:28:39 AM ET.
- 28d0c left nothing in the spool. D's reader (`27f36152…`) ran cleanly on p39: 21 staged songs listed, 35a63 included, 28d0c skipped.

## Spark C combined switch: approved and armed (Dec 24, 7:41 AM ET)

- fcb and bb75 approved moving C to the tree A runs, `b3bc271d…`, pin `8003871c…`, at p28's natural end.
- Staged on C and verified: `service-a74b30b-thuah-nocut`. Rollback folder: `service-a74b30b-nocut` (`296a0d1a…`, verified).
- A one-time script on Pico switches C only if p28 ends on the "no eligible section anchor" failure. Any other ending stops it for the Lead.
- Rollback on C: link back to `../service-a74b30b-nocut` and start a new phase. The phase files are the same.

## Derrick restores the 0.25 s allowance (Dec 24, 10:12 AM ET, relayed by bb75)

Derrick: "Slight allowance is fine". A song ending up to 0.25 s past the audio is accepted with every note kept.
Anything later is held. Nothing is cut.

- `allow-quarter-second.patch` (SHA-256 `283d4b6e...`) on `b3bc271d...` gives tree `8fd1cef5cb5d4f71a75cb7a470508f64ceea926b41fde3ece513cf05438345ef`.
  It changes one limit and its comment in `chart-sanity.js`.
- Status: tests and independent review are running, then fcb. Not live.
- Held songs within 0.25 s: 28d0c (0.031 s), 7d84 (0.092 s) and aebd (0.231 s) on A; 2dd2a (0.015 s) on C.
- 2de02 is 0.335 s late, so it stays held.
- Re-queueing the four songs needs its own step: `next-suffix.py` only carries forward songs a phase never started.

## Auto-relaunch on Spark C (10:14 AM ET)

fcb approved extending the watcher to C. Script SHA-256 `6baa793efd73fbbe23f6fcac07aeba2f0a27141ebb45e47a5dd194eaeaed1274`.
16 of 16 simulated cases pass, 3 of them new. Armed on C p29.

## 0.25 s allowance: tests and independent review (10:27 AM ET)

- Independent review: GO on `allow-quarter-second.patch` (`283d4b6e…`), tree `8fd1cef5…`, no blockers.
- Lead's tests: phase 10 of 10, focused 16 of 16, 1.2.15 tests 38 of 39, baseline 37 of 47. The 11 failures match `b3bc271d…`, with the same error lines.
- Reviewer's pipeline runs with notes 0.01, 0.1 and 0.24 s late: all hashes valid, late note intact in all 19 outputs. Exception: a knee strike forced about 1 s before the end clears closing notes in the 9 knee variants. That edit does the same to on-time notes.
- A song exactly 0.25 s late can be held because of rounding (about 6% of random cases). Accepted as is; nothing is cut.
- Not checked: real songs, publishing, the deployed API, playing a late note in the game.
- Follow-up: check the late note in the variants in `hold-continue.offline.mjs`.
- Waiting for fcb's GO. Not live.

## 0.25 s allowance: fcb GO, Spark A armed (10:33 AM ET)

- fcb approved tree `8fd1cef5…`, pin `8003871c…`, one machine at a time at natural phase ends. `b3bc271d…` is kept for rollback.
- Staged and verified on A and C, not linked: `service-a74b30b-allow`.
- Spark A goes first: a one-time script switches it when p40 ends on a known failure.
- Spark C waits for proof: a real song 0.25 s late or less, staged on A with its late note intact, sent to fcb first.
- Re-queue of 28d0c, 7d84, aebd and 2dd2a: send fcb the method first, and only after the switch is verified on the machine that converts them.
- Rollback: link back to `../service-a74b30b-thuah-nocut`, new phase, stop and report.
- Watcher: the lane-route failure is now on the known list (exact message). 20 of 20 simulated cases pass. Script SHA-256 `84c43c34f06317e589ce69e62f8facc1708343d15fb5743ef728995b83a091a4`.

## Re-queue lists (fcb GO, Dec 24, about 1:00 PM ET)

Once each. A second hold or failure is permanent. Check for no output on A, C and D before launch. List every ID and its lateness in the report before launch.

- Spark A, in the phase after its allowance switch: 28d0c (0.031 s), 7d84 (0.092 s), aebd (0.231 s), c37c (0.156 s), and 4a624 (network failure).
- Spark C, in a phase after its own switch: 2dd2a (0.015 s), 3e591 (0.110 s), 2b4da (0.198 s), and 25561 (network failure).
- Also any other song held at 0.25 s late or less before that machine switches. Anything later stays held.
- `requeue.py` commit `7095855`, SHA-256 `4e9ab959f17bc6c684348997c73121bfd9a9b2f41bd6d44200bfc5e7c775dede`.

## Reviews and reports no longer go to fcb (Derrick, Dec 24, 3:25 PM ET, relayed by bb75)

- fcb is no longer part of AeroBeat work. Contact it only about DSH bugs or feature requests.
- Where a step needed fcb's review: use a fresh independent reviewer subagent, plus bb75's GO.
- Launch reports and hourly status go to bb75 only.
- Approvals fcb gave before this still stand with their terms: the allowance switch on A, the re-queue lists and `requeue.py`.
- Spark C's allowance switch still needs the proof from A. That proof now goes to a fresh reviewer and bb75.

Added to Spark C's re-queue list at 3:52 PM ET: 27b73 (0.194 s late, held in p33).

## Final re-queue approval (bb75, Dec 24, about 4:50 PM ET)

Each song once, on its own Spark. A second hold or failure is permanent. 2de02 stays held.

- A, in the phase after its 0.25 s switch: c37c, 28d0c, 7d84, aebd, 4a624.
- C, in a phase after its own switch: 3e591, 2b4da, 2dd2a, 25561, 27b73.
- C's switch still needs A's proof, a fresh reviewer and bb75's GO.

Added at about 4:55 PM ET (bb75): 16a0f (0.239 s), 24550 (0.175 s) and 1310f (0.089 s) join Spark C's re-queue.
Standing rule: any later song held only for ending 0.25 s late or less, before its Spark switches, is re-queued once on its own Spark. List every ID to bb75 before launch. A second hold is permanent.

## Spark A proof for the 0.25 s allowance (Dec 24, 6:54 PM ET), under independent review

All five re-queued songs staged in A p43 on tree `8fd1cef5…`. None was held or failed again.

| Song | Late by | Late items in base | Variants containing them |
|---|---|---|---|
| 28d0c | 30.6 ms | 1 | 18 of 18 |
| 7d84 | 92.4 ms | 2 | 18 of 18 |
| c37c | 156.2 ms | 1 | 18 of 18 |
| aebd | 230.8 ms | 1 (a long wall) | 9 of 18; missing from the 9 knee variants |
| 4a624 | not late (network retry) | 0 | - |

aebd's wall starts at about 195.7 s, inside a knee strike's window that ends at 195.8 s. The normal knee edit
removes a whole wall that overlaps its window, so this looks unrelated to lateness. The reviewer is checking that.
aebd does not literally meet the "present in all variants" test. bb75 must be told before deciding on Spark C.

## Independent review of the Spark A proof: GO for Spark C (7:10 PM ET)

- aebd's missing wall is the normal knee edit: with the audio 1 s longer, the same wall is removed from the same 9 variants. Read the test as "present unless a normal edit window removes it".
- All removals in all 72 variants of the four late songs are explained by normal edit windows.
- Condition met: shared packages on C match A (web-content `8dbabbf6…`, web-content-authoring `44193480…`, web-contracts `e14a36ed…`, web-hash `0827643a…`). These sit outside the service tree hash, so check them before any future switch.
- C's staged folder `service-a74b30b-allow` matches `8fd1cef5…`.
- Not covered: a real note that starts late (synthetic only), and in-game playback past the audio.
- Waiting for bb75's GO. C stays on `b3bc271d…` until then.

## bb75 GO for Spark C (Dec 24, about 7:12 PM ET)

- Armed at 7:15 PM ET: C switches to `service-a74b30b-allow` when p33 ends on a known song failure. p34 carries only that change. `service-a74b30b-thuah-nocut` is kept for rollback.
- The re-queue goes in the phase after p34, with every ID listed to bb75 first.
- aebd's 9 of 18 is accepted as the normal knee edit.
- Optional headset check filed as a Bead: aebd, Easy, Flow, knees off. It must be published first.

## Converter 1.2.16 on Spark A (armed 10:56 PM ET Dec 24)

- bb75 approved tree `f7c2dfcb9a764d913cc5100559fb351bca62e448f5148093807adc2bc89f9b22` (`service-a74b30b-cg6at`) for Spark A only, if tests and a fresh review were clean. Both were. C waits for A's first batch, a review and bb75's GO.
- It is the live `service-a74b30b-allow` plus the converter diff `0d595036…` (bsgen `6600af1..86b2c583`, `src` only). The tree first handed over (`b0434656…`) was built on an older base and would have undone the no-cut fix and the 0.25 s allowance, so it was not installed.
- Tests: hold and allowance suites 26/26; converter suites 92/93 (known preset 1.2.3 vs 1.2.4 mismatch, also on the live tree); older pipeline suite has the same 10 failures as the live tree.
- Known risk: songs of roughly 56–90 s may fail more often with "Lane rulebook cannot fit…". Synthetic 75 s songs: 4 of 6 failed, against 0 of 6 before. Count these in the first batch.
- Switch: `/tmp/auto-switch-cg6at.sh a p43 3561945` on Pico, at the end of p43. Rollback: link `service` back to `service-a74b30b-allow` (`8fd1cef5…`).
- Pico's DSH service ran out of memory at 10:36 PM ET, very likely from the reviewer's 14 parallel probes. Producers were unaffected; both watchers were re-armed. Reviewers must keep heavy probes off Pico.
- bb75's guard for 1.2.16 on A (11:01 PM ET): roll back to `service-a74b30b-allow` and send bb75 the song IDs if more than 3 songs of 60–120 s fail on "Lane rulebook cannot fit…", or if A relaunches more than twice in an hour. Under that, keep running and report the count.
- How it is enforced: check both counts at every A phase end before arming the next watcher. Once 3 such songs have failed, or A has relaunched twice within the hour, arm a rollback at the next phase end instead of a plain relaunch.
- 5824's 26-song rebake included five real songs of 59.6–90.1 s (560f, 356b, 1e4ea, 6100, 1a1b2); none failed. Send 5824 the switch time, verified pin and first-batch count of that error.
- Heavy probes never run on Pico; reviewers use a claimed Spark (bb75).

## Converter 1.2.17 on Spark A (armed 1:15 AM ET Dec 25)

- 1.2.16 was rolled back after two lane failures in 42 songs. 1.2.17 marks lane changes unavailable when candidates exist but no complete route fits (fewer than two turns accepted). Zero candidates still fails the song, because that can mean broken music analysis. bb75 approved both rules.
- Tree `ca662122be3f5347bb84c5ee36e43c3255714e443062dd0088a4aa1cca1cf6fd`, in `service-a74b30b-cg17` on A: the allow tree plus src diffs `0d595036…` and `32757498…` (branch `fix/cg6at-no-room-unavailable`, `275ff44`). An earlier build, `0d96232b…`, was never installed.
- Tests: hold and allowance 26/26; converter 93/94 (the known preset mismatch); older pipeline suite identical to the live tree. Fresh reviewer: GO.
- Switch: `/tmp/auto-switch-cg17.sh a p46 1975692` on Pico, at the end of p46. Rollback: `/tmp/auto-rollback-cg17.sh`, back to `service-a74b30b-allow`. Same guard as 1.2.16. C stays on 1.2.15.
- To count songs that lost lanes: unique `mapId`s in `lane-fallback` lines of `supervise.log` that also have a `staged` row. The line is written per selection, not per song. Songs that are genuinely too short log nothing.
- Follow-up for 5824: the message says "too short for lane changes" on longer songs too.

## Converter 1.2.17 on Spark C (conditional, 6:10 AM ET Dec 25)

- bb75: after A p48 ends, switch C to `ca662122…` at C's next phase end if p48 had 0 lane failures and at most 3% of its songs lost lanes. Same guard and rollback as A. Tell bb75 when done. If p48 misses either condition, C stays on 1.2.15 and bb75 decides.
- Lost lanes = unique `lane-fallback` songs that staged, divided by staged songs. Songs too short for lanes log nothing; count them separately from the records (`laneChangesAvailable: false`) and say so.
- The tree is on C as `service-a74b30b-cg17`, not linked. Scripts on Pico: `/tmp/auto-switch-cg17-c.sh c <phase> <pid>` and `/tmp/auto-rollback-cg17-c.sh c <phase> <pid>`. Not armed.
- If C p38 ends first, p39 runs on 1.2.15 with 1c2fd first, and the switch waits for a later phase end.

### Guard and Spark C plan, updated by bb75 (6:25 AM ET Dec 25)

- 1.2.17 rollback guard: section-anchor endings no longer count. It triggers only on lane failures, or on more than 3 other relaunches in an hour. The lane threshold is kept at more than 3 songs of 60–120 s, but every lane failure is reported to bb75 at once.
- C: p39 runs 1c2fd's retry on 1.2.15 first. Switch C at the end of p39 if A then has about 100 staged songs on 1.2.17 with 0 lane failures and at most 3% losing lanes. Count was 66 staged after p48.
- The rollback armed on A p49 was replaced with the plain watcher.
- bb75 confirmed at 6:30 AM ET: more than 3 lane failures on 60–120 s songs, or more than 3 relaunches in an hour not counting section-anchor endings. Report each lane failure as it happens.
