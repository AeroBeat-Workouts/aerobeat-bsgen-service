# Quest playtest regressions — December 11, 23:30 ET

## December 17 — Backend2, 7:10 PM ET — 4t2d9 #1596 Clarity correction

Use the reviewed 242c9 Boxing 360 file **adf07282**, not 31f80072 from the initial staging list. The staging helper selected the original folder. With bb75 clearance, added only the corrected file under `staging/backend2/2026-12-17/converted/42ec87bdb1a1418acd6d2a962833ae7852257b803532d02faded3dc8705f7710/adf0728235aedb93727b8e0dd5efc84ccbbd9ac49b172a87872e284fdec678f4.json.gz`. Server checksum and 362,965 bytes matched. No pointer or Live change. At release preparation require this digest for that key; do not replay the original list. Tracker row `4t2d9-clarity`.

For we2 #29, installed 1.2.5 has no stance actions and matches the reported Mixed 180° and Boxing 210° at 43.6s. Private 1.2.8 Mixed has four actions and 300°; corrected Boxing has seven and 270°. Both start right-front at 43.008s. C19 received the comparison. Activation still held.

## December 17 — Backend2, 1:23 PM ET — zgv8s #1532, storage filled

37 filled, zero missing from private staging. This covers 244 scheduled songs, not playback. No active references changed. Keep activation on hold until the Coordinator confirms compatible 0.1.12 Live headset playback and separately approves the switch.

Spark C CPU prepared seven changed selections each for 34 songs and nine each for three legacy songs. The legacy songs (567, 238a, 66e6) used hash-matched audio and retained the original lead time. All 271 additional objects passed server checksum and size checks (100,234,069 bytes). Rechecked 37 takedowns and 40 catalog identities. Evidence: /tmp/zgv8s-fill-V04vQlve. Independent storage QA cc994257-ca02-44d9-94cc-84d175c0fca7 verified running then collected: GO for private staging only. All 271 receipts matched local files. All 265 selections were knees-off 1.2.8. The reviewer checked 1,340 difficulty package identities and legacy audio timing. No actionable mismatch. No independent remote permissions or gameplay verdict. Tracker session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb row zgv8s-fill, nonvisual.

## December 17 — Backend2, 12:21 PM ET — zgv8s #1532

Derrick via bb75: “Remaining holiday songs, yeah.” Fill the 37 remaining songs on Spark C CPU only for 30–60 minutes. Share the existing 16 GiB claim and yield to 813. No GPU, bsgen, activation or replacement of originals. Verify eligible files in private staging and report exceptions. Input preparation worker d9c1a9fb-8a32-4253-bdf2-9108108ceabd verified running. Live compatibility and separate approval still gate activation.

## December 17 — Backend2, 11:22 AM ET — staged, not active

**zgv8s #1532 / d9kbq #1606 / 4t2d9 #1596 / azxvz #1533.** All 19 holiday songs went first. In total 207 of 244 scheduled songs had matching retained files. No original files, active pointers, IDs, calendar entries or scores were changed. The six exclusions stayed out. No generation ran.

**Next:** Backend2 waits for the Coordinator to confirm a compatible 0.1.12 Live and authorize activation. Before any switch recheck dates, health, source identities, exclusions and takedowns. Do not run the earlier release helper. Storage is not playback or publication approval.

- Starting from checkpoint `03b7271`, created only new objects under `staging/backend2/2026-12-17/` in the chart bucket. The 209 holiday files include 19 analyzed ZIPs, 19 bases and 171 knees-off selections. The other 188 songs each added seven changed or missing selections, including Dec 2 `8553` and Dec 13 `7a64` recovered from separate rehearsals.
- Installed storage checks: 1,525 unique objects, 557,131,006 bytes. All lengths and SHA-256 checks matched. Independent reviewer `edadf7cc` recomputed hashes and checked all four receipt batches in `/tmp/ab-stage-Mr8Z8gB0/`. The two one-song helpers are disposable; no new production tooling needed. API a58980da configuration and all five health responses were identical before and after (200/200/200/expected 403/200). Dec 2–17 only, no future date exposed.
- Dec 17–Jan 31: 163/184 songs staged (1,217 files). Dec 2–16: 44/60 (308 files). Of 37 unchanged songs, 34 have 18 older 1.2.5 selections but no matching retained upgrade found. Dec 5 `567`, `238a` and Dec 6 `66e6` have only unanalyzed bases. These are not passes for updated charts. The 21 current/future gaps fall on Dec 21, 23–25, 27, 29, 31 and Jan 1, 9. See `rest.json` minus `8553` and `7a64`.
- Live 0.1.2 assembly `7846600` lacks selected-v1 and stance handling. Reviewer `3ffd0916` checked candidate 0.1.12 `6a896a5` locally: selected-v1 except baseline Flow/off/knees-off; 40/40 bindings passed across eight annotated `74ec` bundles, with 27 stance and 140 turn cues in the timeline. No installed gameplay, V5 or full Live dependency verification.
- Tracker `session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb`: `dec17-staged-files`, `dec17-daily-visibility` installed, nonvisual; `live-regeneration` remains pending. The earlier daily limit does not apply to staging.

## December 17 — Backend2, 11:04 AM ET

The 10:12 AM ET decision relayed by bb75 supersedes the earlier daily cap. Stage eligible holiday and Daily chart files only through January 31. No activation before compatible Live confirmation. Keep original files, scores, calendar, identifiers and all six exclusions intact. No catalog changes, generation or worker runs.

Installed API a58980da returned December 17 as today. Strong reads verified 61 calendar owners and 244 ordered provider/map identities against the prior schedule. Public archive included exactly the 16 dates through today, including the original December 4 alternate ID. All 45 later dates were absent. Health passed. QA child 3ffd0916-05b0-43cb-a842-fe1ee78868e6 verified running to check selected chart and stance handling against the pinned 0.1.12 release and Live.

Next: reconcile retained packets with current source identities. Start with the 19 holiday songs (209 files), then eligible daily replacements. Use only new, unreferenced storage objects, verify checksums and health, and log gaps. No activation script or catalog writes. Storage proof is not installed gameplay.

## December 17 — Backend2, 10:13 AM ET

**zgv8s / d9kbq / 4t2d9 / azxvz:** Coordinator relayed Derrick’s 10:03 AM ET request for all eligible charts through January, replacing the daily cap. Before publishing, verify Live calendar mapping and compatibility, health before and after, and retain the originals, IDs, scores and six exclusions. The last retained API selects today’s calendar key and filters the archive by date. It trusts the calendar entry; actual Live mapping remains unchecked.

Release 467 identified Live 0.1.2. Verified assembly 78466004 release fingerprint: client 37891297 and authoring d500752 (tree 96e40881f2cc6a2996104d59671f84761a191d9b). The pinned source predates the musical annotation contract added by 528a492. No selected-v1 or stance reader was found in these three source trees. The retained 74ec and 49f2 selections contain 27 and 17 stance events. The offline a937b99 check used a newer reader; it is not Live evidence. This is a compatibility gap, not proof that ordinary playback fails. Asked the Coordinator about a compatible release or storage-only staging. No cloud changes.

## December 15 — Backend2, 11:40 AM ET

- **maot4 — Spark B restored.** Coordinator confirmed Derrick’s 11:25 AM ET reboot exception and gave the B-back handoff. The exception covered only the four usual pre-bake workers. Verified the new 8 GiB CPU-only claim, Tailscale host, both `cc3052d` hashes, empty queue and catch-up-only entry. No persistent pre-bake service was installed. Used the installed `start-worker.sh` launcher for variants-1 through variants-4. After SSH disconnected, PIDs 81804/81806/81808/81810 were sleeping with nice 15, cores 0–7 and 12–19, GPU hidden and shutdown disabled. No job submitted. Public worker and watchdog inactive; neither restarted. No producer, athlete or 1214 changes. Reported to Coordinator. Recovery exception spent; do not repeat.
- Holiday and daily publication still await 467’s compatible Live confirmation.

## December 15 — Backend2, 10:26 AM ET

- **zgv8s / d9kbq — waiting for 467 to confirm compatible Live.** No live chart reads or writes. First batch: 19 holiday songs (190 new keys), then 35 pointer swaps for 49f2, 4980, 23598, 90c3 and 860. Keep originals, playlist IDs and scores. No sixth song within the 40-pointer daily cap.
- Offline rehearsal of `/tmp/silver-R04r/dec15_release.py` used cached files and intercepted all AWS commands. All 24 simulated transactions matched expected rows, including reuse only after byte comparison. Ten negative cases stopped before catalog writes: missing confirmation, first or second takedown check, changed catalog, and mismatched bytes for both transaction types. This does not prove AWS acceptance or playback. After confirmation, check real preconditions and read back one song at a time; stop on mismatch.

## December 15 — Backend2, 9:51 AM ET

- **zgv8s**: the actual source delivery routine recovered all 190 holiday manifests from the 19 analyzed archives offline. Each reached provider verification with the original archive digest and matching audio entry and SHA. Stopped before the provider call; no timestamps added. This checks the fallback inputs, not live source availability. Await compatible Live confirmation from 467 before publishing or checking live delivery.
- **dkhh6** closed after independent review, pushed `faafedf`. Do not rerun.

## December 15 — Backend2, 9:38 AM ET

- **dkhh6 — one run finished. Do not repeat.** Isolated Spark B CPU job used installed `pinnedCatalog` and 1.2.5 writer against the exact stored `32B4B` base. Normal idle checks and both ID spellings’ takedown checks passed. All 18 local results retained the original spelling. Nine knees-off variants passed 45 package checks. Nine knees-on V5 outputs remain unpublished.
- One transaction checked the base and inserted nine previously absent keys. Strong readback matched all nine and the unchanged base. All 3,067,600 bytes matched storage; one existing identical object reused, eight added. No pointer replacements, worker changes or retry. Evidence `/tmp/silver-R04r/dkhh6/{before.json,transaction.json,live.json,readback/}`. Independent readback QA `9a59c899-a671-4b1c-ac6b-8c640cb9e598` verified running then passed: unchanged original, nine exact conditional inserts, 45 tagged packages, no V5 insert. No actionable defect. Future OFF-only batches can omit held selections. No gameplay claim.

## December 15 — Backend2, 9:29 AM ET

- **dkhh6 installed, not yet exercised.** At 9:23 AM ET on Spark B installed `pinned-catalog.mjs` then `variants.mjs` from `cc3052d`. Parent digest matched before replacement, both installed hashes matched Git, mode 0600, Node 22 syntax checks passed. No worker control. The four pre-bake processes predate installation. At 9:33 AM ET the Coordinator confirmed one isolated CPU job on B for `32b4b` only. Use installed `cc3052d` adapter and normal `9101214` writer (1.2.5), gates and conditional publication retaining old versions. Stop on failure and report without retry. No worker restarts.
- **xuupc is separate.** PID 3224051 ran the public worker, not pre-bake. Its log confirms idle shutdown Dec 14 at 6:48:44 PM ET after 24 hours. The transient unit is gone and no timer restarts it. Reported to Coordinator. Leave it alone.
- **zgv8s / d9kbq**: offline batch check passed 190 new rows and 209 files (60,686,568 bytes), plus 35 replacements for the first five songs (12,799,628 bytes). QA `0c98e5db-456a-47b8-b3cb-bcfc71887e72` finished: 171/171 lookups under the deployed 1.2.3 identity with simulated source verification; zero under the newer review identity. Do not deploy the review converter. Check genuine source association or raw recovery before claiming delivery. No live chart operations.

## December 15 — Backend2, 9:16 AM ET

- **dkhh6 approved.** Derrick’s decision relayed by the Coordinator supersedes the hold below for this fix alone. Install just the two writer adapter modules from `cc3052d` on Spark B. At 9:15 AM ET PID 3224051 was already absent; the installed `aerobeat-prebake/variants.mjs` matched the parent exactly. Do not start or restart the worker. Coordinate with 4a82; after natural pickup process only `32b4b` and verify the original spelling and package. Other maot4 holds remain.
- **zgv8s approved for compatible Live.** Before Dec 21, conditionally insert the 19 holiday songs with new identities. Keep originals, playlist IDs and scores. Offline lookup QA `0c98e5db-456a-47b8-b3cb-bcfc71887e72` verified running against the candidates and service lookup.
- **d9kbq / azxvz**: on 467 confirmation of compatible Live, start nearest dates first. Verify each song, condition each replacement on the old pointer, retain old files and report daily. Maximum 40 pointer swaps per day. Six exclusions and knees-on hold unchanged. Backend2 session `session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb` tracks `holiday-off` and `live-regeneration`. Record installed results here and in Beads.

## December 15 — Backend2, 5:11 AM ET

- **dkhh6 — source only, not deployed.** Coordinator approved branch `review/dkhh6-base-spelling`. Catch-up rejected a song solely because its ID used capital letters. The writer now compares IDs without regard to case at lookup and requires the exact original spelling on output. If deployment is approved, package `ops/spark-prebake/pinned-catalog.mjs` alongside `variants.mjs`. No change to the running producer or worker. Keep `32B4B` held pending Derrick’s decision; no retry, live access or installation.
- Node 22.22.3: syntax check and 28/28 Spark pre-bake and selected lane tests passed. The real stored writer with in-memory stores and an unrelated cached fixture (`49f2` with synthetic `49F2` metadata) preserved the spelling, parent key and digest and checked takedowns twice. Wrong key, wrong digest and corrupt bytes failed before writes. Independent QA `9d0ef079-e052-41f7-a18e-a0a953994297` (verified running, then complete) traced the callers and writer and passed all three focused tests. No actionable finding. This does not prove recovery of the held song.

## December 15 — Backend2, 5:02 AM ET

- **dkhh6 — cause confirmed, song still held.** The ordinary 4:38 AM ET refresh captured `32B4B`. Its chart key `1b9c493ddcf34f05975b0d4fd05aba36a5590abc2a262bfac9ad5a5cf760f39d` and package digest `0257ce233f1750b09374c35a922d5185ee836711a84510e20838c170d6ab5f6a` match the normalized `32b4b` entry and Spark C assignment. Earlier records lacked the original spelling. 4a82 can remove the temporary diagnostic.
- `ledger.mjs` lowercases IDs. `split-catchup.mjs` passes the lowercase key, while `bake-stored-variant.js` copies the original ID. Catch-up supplies no expected output key. At `67126e2` the isolated `variants.mjs` guard reproduced `Unexpected output key` with the lowercase pin, accepted the original spelling and rejected a wrong expected key. This was not a worker run.
- **Next:** seek clearance for a source-only repair. Compare the pinned base ID to the normalized lookup ID and require output to retain the exact base spelling. Keep digest, chart key and takedown checks intact. Test both spellings and reject unrelated IDs or keys. No catalog change, fetch, retry or worker restart. Compatible Live and release clearance are still required.

## December 15 — Backend2, 2:40 AM ET

- **Offline QA complete (azxvz / d9kbq / 4t2d9).** 4a82’s clean a937b99 consumer passed the final 1,011 replacements on 194 songs. Including the pilot, all 1,114 replacements matched the previous knees-off selections except intentionally skipped Flow Off and Flow 90. Base hashes and audio manifests matched. Across the 400 songs below, all 2,800 selections and 14,000 difficulty packages passed offline. This does not verify gameplay or authorize publication.
- **Next:** wait for compatible Live and Coordinator clearance. Keep serving old versions. After clearance, start with the nearest Daily, check each song and conditionally swap at most 40 pointers per day. The 19 holiday candidates remain separate. Another 21 songs on those held dates lack matching base bytes in the checked caches; do not fetch them under the current hold.

## December 15 — Backend2, 2:15 AM ET

- **azxvz / d9kbq / 4t2d9:** Spark CPU prepared 1,114 replacements from the same 214 cached bases. All changed bytes while preserving the old keys and profiles. All 5,570 difficulty packages passed producer checks. The 686 turning routes returned home. Of 428 full-circle routes, 417 split evenly and 11 differed by one, with no run above three. The replacements include 1,325 alternating stance cues.
- Fresh QA child `824aeb66-fa0b-4fba-9150-dddce223f02f` (verified running, then complete) inspected the first 70 songs. All 462 cues stayed within Boxing without overlap against 564 turns or 189 Mixed switches. All 70 Boxing Off plans kept constant Boxing. No change requested. 4a82 accepted the first 103 replacements offline. Next: collect the remaining 1,011 consumer checks.
- Combined with the gaps and Daily set, 400 distinct songs have all seven targeted knees-off selections: 2,416 replacements and 384 missing selections. Verified 2,800 unique keys, 897,009,444 compressed bytes, using only the corrected 242c9 set. Separate holiday and V5 holds unchanged. No live access. Backend2 `session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb` rows `daily-jan-off`, `daily-replay-off`, `missing-off-remaining`, `backlog-replacements`, `live-regeneration`.

## December 15 — Backend2, 1:55 AM ET

- **d9kbq / 4t2d9:** 4a82’s clean a937b99 consumer passed the last 60 January songs including corrected 242c9 and 34 previous Daily replay songs (Dec 6–14, excluding legacy 66e6 and separate 7a64). The replay batch added 238 changed selections, 720 cues and 170 routes home. All 186 songs now pass offline: 1,302 selections, 6,510 difficulty packages, matching base hashes and audio manifests. No installed claim. Wait for compatible Live and clearance.
- **azxvz:** 4a82 passed all 384 missing Mixed selections on 214 cached bases, 1,920 packages. All 214 full-circle routes split evenly, max run three. All routes home; 66 alternating cues within Boxing. Coordinator clarified: offline preparation on cached bases only. No live reads, fetches, writes, workers or conversions. Exclude 21/503/124/725/480/474. Next: prepare the separate existing selections on those cached bases.

## December 15 — Backend2, 1:30 AM ET

- **4t2d9:** Fresh reviewer 21fbf52e passed the actual d2eff20 correction. All 20 cuts, their source IDs and cue times, and seven stance actions matched the original. Across 15 charts only the first turn gesture changed hands. Six sibling packets were byte-identical. No actionable findings. Await 4a82’s final January and corrected consumer checks. No Live writes.
- **azxvz:** Another 30 Mixed pairs passed on the corrected Spark producer. Cumulative 170 missing selections (63 Mixed 90 and 107 Mixed 360), 850 difficulty checks. Verified every compressed hash and home finish. All 107 full-circle routes split evenly. First 70 selections consumer-confirmed; 100 sent for independent checks. Next: 107 remaining paired gaps in the pinned inventory, excluding held identities and previously prepared files.

## December 15 — Backend2, 1:27 AM ET

- **4t2d9:** The 21-cut regression failed before the correction. All 28 lane and baker tests passed afterward. Only when all six regular sweeps miss the target, the producer tries reversing one outward turn and recalculates the return. The unreleased 1.2.8 candidate for 242c9 now turns 10 times each way on the same 20 musical cuts. The first turn changed from +30° to −30° and the last from +30° to +90°. The audio manifest and stance cues are identical. All six other compressed selections match byte for byte.
- Use `/tmp/silver-R04r/correction/daily128/242c9` instead of the first 242c9 folder. Boxing 360 SHA-256 `adf0728235aedb93727b8e0dd5efc84ccbbd9ac49b172a87872e284fdec678f4`. Fresh QA `21fbf52e-22fe-4402-af07-3d8f1a1f61cc` verified running to compare both local artifacts. Await independent consumer and QA results. All Live holds unchanged.
- Producer total: 152 ordinary Daily songs, 1,064 selections, 5,320 difficulty checks. All 760 turning routes end at home. Of 456 full-circle routes, 374 split evenly and 82 differ by one. Longest run: three. All 3,240 stance cues alternate within Boxing.

## December 15 — Backend2, 1:24 AM ET

- January 17–31: 60 songs, 420 changed selections, 2,100 producer package checks, 1,259 Boxing cues and 300 routes home. 150 full-circle routes split evenly, 29 differed by one. Hold 242c9 for the exception below. 4a82 confirmed both earlier January batches (392 selections, 1,960 packages). Sent final batch for independent package checks.
- **4t2d9 diagnosis:** `REVIEW 242c9` Boxing 360 has 11 right and nine left, despite equal travel (540° each way), no run over three and a home finish. It misses the focused test’s within-one target. The stored headings reproduce this before rendering, ruling out a consumer sign error. Replaying 21 opportunities with the observed first 19 jump sizes in `balancedTurns` reproduced all 20 headings. All six fixed sweeps differ by two after the geometric return. Reversing one early direction can yield 10:10 without moving a cut. Verify against the real base, since headings alone cannot prove the omitted last opportunity. Try a single-direction correction only if all ordinary sweeps miss the target. Retest the lane and baker suites and compare the seven packages against the initial candidate. No live change.
- **azxvz:** 20 further missing Mixed pairs baked offline. All 40 selections and 200 package checks passed. All 20 full-circle routes split evenly. Sent to 4a82. Remaining paired maps in the snapshot: 137.

## December 15 — Backend2, 1:13 AM ET

- **Keep serving old charts.** Live clearance is still required. The 40/day cap applies only to live pointer swaps. No release, playback or installed claim. The holiday identities and knees-on remain held separately.
- **d9kbq / 4t2d9:** 4a82 independently accepted all 252 December selections and 1,260 difficulty packages on a937b99. Reviewer 7f9f3edb checked 786 alternating one-second cues against 2,252 turn and 570 Mixed switch windows. No overlaps. All 36 Boxing Off selections carried constant Boxing with no heading plan.
- January 2–8 and 10–16: 56 songs, 392 changed selections at existing keys and 1,960 producer difficulty checks passed. All 280 turning routes ended at home. Of 168 full-circle routes, 137 split evenly and 31 differed by one, with no run over three. All 1,195 cues alternated within Boxing. Sent both batches to 4a82. Next: finish January 17–31 offline on Spark B CPU.
- Backend2 session `session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb` tracks `daily-dec-off`, `daily-jan-off`, `holiday-off`, `missing-off-70` and `live-regeneration`. Nonvisual chart and catalog checks; screenshots do not establish package validity.

## December 15 — Backend2, 12:58 AM ET

- **d9kbq / 4t2d9: hold all publication.** C19 and 467 confirmed the compatible consumer on Latest (5a9001ad, SDK 4489ba28), not Live. Both lanes use the same catalog keys. At 12:42 AM ET the Coordinator confirmed that only live pointer swaps count toward the 40/day cap. Keep serving the existing files until Live clearance. Holiday identities and knees-on remain separate holds.
- December 15–20: Spark B CPU prepared seven changed knees-off selections per song across 24 songs. All 168 kept their keys and changed their hashes. All 840 difficulty checks passed producer-side. All 120 turning routes ended at home. Of 72 full-circle routes, 56 split evenly and 16 differed by one, with no run over three. All 537 stance cues alternated within Boxing. Await 4a82’s independent consumer check. This is not gameplay evidence.
- December 26, 28 and 30: 12 more songs, 84 changed selections and 420 producer difficulty checks passed. All 60 turning routes ended at home. Of 36 full-circle routes, 30 split evenly and six differed by one, with no run over three. All 249 cues alternated within Boxing. Sent to 4a82. Next ordinary dates: January 2 onward, skipping holiday dates and dates with held identities. Pico scratch: `/tmp/silver-R04r/daily128`. Do not replay completed bakes.

## December 15 — Backend2, 12:02 AM ET

- **azxvz:** Spark B CPU baked the 39 missing knees-off selectors listed below from 26 verified bases. Producer checks passed for 195 difficulties. All 13 Mixed 90 and 26 Mixed 360 routes returned home. Every 360 route balanced left and right with no run over three. All 16 stance cues stayed within Boxing. At 12:07 AM ET, 4a82 confirmed all 39 selections and 195 difficulties passed clean a937b99 checks for base hashes, selection bindings and audio identities. This includes local validation only for 4a166, without retrying DNS. Cumulative 70 missing selections and 350 difficulties passed offline. No gameplay, publication or replacement. Next cohort: 157 remaining paired gaps in the snapshot.

## December 14 — Backend2, 11:37 PM ET

- **azxvz:** Independent reviewer 48ae566b checked the 31 local files against their bases. All 330 difficulty-turn windows were free of ordinary hit or hold conflicts. The charts retained 2,150 of 2,166 warning events before gesture clearance. Rechecked the 16 omitted 25bad punches using the service timing function: all overlapped Mixed switch protection. Counts include parallel tracks, not athlete playback. Use 24ed0 and 25bad for dense-switch playback when available.
- Next offline batch: 13 singles below plus 13 pairs (484d, 4421, 41a8, 6100, 1fef1, 11ec7, 1a459, 16235, 744f, b784, 32b18, e770, 7707). Verified 26 exact base hashes and 39 missing knees-off selections against targeted catalog reads. Inputs only. No existing selector swaps or live writes.

## December 14 — Backend2, 11:27 PM ET

- **azxvz:** Spark B CPU prepared another 20 missing Mixed 360 knees-off charts, from 2a59 through 25bad in creation order. All 100 difficulties passed producer checks. Across the 31 prepared charts, 29 have two turns and two have four. Every route balances left and right and ends at home. All 12 stance cues start and finish within Boxing. At 11:41 PM ET, 4a82 confirmed the additional 20 selectors and 100 packages passed a937b99, including base digests, bindings and audio manifests. Total 31/31 selectors and 155/155 packages offline. No audio decode, gameplay or publication.
- Targeted catalog reads matched the December 14 morning inventory for all 44 single-gap bases, including 8553. Twenty-six had an additional record outside the pinned base and its selections. Use exact keys and hashes, not the first record. Thirteen inputs verified but not baked: 1475, 32836, 888d, 2124e, 1a9eb, 36b71, 4a166, 24b52, 6297, b669, 260e5, 6475, 36bb8. Resume at 1475. Then 170 maps need both Mixed 90 and 360 knees off. These are snapshot counts, not a live rescan.

## December 14 — Backend2, 10:55 PM ET

- **efh.5 / d9kbq:** Authoring a937b99 is the validator-only change on 54e0e17 with a focused test. Five suites passed. All 40 annotated knees-off difficulty bindings passed. All nine V5 packets remain rejected. C19 exercised that exact pin offline with the game patch: 35 packages, 400 stance samples and 150 turns passed. 467 has the pin. No live clearance yet.
- **zgv8s / azxvz:** Coordinator approved isolated CPU analysis for these 19 only at 10:40 PM ET. Verified every published archive, original audio and legacy package digest. Spark B ran the pure analyzer with the recorded lead applied once. Temporary source media removed. No generator, worker or live catalog changes.
- All 19 analyzed bases retain the exact five chart packages but get new identities. Spark B validated 171 knees-off variants (855 difficulties). All 57 full-circle routes end at home: 45 split evenly and 12 differ by one, with no run above three. Counted 427 alternating stance actions and none in Flow. Sent chart-only packets to 4a82 for the separate offline gate. No overlap with the six exclusions.
- **11:00 PM ET:** 4a82 passed all 19 bases, 171 selectors and 855 packages offline with a937b99. Report SHA256 d08bfdd7abde301e3985d663c945d7b898d1377cf3e64f2fed0e5305f7b7db51. Reported 60,686,568 bytes and estimated writes and monthly storage each under $0.01 excluding traffic. The Coordinator is holding publication for Derrick’s morning decision, separately from game compatibility. Keep prior records. Playlist and activity references use song or playlist IDs; ghosts require compatible chart identities. No live visibility or client migration claim.
- **11:06 PM ET:** Next existing gap before new conversions: December 2 map 8553 lacks Mixed 360 knees off. Spark CPU verified the pinned analyzed base and baked five valid difficulties offline with four mode changes and two balanced turns. No free Boxing phrase boundary remained: the only interior section at 186.7 seconds is the return turn. No stance invented.
- **11:11 PM ET — azxvz:** 4a82 independently passed 8553 and the ten oldest remaining single Mixed 360 knees-off gaps (4adb, 2885, 7303, 1e7, 5395, 40bde, 3c99, 72fd, 8eec, 9004). All 11 selectors and 55 difficulties passed with a937b99, including base lineage, unchanged manifests, package hashes, both mode charts and annotation bindings. Offline only. Continue oldest missing variants without replacing existing records.

## December 14 — Backend2, 10:24 PM ET

- **4t2d9 / d9kbq:** Spark B CPU offline 7a64, service ea22bd1 and authoring 23ec274c. All 18 packets and 90 difficulty packages validated. Independent review of the nine knees-off packets confirmed Flow, Boxing and Mixed 360 now turn right/left 6/6, 5/5 and 4/4. Longest run three. All finish facing forward. Retained cuts keep their timing. Boxing reaches home at beat 255, so the redundant turn at 275.5 drops out and the final stance moves from 295 to 275.5.
- All 16 knees-off stance cues alternate at one second each, only in Boxing. Boxing Off has six with no lane plan. C19 has the new packets for game checks. No live clearance or replacements yet. Knees on remains held.
- **azxvz:** All 19 holiday raw generation manifests match the stored map and archive digest. None contains analysis. Next verify original BeatSaver archive and audio bytes before offline analysis. Apply the recorded lead once.

## December 14 — Backend2, 10:17 PM ET

- **d9kbq / 4t2d9:** Derrick added Boxing Off. Version 1.2.8 emits a constant Boxing timeline with phrase cues and no heading plan for that knees-off selector. Adds 9,395 existing selectors by the morning ledger plus known releases: 9,396 present less three in held maps plus 7a64 and c2ef. No fresh scan. C19 owns native stream selection. No publication until compatible game confirmation.
- 360 now selects short sweeps using the signed count including home return, without moving musical cuts or changing energy rules. The old lane-off test expected no Boxing timeline. Three transport failures came from resolving main content instead of paired e4f42d7 after shared dependency changes. Isolated paired resolution and updated regression expectations passed 28/28. Next: verify offline Spark packets with C19, not installed proof.

## December 14 — Backend2, 9:56 PM ET

- **azxvz:** Dec 17–18 live, knees off only. 4a82 passed all nine candidates (45 difficulties) with Latest 4c9637b6 validator 54e0e17. Nine conditional uploads matched all 3,531,535 bytes. Atomic insert and strong readback confirmed nine new records and both bases unchanged. Ten knees-on candidates remain held under 53l, not failures. This hold also applies to all upcoming work. Earlier 92,976 estimate includes held selections.
- Holiday QA child 1105c2b4-ec2c-43c9-9d77-52c4bb0999da (verified running, then finished) classified 14 Dec 21–25 and five later unresolved bases from the calendar export. All lack analyzed recipes and direct audio references. Verify exact archive recovery starting with 74ec, 7886 and 74e4. Do not relabel legacy bases. See zgv8s.
- **4t2d9 / #9:** Fix direction before d9kbq regeneration. Source and offline checks only; document and hand off to C19. Goal cap: Maximum safe integer.

### Direction diagnosis

Problem: 360 should turn both ways without long runs. Observed symptom: eight Dec 13–14 stored Mixed360 packets had 74 right and six left turns, including d652 with 23 right. Root cause: selected-rulebook-lanes.js assigns every non-return step +1, reversing only for the 90 boundary. The final two opportunities alone steer home. Evidence: C19 matched all 80 signed packet deltas to SDK output, including ten wraps. A renderer sign error is therefore unlikely. Failed approaches: none; the stance change never altered direction. Reproduce with repeated strong section cuts in Flow360 and count signed deltas, not absolute jumps. Verification test: vary energy and length; require both signs, short runs, home return and unchanged timing and gestures. Corrective action: choose short runs on existing musical cuts accounting for the return. Remaining uncertainty: real packet balance after rebaking and installed playback.

## December 14 — Backend2, 9:26 PM ET

- **7a64 published:** Derrick approved via Coordinator. Spark B prepared 19 objects (6,199,568 bytes); all 19 read back byte-identical. One transaction required the existing c323d91d… base and 18 absent keys. All 19 strong reads matched. Root467 notified; headset playback separate.
- **azxvz / m9mw3:** Spark A received the 244-song export. For Dec 17–18, keep the songs. Where the original route cannot complete, use measured energy peaks with the same safety checks (bf79900, heuristic 1.2.6). Verified all 19 missing selections and 95 difficulty packages on Spark B. Sent 4a82 the signed-off inputs for prepublication testing on Spark A, `/tmp/m9mw3-8qHaul8Q/v126`. Wait for a passing gate before conditional publication and readback under $0.01. Leave both bases untouched.
- **th4zx:** cdbb47d preserves existing and absent notes for a theme-only PUT. 28 local tests passed. No curator CLI found. Hold deployment.
- **d9kbq:** Authoring 23ec274 supports constant Boxing without fake cuts. Heuristic 1.2.7 uses real sections, not renderer timing. Local checks 64/64; cached 7a64 produced stance cues in all ten intended selectors and none in Flow or Boxing Off. Sent C19 samples. No regeneration before C19/467 confirm compatible live build. Then Spark CPU only, nearest Daily dates first (up to 40 selectors/day), per-song gate, conditional swap, retain old bytes. Remaining existing backlog before new conversions. Report daily. 92,976 affected selectors from the December 14 morning inventory. No bsgen, GPU, worker changes or cache bust.

### Diagnosis and starting scope

- **azxvz / 7a64:** The audio trim removed seven obstacles but left stale trace events and hashes. Reconstructed the seven from the trace and matched every original package hash. Reapplied the trim with synchronized trace drops. All playable beats unchanged. Spark B CPU validated all 18 missing selections (90 packages) with the pre-stance writer. Reported 19 digest uploads and conditional catalog writes; no publication or live changes. Preserve the six unrelated holds below.
- **d9kbq / #6:** Coordinator approved source changes in both producers plus constant Boxing validation. Alternate stance on eligible musical boundaries in Boxing only. C19 consumes the existing one-second action as the cue. Test both producers and one cached song offline. Report count and regeneration cost before any rollout. No regeneration of existing stored selections.

## December 13 — handoff and remaining checks

- **w4hsi:** Lane-only repair against dc0ef66 passed 44 focused checks and matched the reviewed native JSON for 80 packages. Root467 run 1797182370547 matched all four live metadata hashes. With corrected local packages and real audio, IWER Easy advanced 63ea → a83b → b7aa through 36.693 seconds of b7aa (475 frames). The owned actor was removed. This is partial local playback, not proof of the full playlist or live packages. No deployment.
- **azxvz:** Coordinator accepted diagnostics bfc71ca. 4a82 owns pickup at the next natural restart. The retained Spark B/C files did not include exact bases for 21/503/124 or 725/480/474. Keep the old variants serving; do not fetch, retry or bypass validation. Exact-base checks remain outstanding. Track 32b4b separately as dkhh6.
- **64mqi:** Vendor AWS plan `2026-12-13-spark-first-overflow.md` owns opt-in public overflow. No change to this service’s queue interface. Activation requires Derrick’s approval.

## December 12 — repair evidence

Coordinator bb753827 resumed the repair. Backend2 session e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb owns acceptance row lane-ordinary-continuity-regression. The repair limits ordinary hit/hold removal to the gesture rest through pivot + 1 s, without changing scheduling, Mixed, knee or body protection. On b7aa the first three turns now retain 16/24/34/36/36 ordinary notes instead of zero. Independent reviews 89c2f26a and 3511d64e found no conflicts: 16 genuine packets, 80 bound packages, 320 charts, 124 turns (12 at 30°, none at 45°), 30 Mixed switches. Source regression passes for both routes; 45 focused checks pass. Full runner still has five unrelated referral failures (teii8). Not installed Quest proof. Root467 confirmed no attempt ID or intermediate key for either cold attempt; do not replay.

## Versioning and cache-bust policy

Serve old packages until replacements are ready. After writer review, 4a82 queues regeneration of **every existing variant** first on the next available Sparks, ahead of new bases. Fill missing selections too. Never rerun a base just for variants. Every new bsgen conversion gets current variants. Tag each output with its actual bsgen and variant-heuristic versions; tags measure age, not lookup identity. Replacing a variant in place is regeneration, not a cache bust. Only an explicit order may invalidate caches.

Two paired defaults would silently miss deployed keys: `recipeConverterFingerprint` includes the selected preset (1.2.4 rather than 1.2.3), and `converterFingerprint` adds `postprocessVersion: flow-chain-1.0.0`. The stored writer pins the deployed formula separately. Version 1.2.5 is an output tag, not a lookup input. No whole-branch deployment.

Pushed lane repair 247ea82 and exact-base writer 9101214. Backend2 tracker row `variant-exact-base-writer` passed locally. Two fresh reviewers (02174552, b0bd5ee5) checked deployed keys, tags and actual packages: 4 pinned bases × 18 selections, 360 packages, 1,440 charts. All four bases stayed unchanged. The eight Mixed targets have 30 switches with 1.5 s warnings and 52 turns. Full service run: 562 pass, five known referral failures (teii8); focused checks 45/45. Coordinator received the pre-rollout diff and results. No rollout or new bases.

`mixed-daily-live-cache` passed. 4a82 used dgx-spark-b for `daily-2026-12-11` (63ea, a83b, b7aa, 18cc), knees off. Four Mixed360 replacements and four new Mixed90 variants passed live catalog and object readback against pinned keys, parent hashes, content and package tags (bsgen 1.5.3, heuristic 1.2.5). All four bases stayed unchanged. Evidence: `/tmp/w4hsi-1212/readback.log`. C19 and Root467 have the pair for playback. The isolated deployed-source patch passed 44 focused tests and matched all 80 reviewed native packages. This is not a Lambda deployment or proof of headset behavior.

Next Latest: Root467 and Coordinator own timing and installed playback. Test the live Mixed pair first, including b7aa continuity and visible warnings. No Lambda change is needed for those eight. Separately, if approved, take only the lane edits from 247ea82 onto dc0ef66, verify version tagging and deployed keys, and compare the resulting packages before rollout. Stop on any mismatch. No release authorized. No captured cold job ID; Coordinator closed the investigation without replay. See `2026-12-12-audio-reuse-and-overflow.md` for the design only. Review clarified that launch counts omit expired leases even though workers can reclaim them (1hdax).

## December 13 — catalog follow-up azxvz

Keep the failed selections pending. The retained manifests have hashes, not the six failing compressed bases. No unchanged retries, bypasses, base regeneration or cloud reads. Missing analysis is separate (zgv8s). Treat 4524 Mixed as expected unsupported unless contrary evidence appears: zero eligible sections does not establish a knee conflict.

Offline control at 2b68b4d: verify `/tmp/w4hsi-1212/b7aa.gz` against `pins.json`, then call `annotateMusicalVariants` on fresh parsed copies for Flow360 with knees on and off. Both pass unchanged. These in-memory changes reproduce the messages, **not the causes on the six songs**:

- Empty the analysis sections and drops. Both selections fail route fit even without a knee requirement. For 21/503/124, compare genuine candidate times, exclusions and accepted pairs with knees on and off. Keep the current error unless an exact replay demonstrates a valid pair was lost. If no safe pair exists, propose marking only that selection unavailable, never publishing an enabled route without turns. No invented moments or weaker clearance.
- Change only the first wrapper ID, only its hash, or empty its charts and set the test wrapper hash to the validator's computed hash. All three independently trigger the same guard with both settings. The last case reports `chart_count_invalid` despite matching hash and IDs. For 725/480/474, retain rejection and first distinguish validity, hash and ID per package. If more detail is needed, report only package index, first issue code/path and mismatch flags. Do not rewrite stored hashes.

Decision after the Spark B/C check: none of the six compressed bases were retained. No AWS reads. Keep serving existing variants and leave all six held until a normal pipeline pass reaches them. Before clearing a hold, check all 18 selections against the exact base. Separate hold 32b4b failed the catch-up map ID comparison; the original spelling is unknown. Do not assume case alone explains it.

Producer repair (review source only): distinguish the failing package index, first validation issue code, hash mismatch and ID mismatch. Report candidate and accepted counts on route rejection. These counts do not identify which window excluded a cut. No changes to scheduling, validation requirements, successful package contents, keys or version tags. No automatic retries. The repair fixes ambiguous rejection messages, not an inferred defect in any held song.

Local QA: 59/59 focused tests (13 lanes, 46 pipeline/body/cache). Synthetic writer failures made zero blob or catalog writes. The retained b7aa Flow360 control matched prior annotations and native packages with knees both on and off. Eight in-memory negative controls produced the intended rejection details. Independent QA worker f2667169 stopped without a result on both attempts. No installed QA or live deployment. Root467 awaits the shared test account for playback.

Local check: 31/31 pipeline and rulebook tests passed. The nested runner also printed 13 passing baker cases but exited 1; not a clean suite result. Two new proposal reviewers stopped without results, so review remains open. Root467 received all eight Mixed key/hash pairs checked against the prior readback. The local b7aa Flow90 knees-off reference at `/tmp/w4hsi-1212/bake.log` line 42 is not a live readback. Root467 reported a different digest from the historical reference before browser playback and needs a renewed test account window.

## Original diagnosis scope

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

## Diagnosed lane starvation (retained genuine packets, not the unknown human packet)

Read-only worker a3c0583a completed /tmp/aerobeat-2330-diagnosis/LANES.md. Parent read the full report and independently inspected deployed selected-rulebook-lanes.js and selected-musical-windows.js. Each cut reserves its whole cue-approach to cut+1000ms. Baker/edit filtering removes ordinary source notes if their own full approach/prelude/late-judgement span overlaps any such reservation. These two expansions erase ordinary notes even in nominal gaps between separate reservations; there is no single sequence-wide silence flag.

Concrete genuine reproduction: b7aa Flow360 first three windows13.235–18.012s,21.193–25.970s,29.242–34.019s. Across this20.783s phrase, Easy/Normal/Hard/Expert/ExpertPlus originally have28/37/55/56/66 ordinary notes. Selected packets retain ZERO ordinary notes, only12 cue notes: four on each of15.823/23.781/31.830s. Therefore ordinary starvation is demonstrated, but literal absence of every intermediate cue is NOT reproduced in this retained Flow packet. All40corrected charts match deployed span filtering; all4actual retained live90 packets match corrected transitions/note times.

The earlier1.2.3 fix corrected energy sampling and final cue shape, but preserved the wide ordinary clearance. Its angle/cue checks did not test ordinary continuity. Smallest repair after migration: separate full choreography scheduling reservations from ordinary-note conflict deletion. Preserve existing native judgement/body/held safety; narrow ordinary deletion to actual swing conflicts and necessary pivot grace, and skip a conflicting opportunity if it cannot leave a playable gap. Verify exact margins on genuine b7aa and all5difficulties before changing code; do not broadly weaken validation.

## Angles and session identity

Retained360 has37actual changes, only3are30degrees (two are final returns), zero45degrees. A30degree absolute target can still result from a60degree change. Simple RMS thresholds produce mostly60/90changes on these loud songs. This explains why checking intermediate absolute headings alone was insufficient to prove visible30degree stepping, but does not prove the actual human packet lacked30steps. No speculative angle-policy change yet. C19 reports exact direct clock-to30degree yaw in inspected timeline/renderer, with no45rounding found. Actual human song/selection/chart/build is unknown.

C19's direct public HTML observation at23:36 showed game209b2375/UI0a460381, entryintegration-TrqUy9Wl.js, release0.0.153, built23:15ET. This is not proof of the bundle cached in Derrick's Quest at23:30. Root has no retained human packet/settings/trace; its own savedDec11Metal4videos are separate. Root's existing screenshot child is recovering actual device images; C19/Root own exact served/build reconciliation.

## Server-error diagnosis and next state

Separate full diagnostic checkpoint: .plans/2026-12-11-cold-linkin-park-diagnosis.md. Literal error/map/request remain unknown. Deployed submit→cached/reconvert→queue→worker→lastError→GETrequests/taxonomy path is traced. API handled exceptions are returned, not logged by that catch. Do not guess root cause or submit another cold request. No error log was queried before C4's migration stop.

## Mixed emission result

Worker21962410 completed /tmp/aerobeat-2330-diagnosis/MIXED.md; parent read the full report. Exact deployed1.2.3 CPU replay from all4genuine bases, Mixed360/kneesOFF, emitted15alternating Flow/Boxing switches (18cc4,63ea5,a83b2,b7aa4), each1500ms advance. All20serialized native package bindings pass;80charts have no full-presentation conflict with the intentional Mixed windows. Signals are sibling annotation plans[variant=mixed].transitions, not native beats. stanceActions is explicitly empty and means left-front/right-front foot changes, a DIFFERENT contract. Do not duplicate mode switches into foot-stance events. No demonstrated universal Mixed producer omission justifies a patch. a83b's first warning can be late,227.087s; actual packet/settings and cue-time display remain unknown. C19/Root should compare the ready Mixed plan with forwarding and visible warning at a known transition.

The separate kneesON replay confirms deployed1.2.3 still requires3real drops and rejects a83b's2; the already-reviewed source1.2.4/min1 fix is not deployed. This is not a new diagnosis of the Linkin Park error, whose selection is unknown.

## Exact migration resume point

Both read-only children finished; their full reports were collected. No new cloud action followed C4's23:37migration notice. No product code changed. C4 requires checkpoint/quiet by23:48ET, will pause the goal and resume around00:10. On release, continue the demonstrated lane continuity repair using the smallest narrow deletion change and a genuine b7aa regression; first reconcile any new C4 requirements and exact consumer handoff. Do not speculate a45degree producer or Mixed omission. For the cold song, recover exact request/queue.lastError after release; screenshot is only queued/pending. Keep actual current public build distinct from the unknown human cached build. Do not repeat generation or prepare more caches. Root still owns actual videos and SDK acceptance.
