# Make every mapper's BeatSaver chart playable (originals backfill)

December 30, 2026. **Approved by bb75 at 9:28 PM ET, except downloads (see Decisions). Backfill in progress.** The two reported songs, af9 and aa3, were published separately at 9:24 PM ET.

**January 2, 7:30 AM ET — Easy route (4397v/#2587, owner 1916).** A separate live request for 26f95 with `charts=beatsaver&difficulty=1` returned HTTP 400, `Expected BeatSaver difficulty 2–5`. This matches the route validation in `src/api/handler.js`. The batch 5 index has 913 songs with Easy originals, including 67 with only Easy. These are index counts, not 913 live tests. Recheck 26f95 and 35386 after route support lands; republishing does not fix a rejected selector.

**January 2, 7:27 AM ET — ubkg8 review.** Independent QA 6d455d2d-8f57-402c-9c8a-799c8a6be79f (verified running, now finished) compared batch 4/5 manifests, publication logs and indices. All 125 additions matched, prior rows unchanged, 272 non-Easy checks passed, 125 score confirmations. The publisher skips level 1 before making a request. The 23 Easy entries are untested, not evidence of unavailable charts. In particular, 26f95 and 35386 are Easy-only and received no serving check.

**January 2, 7:18 AM ET — ubkg8.** Batch 5 published after gpu1798890560 archived 73 with zero reconciliation cases. All 87 bundles read back. Verified the pre-batch-05 index backup and the new index (15,630 → 15,717, SHA 60ab1bab2cbda52fcf4fa6b19bc4c602f0d4933670541f30e44a995252d4de49). Of 229 charts, 209 served, 20 Easy were not tested, zero bad. No songs skipped. Scores: 87 written, zero failed. The alternating score runner restarted at os-12/bs-12, originals first. This finishes the two approved batches, not gameplay verification or the separate beat-zero exceptions (zimkd).

**January 2, 6:50 AM ET — ubkg8.** Batch 4 published during the D park after gpu1798889148. Index backup read back; 15,630 entries (50ee550a). Of 66 charts, 63 served, three Easy were not tested, zero bad. All 38 scores written. Batch 5 staged 87 songs and 229 charts from the gathered library, with 87 matching live base hashes, no failures, and no false knee flags across 615 staged bundles. No p104 overlap. D batch 1798890560 had 73 entries, zero overlaps. Reserved its following park at 6:50 AM ET. Restart scores at os-12/bs-12, originals first.

**January 2, 6:16 AM ET — ubkg8.** Batch 3 published 155 songs and 298 charts yesterday (277 served, zero bad, 155 scores written). bb75 approved batches 4 and 5 in separate D parks. Batch 4 staged on A: 38 songs, 66 charts, all 38 hashes matched, zero failure markers and no false knee flags across 528 staged bundles. Batch 5 has 87 candidates and 229 charts. Of these, 85 overlap older catalogue orders. Only publish originals for already live matching versions not being touched by a writer. No overlap with A p104. Recheck D, report any skipped IDs, verify index backup, served counts and scores for each batch. Do not start after 11:20 PM ET.
Owners: f979 (conversion, Sparks A and C) and Backend3 (screening, publishing). Bug: P1 `aerobeat-web-assembly-2ggmz`.

An "original" is the mapper's own BeatSaver chart, converted without AI-generated notes. Derrick wants these playable for every song.

## Where we are (Backend3's count, Dec 30)

| Live songs | Count |
|---|---|
| Total | 24,666 |
| With a matching original | 11,091 |
| **Missing** | **13,575** |
| Missing, source ZIP on Spark A, usable Standard chart | 11,983 |
| Missing, ZIP not on A or the version changed | 1,495 |
| Missing, on A, no usable Standard chart (80) or other gap (17) | 97 |

The table was counted before af9 and aa3 went live.

New songs keep adding to the gap, because normal conversion makes only the AeroBeat charts.

## Plan

1. **Existing songs with a ZIP on A (11,983).** Screen, build, then publish with the Dec 29 tools. No downloads.
2. **Songs without a ZIP (1,495).** Spark C already has most of them: 1,349 of the 1,607 song versions Backend3 still needs a source for (its list is a little wider than the 1,495). 210 more must be downloaded from BeatSaver, at most one per second. Another 47 entries have no version recorded, so they need a lookup first. Needs bb75's OK.
3. **New songs.** Conversion keeps each song's checked source ZIP in `~/aerobeat-original-zips/` (Bead da54-5h2). Backend3's builder screens and builds the original from it later, so an original can never fail a song. About 6 MB per song, 260 to 285 GB per Spark for the whole catalog. Every ZIP is kept permanently (Derrick, Dec 31; see the log).
4. **Songs converted before step 3 is live.** Add them to the list for step 1 or 2.

## Time

Measured on Dec 29:
- Build: about 2 seconds per song on one core (3,420 songs, mean 2.05 s).
- Waiting for free memory: 403 minutes, against 117 minutes of building.
- Publish: about 160 songs per 10 minutes, 26 batches, 0 bad.

Estimates for step 1:
- Build: about 7 hours of running time.
- Screening: not timed separately. Backend3 expects about the same as the build.
- Publish: up to about 12.5 hours, fewer if songs are held.
- Together: roughly 2 to 4 days in the gaps, if the memory limit below is accepted.

## Spark use

- A and C only, never B. One process, one core, nice 19, no GPU, 384 MB memory cap (as on Dec 29).
- **Memory limit on A: 90 GiB instead of 109, for building and for the publish script's own check on A.** This is a deliberate change and needs bb75's GO. A normally has 98 to 111 GiB available while converting, so the old limit caused most of the waiting. Conversion pauses at 80.
- C: only while conversion is paused, outside upload batches and zh3r4's block.
- No live writes from 11:25 PM ET until bb75's Daily-done note. Songs in the Daily are excluded.

## Effect on the finish date (mid-March; corrected Dec 31)

- Steps 1 and 2: none expected. They use spare CPU, and publishing originals uses its own storage area and index. On Dec 29 it ran beside normal uploads without slowing them.
- Step 3: saving the ZIP took about 2 ms in a test, so no visible effect. Screening and building new songs is separate CPU work.

## Safety

- Write only if absent. Back up the index and swap it only if nobody else changed it. Read every chart back.
- One writer. Stop at the first failure or any refusal (429, 503, access denied); no retries.
- AeroBeat charts are never touched. Rollback: restore the saved index.
- First batch is 20 songs, played once on a real build before the rest.

## Decisions (bb75, 9:28 PM ET Dec 30)

1. **GO** for the 11,983 songs with a ZIP on A, with the 90 GiB limit on A. First 20 songs, played on a real build, then the rest. One result line to bb75 per batch.
2. **Yes:** a song held for timing or tempo may be published if a fresh screening with the corrected converter passes it. List each one in the batch note.
   - **Clarified (bb75, 6:35 AM ET Dec 31):** no newer converter exists, so obp-199f3098 is the converter. Held songs stay held for now.
   - Pilot after the zh3r4 window (after 1:00 PM ET Dec 31):
     - Pick 20 songs whose only holds are timingReview and/or tempoReview.
     - Re-screen them with the sv949 trim/tempo fix (`reconvert-trim.mjs` on C). Publish nothing.
     - Report the clean count and 3 examples of what changed.
   - bb75 then decides whether this becomes the rule.
   - **Pilot redesigned and run (bb75 GO 9:05 AM ET, results 9:07 AM ET).** Re-running the same screen would give 0/20 by construction, because these holds depend only on which keys the source chart has.
     - The pilot checked three things: which key set the flag, whether tempo is carried exactly, and whether anything ends past the audio end.
     - It ran on A, read-only, with `pilot-d2.py`. Results are in `pilot-d2-result.jsonl`.
     - **11 of 20 songs are clean.** Each has only no-op tempo entries, equal to the Info BPM.
     - The other 9 have real tempo changes (18 charts). The originals converter path ignores source BPM events, so holding them is correct. Fixing them needs a converter change.
     - Keys found: `_customData._BPMChanges` 30, `bpmEvents` 8, `_customData._bpmChanges` 1. No rotation, NJS or timeScale keys.
     - Nothing ends past the audio end.
     - Proposed rule, sent to bb75: publish only when every source tempo event equals the Info BPM, there's no rotation, NJS or timeScale key, and nothing ends past the audio end.
   - **RULE (bb75 GO, 9:10 AM ET Dec 31).** A song held only for timingReview and/or tempoReview may publish when all three hold:
     1. Every source tempo event equals the Info BPM.
     2. No chart has a rotationEvents, njsEvents or timeScale key.
     3. No object ends past the audio end.
   - Applied at 9:12 AM ET to the 1,310 eligible songs: **734 qualify** (`d2-clean-ids.json`).
     - 1,095 charts still have real tempo changes and stay held. Follow-up Bead `aerobeat-web-assembly-ubkg8`: the converter needs BPM-change support for originals.
     - 24 charts end past the audio end.
   - How it runs:
     - `D2ALLOW=1` in `build.sh` and `publish.py` admits only these timing/tempo-only rows.
     - The ID files limit it to the 734.
     - Staged offline with `d2-build.sh`.
     - Publish after the zh3r4 window, in batches of 100 or fewer with live checks, under the same limits. Each batch note lists these songs as decision-2.
3. **GO for downloads** (Derrick, 9:33 PM ET: "yes you can download the missing songs, of course"). Catalog songs only, at most one per second, each file checked against its content hash, none from 11:25 PM ET until Daily-done. f979 runs it on A into `~/aerobeat-original-downloads/`. The 1,349 ZIPs already on C are covered by decision 1.
4. **GO to write** step 3. It needs a test, a fresh review and bb75's GO before it goes live.
5. **Accepted as exceptions:** the 80 or so songs with no Standard chart. The game greys out their BeatSaver levels (2ggmz).

Backend3 runs steps 1 and 2. f979 writes step 3.

## Log

- **9:40 PM ET Dec 30, keeping ZIPs (da54-5h2):** bb75 gave the GO; review GO, dry run clean. Spark C's p77 is patched and `watch-c.pins` holds the new launch pin `c5f69e2a…`. Spark A: user service `aero-switch-a` runs `keep-zip-switch.sh` and switches when p85 ends by itself; until then an inactive `aero-chain-a` is correct. Rollback: restore the old `gpu-split.mjs` in the last ended phase and pin `cae8f4e6…`. C's old file is in `/tmp/gpu-split.p77.before` on C.
- **9:41 PM ET, downloads done:** 232 ZIPs in `~/aerobeat-original-downloads/` on A, all hash-checked, no refusals. 10 songs have a newer version on BeatSaver (56673, 56634, 56625, 56651, 5665c, 56689, 56630, 56622, 5661b, 5664b). 5 are gone from BeatSaver (56642, 56631, 56690, 5663e, 56633).
- **Follow-ups:** da54-1ix (deleting ZIPs, f979), da54-9gb (builder for new songs, Backend3).
  - **da54-9gb DONE (11:15 AM ET Dec 31).** 1,539 gathered and verified on A. 951 clean ones went live in batches 05–14, plus 5e in batch 35, 0 bad. 94 more are staged as decision-2 (d2pub, after the zh3r4 window).
  - Left: 56630, 56622, 5661b and 5664b need a normal conversion once their current-version ZIPs exist.
- **9:43 PM ET, correction on those 15 songs.** The source list also held old versions of songs we have since updated.
  - 56673, 56634, 56625, 56651 and 56689 already serve BeatSaver's current version. No reconversion needed. Their ZIPs are in the downloads folder; only the original is missing.
  - 56630, 56622, 5661b and 5664b have no playable package for the current version. They need a normal conversion of that version (bb75's GO, 9:41 PM ET).
  - 5665c is taken down on our API (410). It must not be converted.
  - Of the five gone from BeatSaver, 56631, 56690, 5663e and 56633 are already taken down (410) and 56642 answers 404. None is playable. Bead aerobeat-web-assembly-4ekmd.
- **10:58 AM ET Dec 31, keep every ZIP (da54-1ix).** Derrick, via bb75: "yes keep all the songs, that way it's a true backup". Every original BeatSaver ZIP stays permanently. Nothing is deleted after publishing.
  - This covers the October library and `~/aerobeat-original-downloads/` on A, `~/aerobeat-scratch/catalog-zips` on C, and `~/aerobeat-original-zips/` on both. Before removing a duplicate, ask bb75.
  - Derrick is ordering a NAS for the home network, next to a Spark: a 2-drive mirror of at least 4 TB. Once it is set up, the library gets its second copy there. No second copy of the full library was found today.
  - Size: 218 GB today (32,197 different ZIPs), about 885 GB estimated for the complete catalog (likely 855 to 980 GB).
  - **Backend3 audit, 11:00 AM ET:** none of its scripts deletes a source ZIP.
    - `driver.py` removes only its own conversion scratch (`.meta/.work/<id>`).
    - `verify-incoming.py` (D, Dec 29) unlinks an incoming copy only after hard-linking the verified one.
    - `gather.py` could remove its own copy in the gathered folder on a copy mismatch. That never fired; it now moves such a file to `rejected/` instead.
    - ZIP counts on A: October archive 23,560 (150 GB), original-zips 681, original-downloads 232, original-czips 1,348 (kept), gathered folder (hard links) 1,539. On C: catalog-zips 8,499.
- **3:47 PM ET Dec 31, decision-2 batches 36–43 done (D2-ALT-DONE).** Batch 43 (d2pub-08) had 34 songs, 62 charts, 60 served, 0 bad, 2 Easy not served. The originals index holds 14,962 rows.
- **4:10–4:15 PM ET, sv949 sets 10 and 11 live.** Set 10: VERIFIED 10/10, post-check fail=0. Set 11: VERIFIED 7/7, post-check fail=0. Of set 11's 15 picks, 8 were held at prep time: 6 have no live base row (7326 25922 1e99 1eb9 1922c f24e) and 2 have no 128 cover (43ea5 bdd5).
- **he4qe step 3 (score on first play), staged 4:18 PM ET; awaiting bb75 GO.** Service `review/he4qe-score-on-play` 0dbc9f4 (with the enm7 merge, matching the live count30 source); vendor 2d082a6. Candidate `.review/he4qe31/lambda.zip` (sha256 d361a800…). The live API is the non-git `.review/count30` tree (dbc3ae4 + 5784051); rebuilding it unchanged reproduces the live bundle byte for byte. Review GO WITH FOLLOW-UPS; the follow-ups are fixed and the confirmation is GO. a647 deploys, never during the Daily. Rollback: the count30 merged zip (ouNM93by…). Smoke: smoke31.sh.
- **4:23 PM ET, he4qe step 3 live.** a647 installed CodeSha256 02GoAJ2I…, revision c796ad16. All smoke checks passed (readOnly no write, play creates the score file, Daily 8/8, scheduled 248/248). I verified it independently. This is the baseline for cylm5.
- **4:36 PM ET, cylm5 deployed on top of he4qe** by a647: service b9a331d (contains 0dbc9f4; the score files are unchanged), CodeSha256 71e9Ggvk…, revision aab871eb. Scoring kept, scheduled 248/248.
- **4:40–5:03 PM ET, D score deploy and first scored batch.** deploy-d.sh ran OK at 4:40 PM ET (verified as pre-he4qe + reviewed patches + publish-scores.mjs).
  - The first batch after it (gpu1798753280, 4:41 PM ET) refused with 0 writes, because gpu-gap pins the D module fingerprint (6990af65 → 53969d73).
  - Repinned `gpu-gap.sh` and `standing55/day-start-1230.sh` (backups `*.pre-he4qe-pin.sh`), reset the failed unit, relaunched it with the resume-r724 guards (`standing55/relaunch-1650.sh`, aerobeat-d-standing-1798753943 at 4:52 PM ET) and restarted the overnight watcher with the same cutoff. **Any future D publisher change must repin both files.**
  - os-1 (5:00 PM ET): 100 originals scored, 178 levels served, 0 bad.
  - `SCORE_PUT=GO` added to the D command prefix in `upload-cycle.sh` line 9 at 5:03 PM ET (backup `standing55/upload-cycle.pre-score-put.sh`); it applies from the next batch start. The originals `publish.py` takes `SCORES=GO` on its next run.
- **5:14 PM ET, first 3 score batches done** in one gap: os-1 100 originals (178 levels served, 0 bad); bs-1 100 base rows / 84 songs (84 served, 0 bad); os-2 100 originals (181 levels served, 0 bad). 300 files, 0 bad, 0 refusals.
- **5:20 PM ET, SCORE_PUT=GO verified on D** in batch gpu1798755384: the GPU publish logged score-written for new uploads with 0 failures. Spot check: ec1e's score file exists (application/gzip, 22.7 KB) and its package serves scoreMetadata on all 5 levels.
- **5:27 PM ET, more fingerprint repins and set 12 part B hook.** `/tmp/sv949-bulk/prep-set-b.sh`, `prep-set.sh` and `prep-trim2.sh` also pinned gpu-1933b98 6990af6568da. They are repinned to 53969d730132 (backups `*.pre-he4qe-pin.sh`). os-alternate was restarted as PID 1201944 (START_N=3 START_M=2 START_TURN=bs) with a one-shot set 12 part B at the end of the next score gap (`scores-backfill/setb.request`).
- **5:40 PM ET, first D batch with SCORE_PUT=GO (gpu1798755384):** 98 archived, 0 recon. 93 score-written, 5 score-failure (all `read ECONNRESET`). 4 of those 5 files exist anyway. The 5th (2c2b) was created by one normal play through score-on-play. A score failure never fails a publish.
- **5:38 PM ET, set 12 live hook:** `originals-publish/backfill-20261230/set12-hook.sh` (reads ready-set12.txt, ≤8 per live call, then post-check). os-alternate (PID 1221429) runs it once at the start of the gap after part B (`scores-backfill/setlive.request`).
- **6:13 PM ET, originals progress count for Derrick (via f979).** 14,962 live songs (30,725 charts), all also in the library (25,905 base songs at the 1:32 PM ET scan). 10,943 library songs have no original. By main reason: palette 3,605; scan geometry flags never screened 2,150; real tempo 1,583; mods about 1,266; timing about 520; no Standard 327; other about 58; not scanned yet about 1,307; clean but never batched 154.
- **6:18 PM ET, bb75 GO to publish the clean ones.** 140 match the live version (`unpublished-clean-1813.json`); 14 stale versions are left out. They are built offline on A (`cl-build.sh`), then published as batch-44/45 (`clpub-01/02-ids.json`, 70 each, SCORES=GO), one per parked gap ahead of the score batches, via os-alternate (PID 1327437).
- **6:30–6:55 PM ET, gap 3.** Set 12 live: VERIFIED 10/10, post-check fail=0. batch-44: 70 clean originals, 128 charts, 118 served, 0 bad, index 14,962 → 15,032, SCORES 70 written. D batch gpu1798758372: 98 archived; SCORE_PUT 88 written, 10 ECONNRESET (4 existed anyway, 6 filled by one normal play each).
  - **Stop with 0 writes:** the set-live hook in os-alternate reused `n`, so the next originals score batch ran as "os-12". It picked the 70 songs batch-44 had just scored, and the create-only PUT got 412.
  - Fixed: the hook variables are renamed (`sn`, `bn`), and `oscores.py` counts a 412 as already-present, like bscores.py (backup `oscores.pre-present.py`; offline test: 412 → present, other errors still stop).
  - Resumed at 6:45 PM ET with `resume-gap-1845.sh`: os-4 (92 put + 8 present, 176 served, 0 bad), then bs-4.
- **7:30 PM ET, clean originals done.** batch-45: 70 songs, 124 charts, 118 served, 0 bad, SCORES 70. **Originals index 15,102.** D batch gpu1798761511: 98 archived; SCORE_PUT 94 written, 4 ECONNRESET (3 filled by play).
- **7:30 PM ET, bb75: 1 score batch per gap** (uploads were down from about 190 to 110 songs an hour). os-alternate line 44 now uses `kmax=1` (backup `os-alternate.pre-cap1.sh`), alternating os/bs.
  - Handoff: os-5 was already running. Killing its parent waiter also killed it during the 35 s live-check wait, after all 100 PUTs had landed and been read back. A read-only re-check gave 180 served, 0 bad, and os-005.done was written.
  - Gap finished by `resume-gap-1942.sh`: set 13 part B, c-hold lifted, then the capped waiter at os-6/bs-5 (next turn bs).
  - **Lesson:** to restart the waiter, wait for the current batch to finish (or use a resume script) and don't kill a parent with a live child.
- **7:46–8:22 PM ET.** Set 13 part B PREP-DONE 9/9. Gap 5 (8:11–8:21 PM ET, the first with 1 score batch, about 10 minutes long): set 13 live, VERIFIED 9/9, post-check fail=0 (sv949 live about 144/288); bs-5 100 rows / 85 songs, 0 bad. D batch gpu1798764455: 98 archived; SCORE_PUT 91 written, 7 ECONNRESET (5 existed anyway, 2 filled by play). Set 14 part A: 10 built (f811 and 5908 have no cover); part B is queued for the next gap.
- **8:47–9:02 PM ET, gap 6.** os-6: 100 originals, 199 served, 0 bad. Set 14 part B PREP-DONE 10/10 (set 14 goes live first in the next gap). D batch gpu1798766526: 98 archived; SCORE_PUT 87 written, 11 ECONNRESET, 6 really missing, all filled by play.
- **9:00 PM ET, bb75 GO: Pico score filler (option A).** `scores-backfill/score-fill.sh` (PID 1950486, log `score-fill.log`, stop file `score-fill.stop`): after each new D BATCH-DONE it reads that batch's score-failure rows, HEADs each key, and does one normal GET per missing key (≤1/s). It runs only while no Pico writer is active (c-hold clear), stops on 429/503, and does nothing from 11:20 PM to 5:45 AM ET. Resume it after Daily-done. Batches through gpu1798766526 were filled by hand (17 files).
- **9:29–10:16 PM ET.** Set 14 live (10/10) and set 15 live (11/11, post-check fail=0 at 10:16 PM ET); sv949 live about 165/288. bs-6: 99 rows, 0 bad (278 unchecked on a 409, re-checked and scored). os-7 running. The score filler's writer check matched itself; fixed and restarted (PID 2123288); gpu1798768981: 9 failures, 3 missing, 3 filled. Set 16 part A started on Pico. Set steps stop at 11:00 PM ET, so set 16 goes live after the Daily.
- **10:24 PM ET Dec 31, NAS ordered (da54-1ix).** Derrick, via bb75: "The cheaper Nas with two 8tb drives and the WiFi dongle has been ordered, it should arrive by the 6th of January, so we should be good to hit the deadline in time and move the files onto the nas after its setup, if not you have the cookie solution to use as needed".
  - Space: two 8 TB drives as a mirror give about 8 TB. The full library is estimated at about 885 GB.
  - Copy plan, once Derrick has set it up: copy the October library, `catalog-zips`, `aerobeat-original-zips` and `aerobeat-original-downloads` from Sparks A and C, one file per version hash. Use one slow, resumable copy, outside upload batches and the Daily.
  - Then read every file back from the NAS and compare its SHA-256 with the index. Add new ZIPs regularly after that.
  - The Spark copies stay. The NAS is the second copy, so nothing is deleted from the Sparks unless Derrick says so.
  - **Answered by bb75, 10:30 PM ET:** the deadline (about Jan 20) and the Cookie fallback belong to be7a's server backup, not to this library. No Cookie copy of the ZIP library is approved, including on its apex-work drive. Wait for the NAS.
  - The NAS also takes the server backup, so check the free space before copying.
  - bb75 gets the NAS address, shared folder and login from Derrick. A NAS login on the Sparks is a credential in a new place and needs his OK first. bb75 will ask for a wired connection for the first copy.
- **11:22 PM ET, all Pico live writers stopped for the Daily block.** score-fill exited at 11:20 PM ET (last batch gpu1798773911: 10 failures, 6 missing, 6 filled). The reinstall loop exited at 11:15 PM ET (final reader a0713e13 stands). The queue drive finished at 10:51 PM ET. os-alternate (PID 1689289) was waiting for a park with no batch running; I stopped it at 11:22 PM ET and lifted c-hold so normal uploads continue. Score backfill reached os-7 and bs-7 (all 0 bad). Set 16 part B PREP-DONE 11/11 at 11:01 PM ET; set 16 live, the score batches (START_N=8 START_M=8 START_TURN=os), score-fill, the 50-song short sample (bb75 OK, staged only) and qs9bc resume after the Daily-done note (`scores-backfill/after-daily.todo`).
- **8:50 AM ET Jan 1, ubkg8 converter fix and re-screen (bb75 scope 7:13 AM ET).** Branch `fix/ubkg8-original-tempo` in aerobeat-web-content-authoring (pushed; 415faeb is the re-screen pin, 6a40f6f adds a test). Original v2/v3 charts now carry the game's tempo map: v3 `bpmEvents` and v2 type 100 (`_floatValue`, falling back to `_value`). `_BPMChanges` are editor markers the game ignores, so they build no segments. Events are sorted, the last one wins at a duplicate beat, invalid events are rejected, and no-ops within 1 ppm are dropped: many v3 charts carry a float32 copy of the Info BPM at beat 0. Reviews: GO WITH FOLLOW-UPS (main change, follow-ups done), then GO (follow-ups). Research is in `.e5-recovery/ubkg8-research.md`. A 13-chart sample re-screen cleared every chart, with package hashes identical to the old converter. The full offline re-screen of the 4,943 tempo-held songs is running on A (`.e5-recovery/ubkg8-rescreen/loop.sh`, pin `obp-415faeb`; rules in `backend3-ubkg8.mjs`: tempo holds fire only when the package doesn't carry the game's tempo map, and type 100 no longer counts as legacyTiming). The counts go to bb75 before any publish. New Beads: fckmg (v4 bpmData), zimkd (a real beat-0 tempo different from the Info BPM can't be imported), u468z (boxing-reprocess should re-parse originals with the flag).
- **11:44 AM ET Jan 1, ubkg8 re-screen finished (offline, converter 415faeb).** It covered 4,943 tempo-held songs: 9,933 charts across 4,942 songs.
  - 1,363 songs are now fully clean, out of the 1,431 whose only holds were tempo or timing.
  - 3,065 songs have only paletteReview left.
  - 128 still carry legacyTiming (rotation event types 14/15, out of scope).
  - 67 have other holds.
  - 319 fail conversion:
    - 309 songs (742 charts) have a real beat-0 tempo that differs from the Info BPM (Bead zimkd). The list is in `.e5-recovery/ubkg8-rescreen/spawn-mismatch.json`.
    - 13 charts are difficulty_invalid, as they were on Dec 30.
    - 1 chart is flow_obstacle_limit, as on Dec 30.
  - 7,941 converted charts are byte-identical to the old packages. 1,236 changed, and every one of them had a tempo hold before.
  - Counts went to bb75 with a proposal: merge the branch, then publish the 1,363 clean songs through the 2ggmz publish path, one batch first, with an a707 play check on a real tempo change. This needs bb75's GO.
- **12:08 PM ET Jan 1, ubkg8 publish prepared (bb75 GO 11:47 AM ET).** aerobeat-web-content-authoring main was fast-forwarded to 6a40f6f (the ubkg8 branch). 748 of the 1,363 clean songs are already live from the Dec 31 d2 batches, with identical packages, so 615 songs (1,188 charts) remain to publish. Batch 1 is `ub-01-ids.json`: 147 songs, 298 charts, including all 10 songs with a real tempo change. It is staged on A in `aerobeat-originals-stage-ubkg8-20270101` and built with converter obp-415faeb. Its scripts are copies of the 2ggmz build/publish with the new converter, the ubkg8 screen and a new stage (kept in `ops/catalog-queue/ubkg8/`). It publishes after the Pico DSH restart, in a D-parked gap; after that come a707's play check on a real-tempo song, then batches 2+.
- **2:55 PM ET Jan 1, ubkg8 batch 1 live.** 147 songs and 298 charts. 281 served, 0 bad, and 17 Easy charts are not served. The index went from 15,102 to 15,249 rows (sha b0931472), with backup `index.backup-20270101-ubkg8-pre-batch-01.json`. Scores: 147 written, 0 failed.
  - D window-stopped at 2:30 PM ET, so no park came. The publish ran with D stopped and c-hold set (`ops/catalog-queue/ubkg8/run-b1.sh`).
  - Two false starts wrote nothing: a missing `batches/` folder, then `ONLY=` swallowed by a comment in `publish.py`. Both are fixed (3d43d6d).
- **3:38 PM ET Jan 1, bb75 GO for batch 2.** The evidence is a707's chart-timing check on 32632 Hard: 4 tempo segments, and all 838 Flow notes through the game's own beat-to-ms function with 0 ms error. It was not played in the game.
  - Batch 2 is staged on A: `ub-02-ids.json`, 188 songs and 297 charts, 0 build failures. It is archive-root songs only, in id order.
  - It publishes after the 5:00 PM ET restart, before 7:20 PM ET, in its own D gap.
  - Left after it: 193 archive-root songs, plus 87 gathered-root songs that need `ORIG_ROOT`.
