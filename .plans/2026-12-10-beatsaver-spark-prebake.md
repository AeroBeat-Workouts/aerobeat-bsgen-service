# BeatSaver ready-chart catalog on Spark

**Date:** 2026-12-10

## January 2 — 5:35 AM ET: Electronic Energy passed all 20 assigned workouts (4a82, ghj01 #1603)

Next: prepare January 3 at 11:15 PM ET January 2. Revoke account 2 sessions before sign-in. Confirm the fresh Daily returns `18aed,3a2f,b18a,78e` in order after midnight, check Live Guest and repeat the five difficulties on Latest. After verified sign-out and the Daily-done notes, touch both the dated file and the directory for the two readers.

January 2 ran from 12:01 to 5:31 AM ET on Latest `b40f2571e` (`integration-OmimKUqs.js`), Chip slot 1, emulated headset. Live Guest passed. Flow, Boxing and Mixed with turns and knees off, and Mixed 90° with knees, all passed at each difficulty. All 80 songs played in order without reruns. All 20 Results screens showed Electronic Energy and four songs. The server accepted 80 song plays; no read-back. Account 2 sign-out verified. Both completion signals verified at 5:34 AM ET.

Hard Boxing's first base request for `1a0b9` aborted (#2686). The selected Boxing package returned 200 and the song played. No other package failures. Coverage commits: `711b798`, `28c6a75`, `dab337c`, `c959315`, `c3c6d93`. The import checks passed 17/17. This covers 20/90 workouts for January 2, not physical Quest or all variants. Pinned coverage stays 156/21,960. Evidence: Pico `advance/live02-<difficulty>/jan02-<difficulty>-a-results.png` under `/media/derrick/gambit-sdxc/aerobeat-4a82`.

The 4:41 AM ET ledger reconciled: 146,759 eligible = 29,146 ready + 117,458 remaining + 155 failed. No popular songs missing. Pending 1.2.15 variants: 26,635 analyzed bases and 46 unresolved. Holds unchanged.

## January 1 — 5:35 AM ET: live January 1 Daily passed all five difficulties (4a82, ghj01 #1603)

All 20 assigned workouts passed on production Latest with no reruns: 80 of 80 songs in order, test account 2, Chip slot 1. All 20 Results screens were inspected: New Year, New You, four songs, 16:03. Every workout ran on `integration-CFs4rMSq.js` (game `424ab4a2`, menus `8a7e4be`), from 12:00:49 to 5:35 AM ET.

| Difficulty | Flow | Boxing | Mixed | Mixed 90° with knees |
| --- | --- | --- | --- | --- |
| Easy | `0cHLQe` | `BjyExR` | `gy5RL0` | `cknhAs` |
| Normal | `lpa3UX` | `lIe08Y` | `X4jtTQ` | `osjQbZ` |
| Hard | `p1KsKO` | `kC7aZk` | `wh0Mr6` | `R0PfVf` |
| Expert | `Z5K9kG` | `uz8biJ` | `NVNdH6` | `wIJli6` |
| ExpertPlus | `yRzb3s` | `DpBD07` | `8ZHEpv` | `9SimSe` |

Turns and knees are off unless stated.

**Live site.** aerobeat-workouts.com was updated on December 31. A Guest check in the emulated headset passed after each of the three updates, and again at 12:00 AM ET with the January 1 Daily (game `577398238`). It covers setup and the Daily tile on Home, not song play or sign-in.

**New nightly steps.** Run the live Guest check just after midnight, before the Latest run. After the Daily-done note, run `touch ~/.local/state/aerobeat/daily-done` on Pico; the next conversion batch (`da54-5de`) waits for it. If a run stops early, touch it only once bb75 says the run is over.

**Package retry.** The first song 1 package request in Boxing failed at Easy, Hard, Expert and Expert+. A 200 followed about two seconds later each time, and no song was affected. The cause has not been traced.

**Limits.** Emulated headset, so no Quest credit. The service accepted all 80 `song_play` records (201); they were not read back. These are 20 of the date's 90 workouts.

**Account 2.** All its sessions were ended on the server at 11:15 PM ET on December 31. Every later sign-out was verified.

**Ledger, 4:40 AM ET.** The scheduled job passed. 146,706 eligible = 27,697 ready + 118,854 remaining (8,102 queued or running) + 155 failed. Popular songs missing: 0. Waiting for 1.2.15 variants: 25,232, including 46 unresolved. December 13 and 17 holds are unchanged.

## December 31 — 5:36 AM ET: live December 31 Daily passed all five difficulties (4a82, ghj01 #1603)

All 20 assigned workouts passed on production Latest with no reruns: 80 of 80 songs in order, test account 2, Chip slot 1. All 20 Results screens were inspected: Countdown Party, four songs, 16:07. Every workout ran on `integration-CdaAhEQP.js` (game `f6494100a`, menus `fa5e2a09f`).

| Difficulty | Flow | Boxing | Mixed | Mixed 90° with knees |
| --- | --- | --- | --- | --- |
| Easy | `lG3zDf` | `8LdRiW` | `GGThQv` | `YQ02ZX` |
| Normal | `mKnZoV` | `Ee4rYi` | `QXMzhK` | `67SLCT` |
| Hard | `e4uLAc` | `jeSgxV` | `u8v6VS` | `0ziU5F` |
| Expert | `5amlOy` | `jYlCoH` | `JIHbjS` | `jd1pR7` |
| ExpertPlus | `J98cOZ` | `PLbwpj` | `RSrO31` | `Rkiyu1` |

Turns and knees are off unless stated.

**New nightly time.** The Daily changes at midnight ET (05:00 UTC, the server's default `daily.releaseHourUtc`; 1:00 AM ET during daylight saving). bb75 approved running the test right after the change, every night: prepare at 11:25 PM ET, start once the API serves the new date, finish about 5:40 AM ET. Installs, API deploys, repairs to live songs and heavy Chip work wait until the Daily-done note.

**Before midnight, check sign-in with the date that is live then.** The next date is not on Home yet, so checking with it times out. That happened once on December 30 and was not a Latest fault.

**Server maintenance, 2:30 AM ET.** It overlapped the run for the first time, with no visible effect: 169 API checks from 2:16 to 3:15 AM ET all returned 200.

**Limits.** Emulated headset, so no Quest credit. The service accepted all 80 `song_play` records (201); they were not read back. These are 20 of the date's 90 workouts.

**Account 2.** All its sessions were ended on the server at 11:16 PM ET on December 30. Every later sign-out was verified.

**Upcoming songs.** Backend3 repaired the tempo of `5a7c` (January 13), `6f60` (January 14) and `33321` (January 31) on December 30. The new packages are being served; the songs have not been played live since.

**Ledger, 4:40 AM ET.** The scheduled job passed. 146,654 eligible = 25,541 ready + 120,958 remaining (7,766 queued or running) + 155 failed. Popular songs missing: 0. Waiting for 1.2.15 variants: 23,076, including 46 unresolved. December 13 and 17 holds are unchanged.

## December 30 — 10:22 AM ET: live December 30 Daily passed all five difficulties (4a82, ghj01 #1603)

All 20 assigned workouts passed on production Latest: 80 of 80 songs in order, test account 2, Chip slot 1. All 20 Results screens were inspected: Party Prep, four songs, 15:58. Every workout ran on `integration-Ch4GcN3m.js` (game `eeafad5b5`, menus `fe59eb3`).

| Difficulty | Flow | Boxing | Mixed | Mixed 90° with knees |
| --- | --- | --- | --- | --- |
| Easy | `vw2Mjm` | `jXNNJ9` | `VXQOkM` | `m0sRrW` |
| Normal | `Fqy2Ol` | `T98PUw` | `K91Pr3` | `76UrK4` |
| Hard | `5QuYX3` | `hZc9Jy` | `zchEj7` | `4IUX8H` |
| Expert | `pEr9aR` | `ytAIGe` | `G24TIm` | `gAU1fr` |
| ExpertPlus | `WMZdCO` | `NyiM3G` | `jaAJbM` | `RJhoRg` |

Turns and knees are off unless stated.

**Limits.** Emulated headset, so no Quest credit. The service accepted all 80 `song_play` records (201); they were not read back. These are 20 of the date's 90 workouts.

**Test runner fix** (`d7d88c8`). Easy Boxing, Mixed and Mixed 90° failed at first, before any song loaded. Since #2519 a saved headset calibration opens Home at once, and the runner was still waiting for the setup screen. It now accepts Home in VR; the song checks are unchanged. The failed attempts are kept in Easy run `a` and not counted.

**Account 2.** All its sessions were ended on the server at 4:09 AM ET. Every later sign-out was verified.

**Ledger, 4:40 AM ET.** The scheduled job passed, its first scheduled run since the December 29 fix. 146,616 eligible = 22,550 ready + 123,911 remaining (10,759 queued or running) + 155 failed. Popular songs missing: 0. Waiting for 1.2.15 variants: 20,085, including 46 unresolved. December 13 and 17 holds are unchanged.

## December 29 — 12:19 PM ET: Chip's USB drive returned one silent bad read (4a82, ghj01 #1603)

A build-tool file in 81cf's `upload3ar6` folder on Chip looked corrupted. The file on the drive is good. Only Chip's in-memory copy was bad: a 16 KiB stretch of the file's own text, mostly shifted by 1 KiB. Nothing appeared in the kernel log.

- **When:** the file was created at 9:31 PM ET on December 28, after that morning's drive drop (6:14 to 6:32 AM ET). It is a separate fault.
- **Likely cause (not proven):** the USB path (hub, cable or drive bridge) returned bad data without an error.
- **Repeat-read test:** 0 bad reads in 5.7 GB on an idle Chip. This does not clear the drive; it did not reproduce build load.
- **Not checked:** SMART health data (no tool on Chip), and whether any published build used the bad copy. bb75 and 81cf have both points.
- **For Daily runs:** check the test kit by direct read and by normal read before starting.

Both versions of the file, the test script and its log are on Pico in `/media/derrick/gambit-sdxc/aerobeat-4a82/chip-corruption-1229`.

## December 29 — 9:56 AM ET: live December 29 Daily passed all five difficulties (4a82, ghj01 #1603)

All 20 assigned workouts passed on production Latest: 80 of 80 songs in order, test account 2, Chip slot 1. All 20 Results screens were inspected: Hero of Time, four songs, 15:49. Every workout ran on `integration-CsbG4KRA.js` (game `31b8e2e68`).

| Difficulty | Flow | Boxing | Mixed | Mixed 90° with knees |
| --- | --- | --- | --- | --- |
| Easy | `Wushbe` | `g3F1K5` | `hLmCjx` | `RhvP1x` |
| Normal | `Zbay9u` | `UlHDYO` | `GKbUgk` | `ygSZRW` |
| Hard | `zFQQDM` | `qjoGTo` | `UD3UXQ` | `k7TdCl` |
| Expert | `OTxp1t` | `SSDLy0` | `6pfPLa` | `5pqPRS` |
| ExpertPlus | `OOTC8a` | `UWPu91` | `hGj4W3` | `W9Jkmn` |

Turns and knees are off unless stated.

**Limits.** Emulated headset, so no Quest credit. The service accepted all 80 `song_play` records (201); they were not read back. These are 20 of the date's 90 workouts.

**Test runner changes for the new build** (`92da710`, `6a63c07`). Choosing Mouse now goes straight Home. Sign out moved into an Account group. The game now measures a song's length without fully decoding it, so the runner uses that length; its other playback checks are unchanged. The runner also allows the read-only request that loads covers. A first Easy attempt at 4:23 AM ET failed all four workouts at the start of song 1 because of the length change. That was a runner fault and is not counted. It left four playlist starts and no song plays on account 2.

**Account 2.** The app cannot sign out other sessions, so all account 2 sessions were ended on the server at 4:12 AM ET. That retires the unverified December 28 session. A second server sign-out at 4:22 AM ET ended a check that could not find the moved button. Every later sign-out was verified.

**Ledger, 5:09 AM ET.** 146,508 eligible = 20,225 ready + 126,128 remaining (13,083 queued or running) + 155 failed. Popular songs missing: 0. Waiting for 1.2.15 variants: 17,714 songs, plus 46 unresolved. December 13 and 17 holds are unchanged. The scheduled 4:00 AM ET job failed at its count step because AWS packages it borrowed from a shared folder were gone. It now has its own copy (`e1b1fad`), and the count step was rerun by hand. The next scheduled run is the first test of that fix.

## December 28 — 12:03 PM ET: five repaired songs play correctly on Latest (4a82, sv949 #2268)

A signed-out Guest found each song through Search and played it to Results: Flow, Expert, turns and knees off. Chip, emulated headset, build `integration-CosVPlMQ.js` (game `2858555d2`). All first and last note times match Backend3's within 1 ms.

| Song | Notes | First / last note | Last note before repair | Journey |
| --- | --- | --- | --- | --- |
| `97eb` Plugless & Forever | 1,146 | 2.004 / 296.483 s | 214.307 s | `WpaUZ0` |
| `184bb` Honest | 672 | 3.978 / 169.431 s | 113.878 s | `WjlexH` |
| `491cb` Cry | 591 | 2.618 / 184.182 s | 123.004 s | `Or3P2X` |
| `26a66` Tengen vs Gyutaro | 938 | 2.076 / 264.538 s | 161.299 s | `A4REW5` |
| `96aa` Rave Into Space | 864 | 3.300 / 240.145 s | 189.273 s | `dbdAFd` |

**Sync.** `ops/potd/note-audio.mjs` compares notes with loudness jumps in the decoded audio, in five parts per song. 23 of 25 parts were within 10 ms. The first part of `97eb` and the last part of `96aa` were unclear, so they missed the rule set beforehand. A follow-up using only sounds above 5 kHz put both songs within 10 ms in every part. Deliberately wrong timings failed both comparisons.

**Limits.** Sync was measured, not heard. These are 5 of 207 repaired songs, in one mode and difficulty. The plain teal covers on those five Results screens were caused by this test, not the game (jc3tm #2529, found by 5ba9): it blocked the read-only `POST /v1/charts/readiness`, where Search gets covers. The Guest runners now allow it. A replay of `184bb` on `integration-CfBZcxfX.js` showed the real cover (journey `Y5biVl`). Evidence is in `advance/sv949/` on Pico.

## December 28 — 10:40 AM ET: live December 28 Daily passed all five difficulties (4a82, ghj01 #1603)

All 20 assigned workouts passed on production Latest: 80 of 80 songs in order, test account 2, Chip slot 1. All 20 Results screens were inspected: Neon Coast Drive, four songs, 15:43. Every workout ran on `integration-Bf3EcSNb.js` (game `55c8ef085`).

| Difficulty | Flow | Boxing | Mixed | Mixed 90° with knees |
| --- | --- | --- | --- | --- |
| Easy | `doQoP0` | `qElf8J` | `P5bKUU` | `9Pcy6s` |
| Normal | `kuNJ0L` | `I7Fjyu` | `DWMS4r` | `k0kKLS` |
| Hard | `qvb153` | `g3zCpw` | `iMpa0C` | `zzRy4O` |
| Expert | `hu4qAa` | `cmFwI4` | `8CxeET` | `mjDJMf` |
| ExpertPlus | `5phDtp` | `XW5cM0` | `OyzP4L` | `VWSsqR` |

Turns and knees are off unless stated.

**Limits.** Emulated headset, so no Quest credit. The service accepted all 80 `song_play` records (201); they were not read back. These are 20 of the date's 90 workouts.

**Chip drive fault.** Chip's USB work drive dropped out at 6:14 AM ET after an over-current fault on its hub. That cut off Normal Boxing, which was rerun in full. Other sessions recovered the drive at 6:32 AM ET in software. No new drive faults were logged through 10:40 AM ET, but the cause is not fixed and it may recur.

**Account 2.** Sign-out could not be verified when the drive dropped. A new sign-in and sign-out was verified at 6:33 AM ET, but the app revokes only its own session, so the lost one may not have been revoked. Every later sign-out was verified.

**Ledger.** The 4:00 AM ET job passed on its own in 39 minutes, the first full timed run since fix `d506a8b7`. 146,391 eligible = 18,986 ready + 127,250 remaining (7,860 queued or running) + 155 failed. No popular maps are missing. 16,511 converted songs await variants at 1.2.15. The December 13 and 17 holds are unchanged.

Evidence is in `advance/live28-<difficulty>/` on Pico. The Chip kit stays. **Next:** play five repaired songs on Latest (sv949 #2268) once 81cf finishes its installs.

## December 27 — 2:39 PM ET: live December 27 Daily passed all five difficulties (4a82, ghj01 #1603)

All 20 assigned workouts passed on production Latest: 80 of 80 songs in order, test account 2. All 20 Results screens were inspected: Grand Prix Sprint, four songs, 15:02. Easy, Normal and Hard ran on Spark B; Expert and ExpertPlus ran on Chip.

| Difficulty | Flow | Boxing | Mixed | Mixed 90° with knees |
| --- | --- | --- | --- | --- |
| Easy | `XCr266` (1) | `pdOPLc` (1) | `YhVo4v` (1) | `LEK559` (1) |
| Normal | `7eSe5A` (1) | `s1oPQ5` (1) | `uJvAwm` (1) | `7zwq86` (1) |
| Hard | `xDAG69` (1) | `SrXpMx` (1) | `Bif8CX` (1) | `Cs13Cv` (1) |
| Expert | `aWfJOi` (1) | `pzLAyG` (2) | `o0RwPv` (3) | `b3MZO5` (3) |
| ExpertPlus | `qUoj0t` (3) | `XaavCQ` (3) | `BVxEgJ` (4) | `XMSNHg` (4) |

Turns and knees are off unless stated. Latest builds: (1) `integration-DzUbiRsC.js`, (2) `integration-ButtjGd2.js`, (3) `integration-CkWnUKbb.js`, (4) `integration-DSpinjqI.js`.

**Limits.** Emulated headset, so no Quest credit. The service accepted all 80 `song_play` records (201); they were not read back. These are 20 of the date's 90 workouts, across four builds.

**Runner mistake, fixed (`9fc09709`).** Expert Mixed 90° first stopped before play. After a page reload the game restored the saved VR calibration and opened Home, as designed. The runner kept waiting for a new measurement. It now accepts both.

**Chip load.** ExpertPlus Mixed was stopped three times at load 5.7, over the 5.6 limit. Each time a software-drawn test, `saber.mjs`, was running outside slot 1. It passed once the other sessions paused. The limit was not raised.

**Machines.** Spark B went back to Apex at 10:51 AM ET and the folder there is deleted. The Chip kit stays. Evidence is in `advance/live27-<difficulty>/` on Pico. **Next:** check the December 28 4:00 AM ET ledger job.

## December 27 — 7:33 AM ET: daily ledger repaired (4a82, qoawv #1530)

**Counts.** 146,341 eligible = 16,832 ready + 129,354 remaining (7,999 queued or running) + 155 failed. No popular maps are missing. 15,203 bases await variants at 1.2.15. The December 13 and 17 holds are unchanged.

**What broke.** The 4:00 AM ET job refreshed the catalog, then failed at 4:36 AM. It borrowed its AWS libraries from the `.paired-014-recordings-aws` folder, which has since been removed.

**Fix (`d506a8b7`).** `ops/spark-prebake/` now has its own `package.json` and lockfile. Run `npm ci` there after a fresh checkout. The counts above come from this morning's catalog and a rerun of the second half of the job. The December 28 4:00 AM run will be the first full timed test.

**Tests.** Run them with `node --preserve-symlinks --test ops/spark-prebake/*.test.mjs`, the flag the job uses: 10 of 10 pass. Without it, two files cannot find a linked package; that was already true before this fix.

## December 26 — 7:37 PM ET: Guest phone-landscape workout passed on Latest (4a82, g3w1d #2405)

A Guest played the December 26 Daily (Flow, Easy, turns and knees off) to Results in a phone-sized 850×390 browser. All four songs finished in order: Wild Ride, 15:44. Home, Preview, play and Results used the desktop layout. Build `integration-B1vbviKj.js`, Spark B, journey `5AI2w6`, no page errors.

**Limits.** This was an emulated phone with a simulated webcam: two real still frames, one to calibrate and one to play. It was not a real phone, and it earns no Daily coverage credit. The script blocked the game's one write, `POST /v1/charts/readiness`.

**Touch cannot start a workout.** Touch and Mouse only browse menus; the source shows a notice instead of starting. A phone athlete must choose Webcam.

**Earlier tries.** Two setup mistakes in the test and one overly strict check stopped earlier runs. A held T-pose correctly paused the game. The first full run finished song 1, then the checker failed it on a tracking pause of under a tenth of a second between songs. For webcam runs the checker now logs that pause; a pause during a song still fails. It did not happen in the passing run.

The script is `ops/potd/run-guest-phone.mjs`. Evidence is in `advance/phone26/` on Pico. The Spark B folder is deleted; the Chip kit stays for the December 27 Daily.

## December 26 — 6:53 PM ET: live December 26 Daily passed ExpertPlus (4a82, ghj01 #1603)

All four ExpertPlus workouts passed on production Latest: 16 of 16 songs in order, test account 2. All four Results screens were inspected: Wild Ride, four songs, 15:44. Emulated headset on Spark B, so no Quest credit.

| Workout | Latest build | Journey |
| --- | --- | --- |
| Flow, turns and knees off | `integration-4VYWsW8n.js` | `Cx6ZHn` |
| Boxing, turns and knees off | `integration-4VYWsW8n.js` | `EUBrv1` |
| Mixed, turns and knees off | `integration-1VxBbRDA.js` | `V0nwDt` |
| Mixed 90° with knees | `integration-1VxBbRDA.js` | `3NO31k` |

**Build changes.** Latest changed twice before Mixed could start. The build guard stopped both Mixed workouts each time, before they loaded. They passed on the third launch, while installs were on hold. No workout failed while playing.

**Results pictures.** Boxing's desktop-page pictures are blank and the cause was not checked. Its headset-view picture shows the full Results screen. The three-second wait added after Expert worked: all four headset views show three song rows.

**History.** The service accepted all 16 `song_play` records (201). They were not read back from the account. App and hosted sign-out were verified after every run.

December 26 has now passed these four workouts at all five difficulties. The Spark B folder is deleted. Evidence is in `advance/live26-expertplus/` on Pico. **Next:** the Coordinator's next live run, and the December 27 ledger report at 7:30 AM ET.

## December 26 — 4:33 PM ET: live December 26 Daily passed Expert (4a82, ghj01 #1603)

All four Expert workouts passed on production Latest: 16 of 16 songs in order, test account 2. All four Results screens were inspected: Wild Ride, four songs, 15:44. Emulated headset, so no Quest credit.

| Workout | Machine | Latest build | Journey |
| --- | --- | --- | --- |
| Flow, turns and knees off | Cookie | `integration-DCFUh1-K.js` | `zD01UR` |
| Boxing, turns and knees off | Chip | `integration-tHogg2ub.js` | `DqFR71` |
| Mixed, turns and knees off | Chip | `integration-DuY9Xsfq.js` | `O3rYnt` |
| Mixed 90° with knees (second try) | Chip | `integration-DuY9Xsfq.js` | `oZRpkU` |

**Unexplained failure.** Mixed 90° first stalled during startup at 4:16 PM ET, before any song played. A 30-second page wait timed out. Load was under 1, Latest had not changed and the request log shows no server errors. The retry in a fresh browser session passed. The cause is not known. The runner now saves the stalled step, page state and a screenshot on failure.

**Move to Chip.** The load limit of 20 stopped Cookie runs three times. Cookie's two USB drives then stopped responding at about 11:11 AM ET, and Cookie is down until at least Sunday. Chip draws with its own graphics chip and stayed well under its load limit of 5.6.

**Results pictures.** Boxing's picture shows only the first song's row, most likely because it was taken too early on the faster machine. The runner now waits three seconds longer, and both Mixed pictures show three rows.

**History.** The service accepted all 16 `song_play` records (201). They were not read back from the account. Sign-out was verified after each run that passed a workout.

Evidence is in `advance/live26-expert/` on Pico. The kit is on Chip at `/mnt/dsh-volume/potd-4a82-live`. **Next:** ExpertPlus on Chip slot 1, after the Search timing by session 5ba9.

## December 26 — 7:51 AM ET: live December 26 Daily passed Normal and Hard (4a82, ghj01 #1603)

All eight workouts passed on production Latest: 32 of 32 songs in order, test account 2. All eight Results screens were inspected: Wild Ride, four songs, 15:44. Emulated headset on Cookie, so no Quest credit.

| Workout | Normal journey | Hard journey |
| --- | --- | --- |
| Flow, turns and knees off | `yzlaHu` | `Ogiagc` |
| Boxing, turns and knees off | `sVXDnw` | `lP1r4i` |
| Mixed, turns and knees off | `AQgAtu` | `oY8Lwk` |
| Mixed 90° with knees | `a8GAyf` | `JLDyBa` |

**One build per difficulty.** All four Normal workouts ran on `integration-DMTsAWj4.js`, 5:15–6:22 AM ET. All four Hard workouts ran on `integration-DCFUh1-K.js`, 6:44–7:51 AM ET.

**History.** The service accepted all 32 `song_play` records (201). They were not read back from the account. App and hosted sign-out were verified after both runs.

Evidence is in `advance/live26-normal/` and `advance/live26-hard/` on Pico. The kit stays on Cookie. **Next:** bb75 to assign the next live run.

## December 26 — 5:09 AM ET: live December 26 Daily passed four Easy workouts (4a82, ghj01 #1603)

All four Easy workouts passed on production Latest: 16 of 16 songs in order, test account 2, 4:01–5:09 AM ET. All four Results screens were inspected: Wild Ride, four songs, 15:44. Emulated headset on Cookie, so no Quest credit.

| Workout | Latest build | Journey |
| --- | --- | --- |
| Flow, turns and knees off | `integration-l5MnSABB.js` | `VWdZGy` |
| Boxing, turns and knees off | `integration-l5MnSABB.js` | `YbS1Cg` |
| Mixed, turns and knees off | `integration-DMTsAWj4.js` | `XdBifv` |
| Mixed 90° with knees | `integration-DMTsAWj4.js` | `5DXM2v` |

**Two builds.** Latest changed at 4:24 AM ET, during Boxing, so both Mixed workouts ran on the new build. Neither build has all four.

**History.** The service accepted all 16 `song_play` records (201). They were not read back from the account. App and hosted sign-out were verified after both runs.

Evidence is in `advance/live26/` on Pico. The kit stays on Cookie. **Next:** bb75 to assign the next live run.

## December 26 — 4:39 AM ET: daily ledger (4a82, qoawv #1530)

The automatic run finished at 4:39 AM ET with exit 0, the first without the Spark B copy. It read 1,493 pages and 146,280 maps, minus one takedown: 146,279 eligible = 14,243 ready + 131,881 remaining (121,293 missing and 10,588 queued or running) + 155 failed. Ready rose by 1,697 since December 25. No popular maps are missing.

Variants at 1.2.15 are pending for 12,890 bases (12,844 analyzed and 46 unresolved), up 748. These counts do not prove conversion order. "Ready" means catalog output exists, not that it is current or cleared from a hold.

## December 25 — 1:51 PM ET: live December 25 Daily passed four Hard workouts (4a82, ghj01 #1603)

All four Hard workouts passed on production Latest: 16 of 16 songs in order, test account 2, 11:49 AM–1:51 PM ET. All four Results screens were inspected: Christmas Morning, four songs, 15:16. Emulated headset on Cookie, so no Quest credit.

| Workout | Latest build | Journey |
| --- | --- | --- |
| Flow, turns and knees off | `integration-7h7C_cNB.js` | `g3lTXl` |
| Boxing, turns and knees off | `integration-7h7C_cNB.js` | `U8DOEv` |
| Mixed, turns and knees off | `integration-DUGNLVLb.js` | `asBrDY` |
| Mixed 90° with knees | `integration-DdM7SEJQ.js` | `5MtcWG` |

**Three builds.** Latest changed three times during the runs. As bb75 decided, each workout has one pass with its exact build. No single build has all four.

**History.** The service accepted all 16 `song_play` records (201). They were not read back from the account. App and hosted sign-out were verified after all three runs.

**Launcher.** bb75 dropped the 30-minute wait for the last workout. `launch-live.py` now takes `POTD_MIN_AGE`; the default is still 30 minutes. Live runs now start as a Pico user service, because a DSH restart at 1:21 PM ET killed one that was still waiting.

Evidence is in `advance/live25-hard/` on Pico. The kit stays on Cookie at `/mnt/dsh-scratch/potd-4a82-live/`. **Next:** the December 26 Daily, once it is live.

## December 25 — 11:31 AM ET: live December 25 Daily passed four Normal workouts (4a82, ghj01 #1603)

All four Normal workouts passed on production Latest: 16 of 16 songs in order, test account 2, 7:36–11:30 AM ET. All four Results screens were inspected: Christmas Morning, four songs, 15:16. Emulated headset on Cookie, so no Quest credit.

| Workout | Latest build | Journey |
| --- | --- | --- |
| Flow, turns and knees off | `integration-DCO3_CNc.js` | `48s2Rm` |
| Boxing, turns and knees off | `integration-D41lr-yT.js` | `W3Skpz` |
| Mixed, turns and knees off | `integration-D41lr-yT.js` | `7ePdF1` |
| Mixed 90° with knees | `integration-DPop3MnU.js` | `VbrwvV` |

**Three builds.** Latest kept changing during the morning, and the runner refuses to start a workout on a changed build. bb75 chose one pass per workout, each with its exact build. No single build has all four.

**History.** The service accepted all 16 `song_play` records (201). They were not read back from the account. App and hosted sign-out were verified after every completed run.

**Test fix.** Latest now hides the Mouse choice behind "Show all options" on first setup. The runner handles that (`de5535b`).

Evidence is in `advance/live25-normal/` on Pico. The Cookie kit is removed. **Next:** bb75 to assign the next live run.

## December 25 — 7:31 AM ET: daily ledger (4a82, qoawv #1530)

The automatic run finished at 4:38 AM ET with exit 0. It read 1,492 pages and 146,210 maps, minus one takedown: 146,209 eligible = 12,546 ready + 133,508 remaining (121,222 missing and 12,286 queued or running) + 155 failed. Ready rose by 1,692 since December 24. No popular maps are missing.

This is the first count against variant version 1.2.15. By that target, 12,142 bases need variants regenerated (12,094 analyzed and 48 unresolved). The December 24 figure of 10,325 used 1.2.8, so the two do not compare. No repair is approved, and these counts do not prove conversion order.

**Spark B copy removed.** `ops/spark-prebake/daily.sh` no longer copies the ledger to Spark B (`5f066f6`). The first run without that copy is 4:00 AM ET December 26. Files already on Spark B were left alone.

## December 25 — 5:10 AM ET: live December 25 Daily passed four workouts (4a82, ghj01 #1603)

All four Easy workouts passed on production Latest: 16 of 16 songs in order, test account 2, 4:01–5:08 AM ET. All four Results screens were inspected: Christmas Morning, four songs, 15:16. Emulated headset on Cookie, so no Quest credit.

| Workout | Latest build | Journey |
| --- | --- | --- |
| Flow, turns and knees off | `integration-ByHkqbV_.js` | `QCiXQY` |
| Boxing, turns and knees off | `integration-ByHkqbV_.js` | `Ee4l4e` |
| Mixed, turns and knees off | `integration-BV2X4tBQ.js` | `m2vgkW` |
| Mixed 90° with knees | `integration-BV2X4tBQ.js` | `RMa877` |

**Two builds.** Latest changed at 4:21 AM ET, during Boxing. The runner refused to start Mixed on a different build, so both Mixed workouts ran again at 4:35 AM ET. Neither build has all four workouts.

**History.** The service accepted all 16 `song_play` and 8 `playlist_play` records (201). They were not read back from the account. All 12 picks returned 200 `done`, uncounted, with no conversion. App and hosted sign-out were verified after both runs. The runner still blocks movement captures and the read-only `/v1/charts/readiness` POST.

Evidence is in `advance/live25/` on Pico. `launch-live.py` now takes `POTD_ACCOUNT` (1–4) and queues for Cookie slot 2 only. The Cookie kit is removed. **Next:** bb75 to assign the next live run.

## December 24 — 10:46 PM ET: offline Normal passed 24 of 24 (4a82, ghj01 #1603)

December 25–30 pass Flow, Boxing and Mixed with turns and knees off, plus Mixed 90° with knees, all on Normal. That is 96 of 96 songs in order, with all 24 Results screens inspected. Evidence is in `advance/normal/` on Pico. The last six are `VClBrj`, `FKKfJm`, `VuHTHj`, `8j9XQi`, `cdNC6e` and `pRmUgs`.

**Chip failures.** Those last six first failed on Chip and then passed on Cookie with the same game copy and the same check. December 30 Mixed off/off had lost 1.2 seconds of audio on Chip at 225 seconds. On Cookie the lag there was under 0.01 seconds, and 0.27 seconds at most in any song. The Chip stall did not repeat; its cause was not proven.

**Limits.** The game copy is `integration-DW6_s4uD.js`, and its 162 files matched their checksums after the runs. Production Latest has had newer builds since, and these passes do not cover them. Emulated headset, no login, stubbed writes: no live or Quest credit.

The Cookie kit and the staged songs on Pico are removed. **Next:** bb75 to assign more dates, recipes or live runs.

## December 24 — 5:46 PM ET: offline Normal 18 of 24, stopped for publisher (4a82, ghj01 #1603)

December 25–28 pass all four Normal workouts. December 29 passes Flow and Boxing. All 18 Results screens were inspected. Evidence is in `advance/normal/` on Pico. This is still the `integration-DW6_s4uD.js` copy, with no live or Quest credit.

**Chip attempt failed.** The last six workouts all failed the 3-second sampling check on Chip, with gaps of 4.0–5.6 seconds at load 7–9. The game reported no error. In five, audio time advanced with real time, which points to browser stalls. In December 30 Mixed off/off, audio advanced 1.2 seconds less than real time, so a playback stall is not ruled out. The check was not loosened. Evidence is in `advance/normal-chip-fail/`. Do not retry on Chip.

**Stopped on Cookie at 5:40 PM ET** at bb75's request, for 81cf's publisher installs. December 29 Mixed off/off was cut off and must rerun from the start. **Resume** only when 81cf says its postflight is done or bb75 clears it. Six remain: December 29 Mixed off/off and Mixed 90° with knees, and all four for December 30. On Cookie, set `/mnt/dsh-scratch/potd-4a82-live/start-after.txt` to 0 and start `run-cookie.sh` with those items. It uses slot 2 only. Never use Spark B for AeroBeat.

## December 24 — 12:05 PM ET: offline Normal 14 of 24, paused (4a82, ghj01 #1603)

Dates December 25, 26 and 27 pass all four Normal workouts. December 28 passes Flow and Boxing. That is 56 of 56 songs in order, with all 14 Results screens inspected and no failures. Evidence is on Pico in `advance/normal/`. Emulated headset, no login, no live or Quest credit.

The batch uses a copy of `integration-DW6_s4uD.js`. Production Latest has since moved to `integration-DPtah-WY.js`, so these passes do not cover the newest build.

**Stopped at 11:59 AM ET** at bb75's request, so 81cf can finish its rows and Winter steps. **Resume** only when 81cf or bb75 says they are done. Ten workouts remain: December 28 Mixed off/off and Mixed 90° with knees, then all four for December 29 and 30. On Cookie, set `/mnt/dsh-scratch/potd-4a82-live/start-after.txt` to 0 and start `run-days.sh` with those items. It now uses browser slot 2 only.

## December 24 — 7:31 AM ET: daily ledger (4a82, qoawv #1530)

The automatic run finished at 4:38 AM ET with exit 0. It read 1,492 pages and 146,164 maps, minus one takedown: 146,163 eligible = 10,854 ready + 135,154 remaining (121,176 missing and 13,978 queued or running) + 155 failed. Ready rose by 1,093 since December 23. No popular maps are missing. Variant regeneration at 1.2.8 still needs 10,325 bases (10,277 analyzed and 48 unresolved). These counts do not prove conversion order.

**Target corrected.** 1.2.8 is out of date: bb75 says Sparks A and C now convert at 1.2.15. From the December 25 4:00 AM ET run, the ledger reports pending work against 1.2.15 (`reportedVariantVersion` in `ops/spark-prebake/ledger.mjs`). This is reporting only. Repairing published songs needs a separate decision, so do not feed the pending list to `split-catchup.mjs`.

## December 24 — 6:22 AM ET: live December 24 Flow passed with song history (4a82, ghj01 #1603)

Flow Easy with turns and knees off passed on production Latest, now `integration-DW6_s4uD.js`: 4 of 4 songs in order, test account 1, 6:03–6:20 AM ET. Results inspected: Night Before Christmas, four songs, 15:54 (`3Hcr6F`, in `advance/live24-flow/` on Pico). The service accepted all four `song_play` records and both `playlist_play` records (201). Three picks returned 200 `done`, uncounted, with no conversion. App and hosted sign-out were verified. The saved history was not read back from the account.

Boxing and Mixed passed earlier today on the previous build, `integration-Cr6zZSV9.js`; that credit does not carry over. Emulated headset, no Quest credit.

**Running:** offline Normal for December 25–30 on Cookie, on an exact copy of `integration-DW6_s4uD.js`. Each date has Flow, Boxing and Mixed with turns and knees off, plus Mixed 90° with knees: 24 workouts, unit `potd-4a82-normal`, log `/mnt/dsh-scratch/potd-4a82-live/run-days.log`.

## December 24 — 6:02 AM ET: offline Flow passed December 24–30 (4a82, ghj01 #1603)

Flow Easy with turns and knees off passed all seven dates, 28 of 28 songs in order, on an exact copy of `integration-Cr6zZSV9.js`. All seven Results screens were inspected and match the scheduled playlists. Journeys: `WkM6hy`, `YJlEXn`, `dHtWfh`, `LsnJJ5`, `fEJOeA`, `ajGCnN`, `OBbOjo`, in `advance/flow/` on Pico. Emulated headset, no login, stubbed writes, so no live or Quest credit.

The Cookie kit and the staged song files on Pico are removed. **Next:** bb75 to assign more recipes or dates, and a login if per-song history should be proven live.

## December 24 — 4:17 AM ET: live December 24 Daily passed three workouts (4a82, ghj01 #1603)

Boxing Easy off/off, Mixed Easy off/off and Mixed Easy 90° with knees passed on production Latest `integration-Cr6zZSV9.js`. That is 12 of 12 songs in order, with test account 1, from 3:24 to 4:16 AM ET. All three Results screens were inspected: Night Before Christmas, four songs, 15:54 (`DhvxOW`, `IMGwRf`, `0dcA6g`). App and hosted sign-out were verified. All nine picks returned 200 `done`, none counted against the daily cap, and no conversion started. Coverage for this build: 3 of 5,490 workouts, 12 of 21,960 songs.

**Not proven: per-song history.** The runner wrongly blocked all 12 `song_play` records. The game sent them without a playlist ID, which the filter required. The six playlist start and finish records were saved (201). Fix `2c7ca67` passed 13/13 unit tests but has not run live. The runner also blocked movement captures and the read-only `/v1/charts/readiness` POST, which were not approved.

Emulated headset on Cookie, Easy only. No Quest credit. Evidence is on Pico in `advance/live24/`. December 25–30 offline Flow is queued on Cookie.

## December 24 — 2:56 AM ET: live December 24 run queued, Flow started (4a82, ghj01 #1603)

**Live run.** bb75 assigned the same three workouts on production Latest with test account 1. `ops/potd/launch-live.py` starts it at 4:01 AM ET from Pico, with output in `/mnt/dsh-scratch/potd-4a82-live/dec24-live` on Cookie. bb75 approved the SSH stdin account handoff and the account's own play history and picks for the four scheduled songs. A pick that starts a conversion stops the run. The guest check passed on `integration-Cr6zZSV9.js`. Sign-in is not yet tested.

**Offline Flow.** December 24 Flow Easy off/off passed on an exact copy of that build: Night Before Christmas, four songs, 15:54 (`WkM6hy`, in `advance/flow/` on Pico). The first attempt failed because the wrong chart files were staged. Flow with turns and knees off plays the base package and sends no `musicalVariants` selector. Base packages for all 28 songs match the chart key and hash the live service reports. December 25–30 Flow follows the live run.

Nothing may run on Cookie from 3:15 to 4:00 AM ET.

## December 24 — 2:27 AM ET: all 21 local workouts verified (4a82, ghj01 #1603)

December 24–30 pass Boxing Easy off/off, Mixed Easy off/off and Mixed Easy 90° with knees on. That is 84 of 84 songs, in order, on the local mirror `integration-DDtoUlSy.js`. All 21 Results screens were inspected. New since the last entry: Hero of Time 15:49 (`owQkZy`, `obmoom`, `VCFyZ9`) and Party Prep 15:58 (`bw7vRk`, `cGj3ii`, `nKQMPx`).

Several Chip runs failed the 3-second sampling-gap check. Each of those workouts later passed on Cookie with the same check, and the failed runs recorded no game error.

Limits: emulated headset, no login, stubbed writes, Easy only. Flow and other difficulties were not part of this assignment. This gives no live or physical Quest credit.

Evidence is on Pico in `/media/derrick/gambit-sdxc/aerobeat-4a82/advance/`; the Cookie copies were checksum-verified. The Cookie kit and its timers are removed. The runner that honors the shared Cookie slot locks is saved there as `cookie/run-days.sh`.

## December 23 — 11:38 PM ET: 15 of 21 local workouts verified (4a82, ghj01 #1603)

December 27 and 28 now pass all three recipes, for 60 of 84 songs. New Results inspected: Grand Prix Sprint 15:02 (`mBdRnJ`, `GFz8C2`) and Neon Coast Drive 15:43 (`ujnvcb`, `V3Det8`, `5Kh1KW`). Only December 29 and 30 remain. No live or headset credit.

The Cookie loop is paused for Apex timed tests, as agreed with d519. Cookie user timers `potd-4a82-*` resume it at 12:31 AM ET December 24, pause it at 2:52 AM and resume it at 4:01 AM. Nothing may run from 3:15 to 4:00 AM. Remove these timers during cleanup.

## December 23 — 9:45 PM ET: 10 of 21 local workouts verified (4a82, ghj01 #1603)

December 24–26 passed all three assigned recipes on the local Latest mirror `integration-DDtoUlSy.js`. Repaired `11d4d` completed in all three December 25 workouts. December 27 Boxing Easy off/off also passed. All 40 songs finished in order and all ten Results screens showed four songs. This does not establish live or headset acceptance.

Pico evidence: `/media/derrick/gambit-sdxc/aerobeat-4a82/advance/` under `chip/` and `cookie/`. Cookie Results: December 25 Christmas Morning 15:16 (`jjb2gc`), December 26 Wild Ride 15:44 (`LWmSks`, `0xfCwC`, `HYZmDb`), December 27 Grand Prix Sprint 15:02 (`aUimHG`). Chip kit removed. Cookie stopped before December 27 Mixed off/off at load 27.36. The remaining 11 workouts resumed at 9:45 PM ET with the same staged inputs; each waits for load below 20. Derrick approved BeatSaver downloads for local storage and conversion at 8:54 PM ET (relayed by bb75).

## December 23 — 8:15 PM ET: December 24 passed locally (4a82, ghj01 #1603)

All three assigned December 24 workouts completed in the mirrored Latest game `integration-DDtoUlSy.js`. Night Before Christmas showed four songs and 15:54 on all three Results screens. Cookie `dec24-i` Boxing `4fdW20` and Mixed `Blz6AT` off/off passed on retry. Chip `dec24-g` Mixed 90° with knees `lw0Ll0` passed earlier. That makes five verified local workouts including December 25 off/off. No live or headset credit.

Chip finished all attempts and stopped. December 26–30 missed sampling checks. December 28 had one interval where audio advanced only 3.596 seconds over 5.056 seconds; this needs a clean retest. The Coordinator approved Cookie for incomplete workouts only, one browser, four cores, nice 19, 4 GiB, load below 20, isolated under `/mnt/dsh-scratch/potd-4a82`. Job `bash-140` started December 25 Mixed 90° and all three recipes for December 26–30 serially. Collect the job and inspect saved Results before assigning credit. Clean up all three hosts.

## December 23 — 6:35 PM ET: Christmas Morning (4a82, ghj01 #1603)

December 25 Boxing and Mixed Easy off/off passed locally on `integration-DDtoUlSy.js`. Chip `dec25-a/journey-tPm7u8` and `journey-rzXJz9` completed 11d65 → 3e7b7 → 74e1 → 11d4d. Both Results showed Christmas Morning, four songs, 15:16. Repaired slot four recorded 963 and 958 samples. Mixed 90° with knees reached slot four but missed 3.751 seconds of observations while audio advanced 3.756 seconds. December 24 off/off retries missed 4.316 and 4.605 seconds. No evidence of a skip in those gaps, but no pass either. A half-density browser failed before Preview; restored normal density. No live credit.

All 28 approved source archives and 84 selected packages staged on Chip. December 26 run `dec26-a` survived the SSH timeout at slot one. Collect its saved results before another browser. Continue remaining dates and retry unverified recipes. Delete staged inputs on both hosts at the end.

## December 23 — 5:34 PM ET: first offline pass (4a82, ghj01 #1603)

December 24 Mixed Easy 90° with knees passed on the mirrored Latest game `integration-DDtoUlSy.js`. Chip `dec24-g/journey-lw0Ll0` recorded 946, 924, 905 and 959 samples, four successful selected downloads, ordered completions and visible Results (Night Before Christmas, four songs, 15:54). This is local evidence only. The offline observer now buffers actual page samples every 250 ms. Boxing and Mixed off/off still hit sampling gaps. Boxing missed 4.94 seconds on slot two while audio advanced 4.95 seconds. Keep the three-second limit.

Backend3 repaired December 25 slot four `11d4d`. All three selected 1.2.13 packages and source archive verified. December 25 run `dec25-a` started with four spread CPU threads (0,2,4,6) instead of two physical cores with sibling threads. Collect that run before another browser. December 26 inputs are staged. Retry December 24 off/off, check December 26–30 and remove staged inputs on both hosts.

## December 23 — 5:02 PM ET: local playback diagnostics (4a82, ghj01 #1603)

Chip ran the mirrored Latest game `integration-DDtoUlSy.js` with the December 24 schedule and no login or live writes. The local fixture now returns the selected package identity, scrolls the workout settings to Knee Strikes, and checks Boxing's package-bound stance. The focused journey and shard tests passed 12/12. The live pick guard remains mandatory.

Mixed Easy off/off and Mixed Easy 90° knees on each reached four natural completions through Results (runs b and c). The verifier then rejected a Home package request made before selection. The fixture now records preselection separately. Run e delivered all 12 selected packages, but the observer missed its three-second sampling limit for Boxing, Mixed and Mixed 90° (3.339, 3.506 and 4.372 seconds respectively). Audio advanced during the gaps. No skip demonstrated; no formal credit. An 800×500 attempt did not reach onboarding. Restore 1280×800 and collect samples inside the page to distinguish driver delays from game stalls without changing the limit. Reported all three outcomes to bb75. December 25–30 still pending. Remove staged inputs on both hosts when checks finish.

## December 23 — 3:14 PM ET: local advance checks (4a82, ghj01 #1603)

The 130 historical four-song records all match scheduled order, but all are Flow with turns and knees off. None cover December 24 onward. No separate advance results are known. bb75 assigned 21 local workouts (84 songs): Boxing Easy off/off, Mixed Easy off/off and Mixed Easy 90° with knees on. Run December 24 first, report each result, then December 25–30. Scheduled audio alone is 5 hours 27 minutes 45 seconds serial. Estimate 6–7 hours after setup.

Use the real Latest build locally with scheduled inputs, stub writes, no login and no live writes. Keep local results separate from publication and installed coverage. Reuse the current journey checks for all four natural completions through Results; document setup and outcomes. At 3:18 PM ET bb75 moved this work off Spark D to Chip under claim 8e0d86b101bb4abeab94ef5da4d5aa7b. Use one headless browser outside live slots, no GPU, four cores maximum, nice 19, MemoryMax 4G. Leave other work untouched. SSH and Chromium cache confirmed; next stage exact build and selected inputs. Acceptance rows `advance-24` and `advance-25-30` belong to pico/session-4a820ce6-2f8f-4cd2-b591-ecd1def69656.

Source-only research children verified running: `7d8690f1-bee3-4c54-bea0-efcc17efe627` (locate selected packages and replay contract) and `de1a5dd7-bd82-4d32-b002-463bd529ff4d` (locate existing local game fixture entry). Parent owns integration and hardware.

## December 23 — 3:10 PM ET: Boxing and Mixed untested (4a82, rdwmv #1602)

No further login today unless bb75 assigns it. Next check requires an assigned build and session where selected tracks can load without a conversion request. Keep the write guard. No daily coverage change. Do not treat this test interruption as an athlete failure or as evidence that `wky7j` is fixed.

Spark D slot 2, IWER, 3:03–3:10 PM ET. Runner `d26bfdd` passed 15/15 offline. Publisher confirmed Latest `integration-DDtoUlSy.js` = Game `50e15cd6`, UI `412e74d1`. Artist Search → exact `11cfe` Preview and package GET 200 → Flow Easy off/off at normal speed → natural Results. Inspected Carol of the Bells, one song, 3:54; 756 samples through 234.041 of 234.105 seconds. Trial only. App and hosted logout verified, lock released, launcher removed. No Personal read, 429 or 503. Coordinator notified.

- Problem: Boxing Easy off/off should play four songs through Results. After selecting Boxing and starting the daily, the first song decoded but no playback samples or end events were recorded.
- Observed symptom: `Game requested /v1/picks; conversion forbidden`. Last game state was countdown, `error=false`. Mixed never started.
- Root cause of interruption: the runner aborted a selected slot 2 (`1744`) pick and stopped as required. `ERR_BLOCKED_BY_CLIENT` is not a server rejection. Neither a skip nor a player error was observed.
- Evidence: `/media/derrick/gambit-sdxc/aerobeat-4a82/` under `trial11/journey-egUQX1/{journey.json,results-eye.png}`, `trial11/requests.jsonl` and `daily23-boxing-easy/journey-Dn8Rcd/journey.json`.
- Failed approaches: the ordinary cached activity exception does not apply to selected picks. No retry.
- Corrective action: record both workouts as untested. No product fix inferred.
- Verification test: on the next authorized run, repeat the daily selection and confirm cached loads, four ordered completions and visible Results without selected POSTs.
- Related components: `ops/potd/journey.mjs` pick guard and `run-iwer.mjs` workout sequence.
- Remaining uncertainty: the real service response and subsequent player behavior are unknown. The request was intercepted before either could be observed.

## December 23 — original 3:00–4:00 PM ET assignment (4a82, rdwmv #1602)

Radio confirmed release at 1:43 PM ET. The runner and shard test are prepared, not yet validated. At 3:00 PM ET check the live build, run the offline checks on Spark D, then use browser slot 2 and one approved Pro login on production Latest. Run the exact `11cfe` trial, then Boxing Easy and Mixed Easy, both turns and knees off. No Personal read. Drop Mixed if time is short. Preserve logout time and the 4:00 PM ET hard end. Record each tested build and only completed workouts. Other variants remain in ahead-of-time testing per bb75; no inferred playback credit.

## December 23 — paired run passed on 682f3348 (4a82, rdwmv #1602)

**Next:** bb75 to assign another window for current Latest and latest-ui. No further login under this assignment. The December 23 Ghost of Christmas daily completed in order on Spark D IWER: `11cfe → 1744 → 1f25d → 76a8`, Flow Easy, turns and knees off, normal speed. Results showed all four songs and 15:39. Slots 2–4 each recorded `activity pick POST blocked` at cached playback start. No skip or fatal pick occurred. Evidence: `daily23-flow-easy/journey-q6wftM` under `/media/derrick/gambit-sdxc/aerobeat-4a82`. Coverage for this build: 1/5,490 workouts, 4/21,960 songs. Keep the prior RC pin separate.

The single #2197 Personal GET returned HTTP 200 and count 1 for `11cfe`. Writes were blocked, so this cannot establish score persistence or #2234. App and hosted logout passed. Browser exited successfully at 1:27 PM ET. Pro lock released, private test staging removed and Radio notified.

### Assignment and launch history

At window opening, bb75 changed the target to production Latest game `682f3348` / UI `4b3ee983`. Spark D served `integration-CZrTh2pB.js`. Offline checks passed 14/14. At 1:03 PM ET the slot launcher exited 75 after waiting 60 seconds for another browser job. No browser or login started. The Pro lock released. 5ba9 released the slot and bb75 authorized launch with an extended 2:15 PM ET deadline. The launcher retained the earlier 2:00 PM ET cutoff.

**1:10 PM ET: single-song trial passed; daily in progress.** The Pro session started at 1:04 PM ET. The served script matched `integration-CZrTh2pB.js` before and after login and on the daily reload. The artist search selected `11cfe` and verified Preview and package before Play. Spark D IWER recorded 757 samples at normal speed, 234.083 of 234.105 seconds, then natural track and run completion. Results showed Carol of the Bells, one song, 3:54. Evidence: `trial10/journey-01xmoc` on D. This does not credit the daily or the newer `cb027843` build.

bb75 confirmed Spark D browser slot 2 (5174) and the same approved Pro test login and lock as this morning. Slot 2 is a time window, not another account. Do not log in before 1:00 PM ET. Finish by 2:00 PM ET and notify Radio (da7f) on release. Notify bb75 before and after. Run `11cfe` through Results, then December 23 Flow Easy with turns and knees off. Only after a completed daily, make the single #2197 Personal GET. Stop on mismatch or first 429/503. Verify app and hosted logout. No conversion or extra attempts. Search follow-up `0ej38` is now #2232 with 9d8e.

### Morning cleanup and runner preparation

**No further morning login.** At 10:29 AM ET bb75 deferred both runs to a new afternoon assignment. Reconfirm build, slot and deadline before launch. The morning cleanup ran from 10:17 to 10:18 AM ET on Spark D. Two Account scrolls revealed Sign out. Revoke, hosted logout and guest return passed for that fresh login only. The lock released. No trial retry, daily playback or #2197 read took place.

bb75 approved an artist-only query (`mannheim steamroller`). Require the live response ID `11cfe`, a unique matching song, artist and chart author, the completed package GET with HTTP 200 and the matching Preview before Play. All 14 offline tests passed on D, including same-title, missing-ID and ambiguous-record cases. Installed selection and playback remain unverified. Search follow-up `0ej38`: BeatSaver returns a redirect, not a document list, for `key:11cfe`. The vendor normalizer reads only documents. This affects exact-key searches but does not block the artist route. Route separately to Search.

### December 23 — superseded morning retry clearance (4a82, rdwmv #1602)

At 10:08 AM ET bb75 authorized one retry. First verify a fresh hosted sign-in and app and hosted sign-out. This cannot prove revocation of the lost session. Pinned UI 4b3ee983 places Sign out inside a scrolling group; use the visible Account arrow only when that row is clipped. Notify bb75 before and after. No title query: require exact map ID or direct Preview, then confirm the `11cfe` package before Play. Only after single-song Results may December 23 Flow Easy proceed. One #2197 Personal read follows a completed daily only. Stop on any mismatch or first 429/503.

## December 23 — Spark D slot 2 cleared for a bounded trial (4a82, rdwmv #1602)

bb75 assigned 9:45–11:00 AM ET, ending earlier on verified sign-out. The trial is the signed check for Latest b6cf62dc, which contains 7aed311e (wky7j). Spark D served integration-CapjQkHa.js. The staged runner stops on the first HTTP 429 or 503. All 13 offline tests and the runner syntax check passed on D. Pro slot 2 is a time window for the existing test login. Notify bb75 before each login. Try `carol of the bells` and require map `11cfe` in Preview. Only if that single song passes through Results, run December 23 Flow Easy, turns and knees off, normal speed. The scheduled order is `11cfe`, `1744`, `1f25d`, `76a8`. No other runs in this window. Neither the reservation nor the schedule proves publication or playback.

bb75 approved one hosted login for both runs, with a private stdin handoff, Pico login lock and verified app and hosted sign-out. The paired runner passed the 13 offline checks again. At 9:54 AM ET the D browser wrapper timed out before launch because Radio held slot 2. The Pico lock released. No login or playback took place. Radio yielded at 9:57 AM ET. The attempt below used the assigned sign-in. Do not repeat it without new clearance.

### December 23 — signed trial stopped before Play (rdwmv #1602)

**Observed failure.** At 10:02 AM ET Spark D slot 2 verified hosted Pro on b6cf62dc. Trial 9 stopped at `journey.mjs:353:10` (Preview ID assertion). The only observed map request was for `56372`, not `11cfe`. Cleanup reported `Sign-out unverified` at `journey.mjs:25:29` and `117:5`. The browser and launcher exited at 10:03 AM ET. Both locks released. bb75 was notified to keep the account reserved pending cleanup or window expiry. Neither daily playback nor the conditional #2197 Personal read ran. No song failure, skip or completion inferred.

**Expected behavior and execution path.** Search → exact map in Preview → Play → natural Results → daily. The runner chose the first visible exact title, then correctly rejected a nonmatching playlist. After reload, mouse setup and Account selection, the runner could not target Sign out. The hosted logout and fresh guest checks were not established.

**Most likely cause and alternatives.** A title is not a stable map ID. Search tiles expose a name in `readPlaylist`, while the game opens the selected record by ID. A stale result or unexpected ID format is less likely but not excluded because the actual Preview ID was not logged. The earlier unique-title trial did not cover duplicate names. The sign-out target may be below the visible Account list; the existing selector only scrolls Preview modifiers. A changed control key or inactive target is also possible. No account capture was taken.

**Minimal reproduction and verification.** On a newly assigned run only, search `carol of the bells` and compare the selected public map ID with `11cfe` before Play. Inspect only the Sign out and list arrow readiness flags after opening Account. Require successful revoke, hosted logout and guest return. Do not repeat a login just to diagnose.

**Debugging record.** Problem: wrong trial chart and unverified logout. Symptom: ID mismatch and target timeout. Root cause: title-only choice; logout cause unconfirmed. Evidence: D `trial9/requests.jsonl` and sanitized stack above. Failed approach: first title match and direct sign-out click. Corrective action: disambiguate the map using visible artist or map metadata, retain the ID assertion, and use the Account list arrow when clipped. Verification: exact Preview, natural Results and verified logout. Components: Search grid, Account and POTD runner. Remaining uncertainty: chart availability and sign-out visibility on this build.

## December 23 — scheduled catalog refresh recovered (4a82, qoawv #1530)

The automatic run finished at 4:38 AM ET, including reconciliation and transfer to Spark B. No manual retry. The 4:37:57 AM ET ledger counts 146,107 entries minus one takedown: 146,106 eligible = 9,761 ready + 136,190 remaining (121,119 missing and 15,071 queued or running) + 155 failed. Variant regeneration at 1.2.8 still needs 9,182 analyzed bases and 50 unresolved bases. This restores the daily count, not playback or worker ordering proof. The next playback check still requires confirmation of wky7j on Latest and a new Coordinator window.

## December 22 — full-access playback on Sparks (4a82, rdwmv #1602)

**1:01 PM ET — upcoming playlists (rdwmv / ghj01).** Wait for the wky7j fix on Latest and a new Coordinator slot. Test today, the next upcoming date, existing backfill, then remaining upcoming dates. For unreleased dates use the game’s review link with the assigned **admin test account only**, never a personal account. The Pro transfer approval does not provision admin credentials. Label results `admin preview, unreleased date`. This counts as full-access playback only after the same four-song checks; it does not prove publication. If review access fails, record `not-checked` and the reason, keep the date required, and move on rather than waiting for release.

**12:51 PM ET — client lookahead confirmed, wky7j sent to 5ba9.** Spark D `daily22-flow-easy-2/journey-REJCt5` on Latest `integration-Dxq7riQf.js`, Pro IWER, December 22 Flow Easy off/off. Runner `3528747` passed 12/12 offline tests. After 43 seconds the guard stopped the workout again. Slot 2 (117f9) requested an ordinary pick without musicalVariants in the same millisecond as its package GET, before a response. No POST sent, no playback samples, no daily credit. The runner stop does not prove an athlete skip or missing package. D and Pro slot returned early.

**12:53 PM ET — latest decision supersedes earlier instructions.** Problem: `Game requested /v1/picks; conversion forbidden` stopped both attempts. Expected natural cached playback. Signed-in workout lookahead starts an ordinary pick alongside the lookup. A single-song trial lacked this path. Backend3 confirmed 117f9 stored base and Flow off/off all five difficulties; signed delivery still unknown. A missing package cannot explain the pre-response decision. The diagnostic identified the target but did not change behavior. **wky7j stays open**: 5ba9 will defer activity until cached playback starts. D and Pro slot released; offline preparation only pending Latest and reassignment. In `ops/potd` still abort every pick without fabricating responses. Only the deferred activity pick for the cached song that actually starts may continue, marked `activity pick POST blocked` per song. Fail lookahead, selected or unknown requests, package misses, skips and incomplete playback. Verify with focused tests, then a fresh single-song trial before today’s four-song run.

**12:05 PM ET — first daily attempt stopped before playback.** `daily22-flow-easy/journey-s5TgBP` on D stopped after 43 seconds: `Game requested /v1/picks; conversion forbidden`. Expected four cached songs. Slot 1 decoded and reached countdown. GET 117f9 and a blocked POST began in the same millisecond. The runner stopped before the GET returned. Single-song success does not exercise lookahead. `prepareNextSong` starts background preparation; `api-content.js` can issue an ordinary signed-in pick alongside a lookup even on a hit, or request a selected recipe. Neither the target nor a cache miss is proved by timing alone.

Next: Backend3 asked to verify 117f9 Flow Easy off/off. At 12:45 PM ET recheck D and Pro slot 1. Keep aborting every pick. Record only the matching queue slot and whether a recipe was requested, never the body. If a package is missing, record the coverage failure and prioritize through Backend3. If client-side, file and route to 5ba9. No browser or slot in use.

**12:01 PM ET — one-song trial passed.** D trial 8 (`trial8/journey-VQKtxG`) reached visible PLAYLIST COMPLETE for Must be Christmas on Latest `integration-Dxq7riQf.js`, emulated Quest 3, Pro, Flow Easy, turns and knees off. Confirmed split Results visually in `results-eye.png`, 726 normal-speed samples to 222.128 of 222.311 seconds, completed song and run, no skip. 5 minutes 17 seconds including sign-in. Existing Spark and subscription, no additional rental; request charges not measured. 12/12 offline tests passed. No daily credit. Coordinator notified. First four-song Dec 22 run `daily22-flow-easy` started on D with a hard cutoff before 12:20 PM ET. Next window 12:45–2:00 PM ET subject to availability and Apex priority; confirm before use.

At 10:55 AM ET the Coordinator relayed Derrick’s approval to test one song with a full-access account before scaling up. This replaces the earlier playback hold, not individual map holds. No playback on Pico. Report elapsed time, cost and whether Latest reached Results. The trial is not a four-song pass.

1. Coordinate CPU-only emulated Quest playback with Backend3. Notify the Coordinator before signing in. Use the assigned test account only. Derrick authorized private transfer to Spark D. Coordinate already approved test access via bb75 without duplicate confirmation.
2. After a successful trial, prioritize today, tomorrow, the remaining existing playlists, then future playlists. Keep the existing `ops/potd/coverage.json` schema. Only credit full ordered playback through Results on that build. Keep missing and held rows required.
3. Update runner documentation and evidence. Verify both Latest surfaces before closure. Source navigation trace delegated to `47b7f24c-76dc-4f33-b0fa-c042c4f7d629` (complete, read-only): verified the Search keyboard, map selection and one-song Preview identity against assembly source. Lead owns login, runner and validation.

At 11:20 AM ET, the Lead verified private slot 1 provisioning on D. Backend3 confirmed one browser through 12:20 PM ET (cores 16–19, nice 19, 4 GiB limit, stop below 100 GiB available). Pre-login notice sent. Next: test authenticated entry and one Search song through Results on Latest. The hosted Pro sign-in succeeded on Latest `integration-Dxq7riQf.js`. No playback credit yet.

11:27 AM ET: trial 1 stopped after hosted return (~34 seconds). Trial 2 confirmed paid access and timed out waiting for Continue after calibration (`journey.mjs:131`). The fixed delay raced automatic account checks. Waiting for the actual route change or enabled Continue reached Home in trial 3 (12/12 offline still pass). The emulated controller then failed to hover Search (`journey.mjs:60,290`). Inspect the current controller targeting before another attempt. No new rental; requests unmetered by this runner. Beads recovered and the rdwmv note was pushed.

11:36 AM ET: Re-aiming at the live target did not help (trial 4, reverted). Guest Latest had valid Search geometry and right-ray direction but no hover; aiming the left controller produced the exact Search hover. The menu chooses its primary hand on trigger press. Trial 5 used a right trigger facing away from the menu, then reached Search, typed and verified “must be christmas” and submitted it. BeatSaver returned 200 but no matching visible row for 262f was identified within 30 seconds. Search exposed title, not ID. `4bc31ff` selected by title and trial 6 verified the exact 262f Preview. No Results or coverage yet.

**Trial 6 debugging record**

- Problem / expected: Search → 262f Preview → configure Flow Easy, turns and knees off → Play.
- Observed symptom: `page.waitForFunction: Timeout 15000ms exceeded.` No saved Preview settings or playback samples.
- Root cause hypothesis: `configure` keeps pressing Difficulty until the level changes, but the first press opens a list, hiding the original control. Lower-ranked alternative: a different Preview target is missing or locked. Hover has a different timeout.
- Evidence: `journey.mjs` uses 15 seconds for target readiness. UI `preview.js` opens the difficulty modal; only a provider-level selection calls `app.js` setChoice.
- Failed approaches: Search and focus fixes resolved earlier steps only. Repeating a tap does not choose a level.
- Corrective action / verification test: observe the actual modal after pressing Difficulty, select the requested AeroBeat level only if open, verify all settings and run through natural Results. Record the field attempted to distinguish other missing controls.
- Verification: Trial 7 on D passed 12/12 offline. Latest showed the difficulty list after the first press. Choosing AeroBeat level 1 reached the first verified playback sample and slot screenshot. No other Preview field needed changing. The four-song workout has 15 minutes 54 seconds of listed audio.

**Trial 7 debugging record:** Expected visible Results after 262f. Instead `Timed out awaiting natural playback or results` after 8 minutes 14 seconds. `trial7/journey-4JGtK9` has 730 samples through 222.169 of 222.311 seconds, song and run completed, no active slot, route `results`, observer false. Prior fixes covered only Preview. Deployed `integration-Dxq7riQf.js` draws PLAYLIST COMPLETE on `results-grade-panel` in the split layout, while the runner only checks `results-panel`. A rendering failure remains possible; repeating the run with both real panel keys and inspecting the rendered eye distinguishes these. Keep all completion and visibility assertions. No credit for the timed-out run.

Offline diagnosis (`dcd5edd`, Spark D, Node 22.22.2): `coverage.test.mjs` lines 30 and 50 counted 0 instead of 2 and 1. Flattening the kit broke the repo-relative fixture path. `passed()` resolves from two directories above the module and rejects absent evidence. No previous fixes. Restoring `ops/potd` alone gave 12/12 with `node --test ops/potd/*.test.mjs`, ruling out a scoring regression for these cases. Keep that layout. This does not test hosted login or playback.

## December 22 — no fresh ledger (4a82, qoawv #1530)

December 21 remains the last verified ledger. Backend3 owns diagnosis. The Coordinator requested no reinstall or retry by this Lead. Await recovery word and report only a changed outcome on the next scheduled run.

The inventory finished with 146,070 records across 1,491 pages. That is not an eligible count. At 4:36:16 AM ET the service exited 1 before reconciliation or transfer to Spark B.

- Problem: Node could not load `@aerobeat/web-contracts` from `musical-variants.js` (`ERR_MODULE_NOT_FOUND`).
- Evidence: the service `node_modules` directory was absent. Offline `import.meta.resolve` failed for both contracts and content authoring, even with `--preserve-symlinks`. That flag helps resolve existing links, not absent packages. The paired AWS SDK path was also absent but was not the first failure. Why the dependencies disappeared is unknown.
- Verification: after owner recovery, check offline package resolution and the next scheduled service exit, fresh reconciled totals and transfer. No manual run.

## December 21 — 42 more missing maps; variant backlog unchanged (4a82, qoawv #1530)

Pico’s scheduled transfer to Spark B finished successfully at 4:37:56 AM ET. After one takedown, 146,042 eligible maps = 9,726 ready + 136,164 remaining (121,061 missing and 15,103 queued or leased) + 152 failed.

All ready bases still need variant work under 1.2.8. The 9,664 analyzed bases need 173,237 selections (9,599 × 18 plus 65 × 7). Another 62 bases remain unresolved.

Sent the daily totals once at 7:30 AM ET. Continue scheduled monitoring and history QA only. The 12 scheduled playlists do not establish publication. No new playback or worker runs.

## December 20 — Scheduled transfer recovered (4a82, qoawv #1530)

Pico’s scheduled service exited 0 at 4:37:26 AM ET after copying and renaming the ledger on Spark B. The Coordinator received the release result for the file-only claim. The December 19 failure fell within Pico’s reported Wi-Fi outage. No manual retry or worker launch.

The new ledger balances: 146,000 eligible after one takedown = 9,726 ready + 136,122 remaining (121,019 missing and 15,103 queued or leased) + 152 failed. All 9,726 ready bases still need variant work under 1.2.8, including 62 unresolved.

The 9,664 analyzed bases need 173,237 selections: 9,599 need all 18 and 65 need seven each. Those seven are every Flow setting plus Boxing with turns off and knees on. This is 697 fewer known outstanding selections than December 18, not a count of conversion attempts.

Sent the daily totals once to the Coordinator. Backend2 has the backlog change. Next: continue scheduled monitoring and history QA only; this transfer does not establish playback or authorize conversion.

## December 19 — No fresh ledger (4a82, qoawv #1530)

The scheduled inventory exhausted its retries resolving the BeatSaver host (`EAI_AGAIN`). The journal shows exit 1 at 4:02:10 AM ET, before reconciliation or transfer. December 18 remains the last verified count. The session recovery hold delayed the exit report until 2:01 PM ET. The Coordinator was notified for claim release and asked to cover the December 20 transfer.

Next: check the local journal after the December 20 4:00 AM ET timer, report exit to bb75 and reconcile only a fresh ledger. History still has 12 scheduled entries, not publication records. Continue monitoring and history QA only. No manual rerun, Spark access or new playback.

## December 18 — Scheduled ledger recovered (4a82, c4z2b, qoawv)

The 4:00 AM ET run finished at 4:38:08 AM ET with exit 0 after copying the ledger to Spark B and renaming it there. The Coordinator was notified to release the transfer claim. Continue history QA and scheduled monitoring only. No new runs or idle reservations.

The 4:38:04 AM ET ledger reconciled 146,057 records minus one takedown: 146,056 eligible = 9,725 converted + 136,179 remaining (121,073 missing and 15,106 queued or running) + 152 failed. Zero popular entries were classified as missing; that does not mean all were converted. Version 1.2.8 still needs work on 9,725 bases (9,663 analyzed and 62 unresolved). This verifies the scheduled service, not playback on Latest. The Dec 18 morning count was sent. Session reminders recovered after the usage-limit hold. The Coordinator (bb75) confirmed ownership of the Dec 19 transfer-only Spark B claim: 3:55 AM ET, 1 GiB, no GPU. The ledger timer is set for 4:00 AM ET. At 4:01 AM ET, 4a82 checks the local service and reports its exit time and result immediately to bb75 for release, even on failure. bb75 has a 4:40 AM ET backup check. Report fresh counts separately in the morning. Do not rerun manually.

## December 17 — Prior decision (4a82, rdwmv)

**9:47 AM ET — Release idle claims.** Derrick’s direction via the Coordinator supersedes the earlier Spark D reservation. No playback runs are active. The Coordinator confirmed release of claim `0a05cc7a` with the runner and journey evidence retained. No further Spark D use. Only obtain a new claim when cleared work needs it. Continue history and ledger monitoring only.

Backend2 restored the locked dependencies and verified imports offline. Check the Dec 18 scheduled reconciliation at 4:00 AM ET for successful exit, fresh counts and transfer. Do not rerun manually.

### Earlier decisions and evidence

**4:36 AM ET — Scheduled ledger failed before reconciliation (c4z2b, qoawv).** Last valid totals are Dec 15: 145,932 eligible, 9,724 converted, 136,056 remaining, 152 failed and 9,724 pending regeneration. Dec 17 inventory finished 1,490 pages (146,036 raw records, not an eligibility count). No new ledger was transferred.

- **Failure and cause:** `ledger.mjs:79` reported `Error: Cannot find module '@aws-sdk/client-dynamodb'`. The paired AWS manifest declares both DynamoDB packages but its dependency directory was absent. Offline `createRequire` resolution failed for both packages from that manifest and the service. The earlier symlink fix let authoring load, but the offline import test did not enter the CLI branch. AWS permissions cannot explain a failure before client construction.
- **Next check:** Coordinator assigned Backend2 (e5a4) to restore declared dependencies from the existing lockfile and verify CLI imports offline. No version changes, manual reconciliation, AWS calls for diagnosis or worker changes. Check service exit, fresh `asOf`, totals and transfer after the next routine run. Why the directory was absent and whether reconciliation will succeed remain unknown. Keep Spark D reserved without runs.

**1:06 AM ET — All 39 cleared guest workouts passed on RC 0.1.10, not Latest.** Dec 16 Boxing Easy `rc0110-d41/journey-dAsagV` stopped at Alt Rock Rush Preview before playback. Guest Preview shows premium badges for Boxing, Mix, Knee Strikes and Lane Changes. The RC Preview model also disables both non-off turn options without paid access. No song failed and no credit was added (156/21,960). No d42 attempt. Pro remains with 467. The Coordinator parked Dec 2–7 outside the Home window; no alternate route or admin runs. Keep Dec 13, Dec 16 Hard and Dec 17–18 held. Next: continue history QA and check the scheduled ledger after 4:00 AM ET.

**1:13 AM ET — Coordinator: no new runs.** Keep the Spark D claim unchanged. Paid options are parked on rdwmv as “needs paid route, Derrick decision”. Derrick will decide in the morning whether to reassign D or use Pro through 467. History QA and ledger monitoring only. Across builds, all 129 successful journey files matched four scheduled songs and Results. Only 54 had same-date Eastern timestamps; these do not establish publication times.

**12:33 AM ET — Dec 7 Easy stopped at Home, not during a song.** RC 0.1.10 Spark D guest `rc0110-d40` timed out waiting 45 seconds for the Dec 7 playlist ID before carousel navigation or Preview. The recovered `stopped.png` shows J-Pop Energy Mix on Home. Dec 2–7 fall outside today plus nine; keep all cells required. No replay or credit (156/21,960). Coordinator notified. Next: d41 only for a cleared guest date or approved history route. Keep Dec 17–18 held under m9mw3. Check the routine 4:00 AM ET ledger result without manually starting it.

**12:31 AM ET — Dec 8 passed all five guest Flow difficulties with turns and knees off.** RC 0.1.10 Spark D emulated Quest ExpertPlus `journey-EyxrSx` completed `5270 → 2e9e → 26f6 → 4a2a`. Both XR captures and the settled page showed Anime Power-Up 4/4, 16,650 points. Excluded the black entry page and notified 467. Total 156/21,960 (39 workouts), not Latest. Next: check Dec 7 Easy through the normal Home carousel. Dec 17–18 remain held under m9mw3 pending clarification.

**12:10 AM ET — Dec 8 Expert passed.** RC 0.1.10 Spark D emulated Quest guest Flow off/off `journey-22fmpu` completed `5270 → 2e9e → 26f6 → 4a2a`. Both XR captures showed Anime Power-Up 4/4, 10,900 points. Excluded both black page captures and notified 467. Total 152/21,960 (38 workouts), not Latest. Next: Dec 8 ExpertPlus. Keep backfill held and check the routine 4:00 AM ET ledger.

## December 16 — Playback history (4a82, rdwmv)

**11:50 PM ET — Dec 8 Hard passed.** RC 0.1.10 Spark D emulated Quest guest Flow off/off `journey-RadiKp` completed `5270 → 2e9e → 26f6 → 4a2a`. Both XR captures showed Anime Power-Up 4/4, 4,400 points. Excluded both black page captures and reported them to 467. Total 148/21,960 (37 workouts), not Latest. Next: Dec 8 Expert.

**11:28 PM ET — Dec 8 Normal passed.** RC 0.1.10 Spark D emulated Quest guest Flow off/off `journey-8hKBDx` completed `5270 → 2e9e → 26f6 → 4a2a`. All four page and XR captures showed Anime Power-Up 4/4, 950 points. Total 144/21,960 (36 workouts), not Latest. Next: Dec 8 Hard, not Dec 16 Hard.

**11:08 PM ET — Dec 8 Easy passed.** Recovered the completed RC 0.1.10 Spark D emulated Quest run `journey-23DfQN` without replay. Guest Flow with turns and knees off completed `5270 → 2e9e → 26f6 → 4a2a`. Entry and settled page and XR views showed Anime Power-Up 4/4, 1,900 points. Total 140/21,960 (35 workouts), not Latest. Next: collect Dec 8 Normal `rc0110-d36`. Backfill remains held until further direction; check the Dec 17 routine ledger.

**10:35 PM ET — Dec 9 passed all five guest Flow difficulties with turns and knees off.** On RC 0.1.10 Spark D emulated Quest, ExpertPlus `journey-AfUSDM` completed `751f → 35766 → 6932 → 2f36a`. Both page and XR captures showed Bass Drop 4/4, 22,850 points at entry and after settling. Total 136/21,960 (34 workouts), not Latest. Next: Dec 8 Easy. Keep backfill held and check the Dec 17 scheduled ledger.

**10:16 PM ET — Dec 9 Expert passed.** RC 0.1.10 Spark D emulated Quest guest Flow off/off `journey-qcFVkt` completed `751f → 35766 → 6932 → 2f36a`. Both XR captures and the settled page showed Bass Drop 4/4, 12,500 points. The entry page caught the fade. Total 132/21,960 (33 workouts), not Latest. Next: Dec 9 ExpertPlus.

**9:56 PM ET — Dec 9 Hard passed.** RC 0.1.10 Spark D emulated Quest guest Flow off/off `journey-SMXn5J` completed `751f → 35766 → 6932 → 2f36a`. Both XR captures and the settled page showed Bass Drop 4/4, 3,250 points. Excluded the black entry page and notified 467. Total 128/21,960 (32 workouts), not Latest. Next: Dec 9 Expert. Keep backfill held; ledger still dated Dec 15.

**9:35 PM ET — Dec 9 Normal passed.** RC 0.1.10 Spark D emulated Quest guest Flow off/off `journey-BRre6H` completed `751f → 35766 → 6932 → 2f36a`. Both XR captures and the settled page showed Bass Drop 4/4, 1,000 points. Excluded the black entry page and notified 467. Total 124/21,960 (31 workouts), not Latest. Next: Dec 9 Hard, not Dec 16 Hard.

**9:14 PM ET — Dec 9 Easy passed.** RC 0.1.10 Spark D emulated Quest guest Flow off/off `journey-LqHW4e` completed `751f → 35766 → 6932 → 2f36a`. Entry and settled XR and the settled page showed Bass Drop 4/4, 900 points. Excluded the black entry page and notified 467. Total 120/21,960 (30 workouts), not Latest. Continue Dec 9 Normal through ExpertPlus. Backfill remains held pending the scheduled ledger check and clearance.

**8:51 PM ET — Dec 10 passed all five guest Flow difficulties with turns and knees off.** RC 0.1.10 Spark D emulated Quest ExpertPlus `journey-XBPHei` completed `b769 → d771 → 37bb → fc05`. Both XR views and the entry page showed Seoul to Tokyo 4/4, 14,500 points. Excluded the black settled page and notified 467. Total 116/21,960 (29 workouts), not Latest. Next: Dec 9 Easy. Keep catalog work held and check the scheduled Dec 17 ledger run.

**8:31 PM ET — Dec 10 Expert passed.** RC 0.1.10 Spark D emulated Quest guest Flow off/off `journey-QxF41w` completed `b769 → d771 → 37bb → fc05`. Both XR views and the settled page showed Seoul to Tokyo 4/4, 13,500 points. The entry page caught the fade. Total 112/21,960 (28 workouts). Next: Dec 10 ExpertPlus.

**8:12 PM ET — Dec 10 Hard passed.** RC 0.1.10 Spark D emulated Quest guest Flow off/off `journey-WzNVBO` completed `b769 → d771 → 37bb → fc05`. Both XR views and the settled page showed Seoul to Tokyo 4/4, 3,050 points. Excluded the black entry page and notified 467. Total 108/21,960 (27 workouts). Next: Dec 10 Expert.

**7:53 PM ET — Dec 10 Normal passed.** RC 0.1.10 Spark D emulated Quest guest Flow off/off `journey-thS6Qm` completed `b769 → d771 → 37bb → fc05`. Both XR views and the settled page showed Seoul to Tokyo 4/4, 2,000 points. The entry page caught the fade. Total 104/21,960 (26 workouts). Next: Dec 10 Hard, not Dec 16 Hard.

**7:33 PM ET — Dec 10 Easy passed after the session resumed.** Spark D emulated Quest guest Flow off/off on RC 0.1.10 (`journey-GScQaC`) completed `b769 → d771 → 37bb → fc05`. Both XR views and the settled page showed Seoul to Tokyo 4/4, 2,650 points. The entry page caught the fade. Total 100/21,960 (25 workouts). Continue Dec 10 Normal through ExpertPlus without replays. Latest remains unverified. Keep backfill held; verify the ledger fix only at the routine Dec 17 run.

**7:04 PM ET — All five Dec 11 guest Flow off/off difficulties passed on RC 0.1.10.** Spark D emulated Quest ExpertPlus `journey-2jUoLB` completed `63ea → a83b → b7aa → 18cc`. Both XR captures and the settled page showed Heavy Metal Friday 4/4, 16,500 points. Excluded the black entry page and notified 467. Total 96/21,960 (24 workouts), not Latest. Next: Dec 10 Easy.

**6:44 PM ET — Dec 11 Expert passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-ATJIFu` completed `63ea → a83b → b7aa → 18cc`. The entry page caught the fade. Both XR views and the settled page showed Heavy Metal Friday 4/4, 7,900 points. Total 92/21,960. Next: Dec 11 ExpertPlus.

**6:25 PM ET — Dec 11 Hard passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-RDatjy` completed `63ea → a83b → b7aa → 18cc`. Page and XR views at entry and after settling showed Heavy Metal Friday 4/4, 2,850 points. Total 88/21,960. Next: Dec 11 Expert.

**6:05 PM ET — Dec 11 Normal passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-KTO7Li` completed `63ea → a83b → b7aa → 18cc`. All four page and XR captures showed Heavy Metal Friday 4/4, 1,750 points. Total 84/21,960. Next: Dec 11 Hard, not the held Dec 16 Hard.

**5:45 PM ET — Dec 11 Easy passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-Z9wav7` completed `63ea → a83b → b7aa → 18cc` without skips. Entry and settled page and XR views showed Heavy Metal Friday 4/4, 1,100 points. Total 80/21,960 (20 workouts). Continue with Dec 11 Normal. Latest gameplay remains unverified. Backfill stays held pending separate clearance; check the routine Dec 17 ledger without a manual run.

**5:21 PM ET — All five Dec 12 guest Flow off/off difficulties passed on RC 0.1.10.** Spark D emulated Quest ExpertPlus `journey-GnnqJU` completed `473a → 133b → 13e9 → bd3`. All four captures showed Saturday Dance Floor 4/4, 17,600 points. The earlier Hard recovery counts once. Total 76/21,960 on this build, separate from RC 0.1.9. Next eligible: Dec 11 Easy.

**5:01 PM ET — Dec 12 Expert passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-kL30dg` completed `473a → 133b → 13e9 → bd3`. Both page and XR views at entry and after settling showed Saturday Dance Floor 4/4, 8,400 points. Total 72/21,960. Next: Dec 12 ExpertPlus.

**4:41 PM ET — Dec 12 Normal passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-8oZThI` completed `473a → 133b → 13e9 → bd3`. The entry page caught the transition. Both XR captures and the settled page showed Saturday Dance Floor 4/4, 650 points. Total 68/21,960. Hard already passed; next eligible difficulty is Expert.

**4:22 PM ET — Dec 12 Easy passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-47G86H` completed `473a → 133b → 13e9 → bd3`. Both XR captures showed Saturday Dance Floor 4/4, 1,500 points. Both page captures were black; notified 467. Total 64/21,960. Next: Dec 12 Normal. Do not repeat Hard.

**4:01 PM ET — All five Dec 14 guest Flow off/off difficulties passed on RC 0.1.10.** Spark D emulated Quest ExpertPlus `journey-3lZZtA` completed `7b0b → 9d7 → 120 → 121f`. All four captures showed Arena Anthems 4/4, 7,550 points. 467 also independently confirmed Expert XR Results and invalid black page captures. Total 60/21,960. Dec 13 remains held for `7a64`. Next eligible: Dec 12 Easy, not the completed Hard retest.

**3:42 PM ET — Dec 14 Expert passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-ddFVun` completed all four songs in order. XR Results showed Arena Anthems 4/4, 3,300 points during entry fade and after settling. Both page captures were black; notified 467. As with Hard, which 467 independently reviewed, only XR captures support Results. Total 56/21,960. Next: Dec 14 ExpertPlus.

**3:22 PM ET — Dec 14 Hard passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-s2AoqX` completed `7b0b → 9d7 → 120 → 121f`. Both XR captures showed Arena Anthems 4/4, 1,350 points. Both page captures were black; notified 467. Total 52/21,960. Next: Dec 14 Expert.

**3:00 PM ET — Dec 14 Normal passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-n7IZ97` completed `7b0b → 9d7 → 120 → 121f`. Entry and settled page and XR views all showed Arena Anthems 4/4, 300 points. Total 48/21,960. Next: Dec 14 Hard.

**2:40 PM ET — Dec 14 Easy passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-WeXVia` completed `7b0b → 9d7 → 120 → 121f`. Entry and settled page and XR views all showed Arena Anthems 4/4, 650 points. Total 44/21,960. Normal remains untested for this date.

**2:21 PM ET — All five Dec 15 guest Flow off/off difficulties passed on RC 0.1.10.** Spark D emulated Quest ExpertPlus `journey-BNbLvi` completed all four songs in order. Entry page and both XR captures showed Indie Energy 4/4, 7,000 points. Settled page black; notified 467. Total 40/21,960. Dec 14 is the next eligible date.

**2:01 PM ET — Dec 15 Expert passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-L66LUt` completed all four songs in order. Entry captures caught the transition. Both settled views showed Indie Energy 4/4, 12,400 points. Total 36/21,960. ExpertPlus remains untested for this date.

**1:41 PM ET — Dec 15 Hard passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-TsZ8Aa` completed all four songs in order. The settled page was black (reported to 467), but the entry page and both XR captures showed Indie Energy 4/4, 6,250 points. Total 32/21,960. Dec 15 Expert and ExpertPlus remain untested.

**1:21 PM ET — Dec 15 Normal passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-04oujL` completed all four songs in order. Page and eye views at entry and settled Results showed Indie Energy 4/4, 1,800 points. Total 28/21,960. Dec 15 Hard remains untested on this build.

**1:02 PM ET — Dec 15 Easy passed on RC 0.1.10.** Spark D emulated Quest guest Flow off/off `journey-PzNKPv` completed all four songs in order. Entry page black (reported to 467); entry eye and both settled views showed Indie Energy 4/4, 1,800 points. Total 24/21,960. Next eligible difficulty: Normal.

**12:40 PM ET — Dec 16 ExpertPlus passed on RC 0.1.10.** Guest Flow off/off `journey-GX9BzT` completed all four songs in order. Entry page caught the transition; entry eye and both settled views showed Alt Rock Rush 4/4, 10,350 points. All four permitted Dec 16 guest difficulties passed. Hard stays held and counted in the denominator. Total 20/21,960. Next eligible date: Dec 15.

**12:21 PM ET — Dec 16 Expert passed on RC 0.1.10.** Spark D guest Flow off/off `journey-9w6QG2` completed all four songs. Entry page black again; both XR eye captures and settled page showed Alt Rock Rush 4/4, 4,800 points. Notified 467. Total 16/21,960. ExpertPlus remains untested; Hard remains held.

**12:01 PM ET — RC 0.1.10 Dec 16 Normal passed in emulated VR.** Guest Flow off/off `journey-a70HgN`: all four completed. Entry page black; entry eye and settled page and eye showed Alt Rock Rush 4/4, 350 points. Notified 467. Total 12/21,960. Dec 16 Hard remains excluded from execution, not the denominator. Next eligible difficulty: Expert.

**11:41 AM ET — RC 0.1.10 Dec 16 Easy passed in emulated VR.** Guest Flow off/off `journey-aTYKy8` completed all four songs. Entry page black; entry eye and both settled captures showed Alt Rock Rush 4/4 with 450 points. Notified 467. Total 8/21,960. Continue Dec 16 Normal for publication coverage, not release-matrix credit.

**11:22 AM ET — D17 passed; switch the sweep to RC 0.1.10 per Coordinator.** Spark D emulated Quest `rc0110-d17/journey-Wf3ByV`: Dec 12 guest Flow Hard off/off completed `473a → 133b → 13e9 → bd3` without skips. Both `133b` requests returned 200 (1,919 and 2,323 ms). Both page and eye views at entry and settled Results showed Saturday Dance Floor 4/4, 11,350 points. No retry. Reported to Coordinator, 467 and 839. Current 4/21,960; RC019 76/21,960 separate, including the original failure record. Continue newest first with Dec 16 Easy, not Dec 16 Hard. Latest remains unverified.

**11:03 AM ET — One Dec 12 Hard rerun on RC 0.1.10 (`9qn7g`).** Coordinator confirmed Backend2 deployed `fc88bdab` at 10:34 AM ET. This supersedes the RC019 hold. Use Spark D, `bbd632e9` / `integration-dvRaTBLC.js`, guest Flow off/off. Check all four songs in order and page and eye views at both Results checkpoints. Report first stop or completion. No additional attempt.

**11:02 AM ET — Dec 11 Expert passed on RC019.** `journey-5n0OwR` completed Heavy Metal Friday 4/4 with 7,950 points in all four Results captures. RC019 total 76/21,960, separate from RC 0.1.10. Runner allowlist extended for the new candidate; syntax and 15/15 offline tests passed.

**10:44 AM ET — Dec 11 Hard passed on RC019.** Spark D guest Flow with turns and knees off (`journey-9zuwSx`) completed all four songs. Both page and eye views showed Heavy Metal Friday, 2,850 points and 4/4 at entry and settled Results. Total 72/21,960. Continue Dec 11 Expert while Dec 12 Hard awaits deployment confirmation.

**10:22 AM ET — Dec 11 Normal passed on RC019.** Guest Flow with turns and knees off, `journey-X2t1lz`: Heavy Metal Friday 4/4, 1,750 points at both page and eye checkpoints. Total 68/21,960. Next eligible cell: Dec 11 Hard. The Dec 12 Hard rerun remains held until Backend2 confirms deployment.

**10:02 AM ET — RC019 Dec 11 guest Flow Easy passed.** `journey-CnCecH` completed all four songs with turns and knees off. Both page and eye captures at entry and settled showed Heavy Metal Friday, 1,100 points and 4/4. Total 64/21,960. Continue Dec 11 Normal while Dec 12 Hard awaits Backend2’s deployment report.

**9:35 AM ET — RC019 Dec 12 guest Flow Hard failed preparing song two (`9qn7g`).** No credit for this workout. Total remains 60/21,960. Coordinator, game and Backend2 notified. Do not retry. Continue with distinct eligible workouts.

- Problem: Guest Home → Saturday Dance Floor → Flow Hard, turns and knees off, should complete all four tracks through Results.
- Observed symptom: `473a` completed; `133b` never started. Retry/Skip appeared. `verifyFrame` stopped with “Preparation failed or playback paused”. The recorded state was completed, not paused.
- Immediate cause: the second `133b` package GET returned HTTP 403 at 9:34:30 AM ET after 4,491 ms. The first returned 200 at 9:29:23 AM ET. Both Easy and Normal received 200 twice. The service’s reason for refusing the second Hard request remains unknown.
- Evidence: `/media/derrick/gambit-sdxc/aerobeat-4a82/rc019-d17/journey-JOPGxK/journey.json`, final timeline entries, playback samples 969/0/0/0.
- Failed approaches: none; no retry or skip selected.
- Backend2 found a likely cause: the four-second BeatSaver ZIP range check treated a timeout as unavailable. A 4,355 ms service invocation fits, but the exact branch was not logged. Flow with turns and knees off is free at every difficulty. The game owner confirmed that a successful preload response does not guarantee a ready import.
- Verification: keep the original failure. The Coordinator authorized one Dec 12 Hard rerun on RC019 only after Backend2 reports the fix deployed. Require uninterrupted playback of all four songs and rendered Results. Continue other cells meanwhile.
- Related components: game package preparation and `ops/potd/journey.mjs:173,194`.
- Remaining uncertainty: `rc019-d17/requests.jsonl` records status but not request parameters or response bodies. `preparation.jsonl` confirms a package error, not a song preparation timeout. `stopped.png` shows “Couldn't load the next song” for PSY - Daddy. Backend2's Dec 15 offline snapshot lists all five difficulties; it cannot establish live delivery.

**9:28 AM ET — RC019 Dec 12 guest Flow Normal, turns and knees off: 4/4.** `journey-PJYbTC` completed all four songs. Settled page matched the known black frame. Entry page and both rendered eye captures show Saturday Dance Floor, 650 points and 4/4. Reported to 467. Total 60/21,960. Continue Dec 12 Hard (index 12).

**9:08 AM ET — Dec 12 is playable from guest Home on RC019.** Flow Easy with turns and knees off completed 4/4 without skips (`journey-oMFdvx`). Both page and rendered eye showed Saturday Dance Floor, 1,500 points and 4/4 at entry and settled. Total 56/21,960. Next: Dec 12 Normal (index 6).

**8:45 AM ET — RC019 Dec 14 guest Flow, turns and knees off: 20/20 across five difficulties.** ExpertPlus `journey-0Axrvg` completed all four songs. Entry captures show Results fading in; settled page and rendered eye show Arena Anthems, 7,650 points and 4/4. Total 52/21,960. Keep Dec 13 (`7a64`) in scope without a historical retry. Continue Dec 12 Easy (index 0) via the guest carousel.

**8:26 AM ET — RC019 Dec 14 guest Flow Expert, turns and knees off: 4/4.** `journey-saI1Fx` completed without skips. Entry page black; both eyes and settled page show Arena Anthems, 3,300 points and 4/4. Notified 467. Total 48/21,960. Next: Dec 14 ExpertPlus (index 24).

Pico storage: all playback captures go to Spark D and SD. Moved both prior ledger JSON outputs to `/media/derrick/gambit-sdxc/aerobeat-4a82/pico-ledgers-dec16` and verified hashes. Preserved original read paths with links. Freed 8,445,952 bytes. The next routine ledger rename replaces the inventory link; use the ledger’s `asOf` date, not the link timestamp. No service or lock changes.

**8:05 AM ET — RC019 Dec 14 guest Flow Hard, turns and knees off: 4/4.** `journey-Obpg5P` completed without a skip. Both page and rendered eye showed Arena Anthems, 1,350 points and 4/4 at entry and settled. Total 44/21,960. Continue Dec 14 Expert (index 18), then ExpertPlus. 839 confirmed the Normal capture finding and requests only evidence for open release checks going forward.

**7:45 AM ET — RC019 Dec 14 guest Flow Normal, turns and knees off: 4/4.** `journey-A0DtB6` completed all four songs. Both page captures were black, but both rendered eyes showed Arena Anthems, 300 points and 4/4. Notified 839 and 467. Total 40/21,960. Next: Dec 14 Hard (index 12). Sent the Coordinator the dated Dec 15 catalog counts at 7:30 AM ET; no manual refresh.

**7:25 AM ET — Playback resumed. RC019 Dec 14 guest Flow Easy, turns and knees off, completed 4/4.** `journey-SQdOzB` finished `7b0b`, `9d7`, `120` and `121f` without a skip. Both page and eye show Arena Anthems at entry and settled (650 points). Total 36/21,960. Continue Dec 14 Normal (index 6). Catalog work remains held independently; the next routine ledger refresh is Dec 17 at 4:00 AM ET.

**6:50 AM ET — RC019 Dec 15 guest Flow, turns and knees off: 20/20 across five difficulties.** ExpertPlus `journey-aXZYTR` finished all four. Entry page black, entry eye showed the panel fading in; settled eye and page both show Indie Energy, 7,200 points and 4/4. Sent to 839 and 467. Current total 32/21,960. Next: Dec 14 Easy on the same guest path. Keep Dec 16 Easy queued for a later sweep; no Dec 16 Hard.

**6:31 AM ET — RC019 Dec 15 Expert completed 4/4.** `journey-GeQoJT` shows Indie Energy, 12,400 points and 4/4 in all four Results captures. No observer errors. Total 28/21,960. ExpertPlus started.

**6:11 AM ET — RC019 Dec 15 Hard completed 4/4.** `journey-mFSwKF` shows Indie Energy, 6,350 points and 4/4 on both page and rendered eye at entry and settled. No observer errors. Total 24/21,960. Continue Dec 15 Expert (index 18), then ExpertPlus (24).

**5:51 AM ET — RC019 Dec 15 Normal completed 4/4.** `journey-wiPnkM` completed `4980` and the remaining slots without interruption. Both page and eye captures show Indie Energy, 1,800 points and 4/4. Total 20/21,960. Next Dec 15 Hard (index 12), Expert and ExpertPlus. The 5:32 AM ET claim check succeeded; no fresh catalog or variant totals.

**5:32 AM ET — RC019 Dec 15 Easy completed 4/4.** `journey-drz9Ze` shows Indie Energy, 1,800 points in all four Results captures. All four events completed including slot 2 `4980`. Total 16/21,960. Continue Dec 15 Normal (index 6), then Hard, Expert and ExpertPlus.

**5:13 AM ET — RC019 Dec 16 ExpertPlus completed 4/4.** Both page and both eye captures show Alt Rock Rush, 10,250 points and 4/4 (`journey-G3GkWH`). Current total 12/21,960. Dec 15 Easy started. 839 reports independent reviewer 8aa44ac1 accepted Normal and Expert for K1 and L2 with the visible pre-shell entry path. L3 remains separate.

**5:00 AM ET — RC019 Dec 16 Expert credited, 8/21,960.** All four songs completed in `rc019-d03/journey-fVq9Xv`. Both page captures were black, but rendered eye frames 2 and 6 showed Alt Rock Rush, 5,000 points and 4/4. No observer errors. 839 independently verified the settled eye. Coordinator accepts clear eye Results plus complete events for IWER playback. Likely page capture issue; not a headset or L3 performance pass. Informed 839 and 467. ExpertPlus underway, then Dec 15. Queue Dec 16 Easy for a later normal sweep with eye capture; no Dec 16 Hard. Ledger fix `17f36a8` pushed.

**4:47 AM ET — Morning counts stale (c4z2b).** The ordinary refresh collected 145,967 records over 1,490 pages, not an eligible or ready count. At 4:36 AM ET the ledger failed before reconciliation or transfer. Keep Dec 15 counts dated. No manual scan, restart or B transfer. Verify the next routine run Dec 17 at 4:00 AM ET.

**Diagnosis:** Expected the daily launcher to load the ledger and reconcile. Instead `daily.sh` → `ledger.mjs` → bake recipe → authoring planner failed with `ERR_MODULE_NOT_FOUND` for `@aerobeat/web-contracts`. Plain offline import reproduces it. Node follows the authoring link into a sibling missing both contracts and hash links. The service has both. `--preserve-symlinks` alone loaded the same ledger offline, ruling out missing service dependencies. No previous ledger workaround or retry. Applied the flag only to the ledger process. Shell syntax and 10/10 offline inventory, ledger and variant tests passed. Scheduled completion remains unverified.

**4:34 AM ET — RC019 Dec 16 Normal completed 4/4.** `journey-lSM8L7` showed Alt Rock Rush, 350 points and 4/4 in both page captures and both rendered left-eye stills. Eight samples, no observer errors. Local tests 15/15. This does not resolve Easy’s black captures. Credit 4/21,960. Continue independent Expert and ExpertPlus; no replays.

**4:14 AM ET — Hold RC019 Dec 16 Easy.** Both page images were black. No replay or credit. Sent to 839, 467 and Coordinator. Next: independent Normal with left-eye comparison. Morning ledger started at 4:00 AM ET.

### Results diagnosis — rdwmv

- **Observed vs expected:** `rc019-d01/journey-zRyalU` completed all four songs and reported Results. Both screenshots were solid black instead of readable Alt Rock Rush completion.
- **Execution path:** guest IWER workout → run-end → `playJourney` checks Results → page screenshot → 12 game frames → another Results assertion and screenshot. Neither screenshot directly reads XR pixels.
- **Hypotheses:** page compositor sampling a cleared buffer is plausible because RC017 Expert showed Results before the same blank image. A real black render remains possible. A missed entry transition alone does not explain the later blank frame. No cause proven.
- **Prior approach and reproduction:** the second sample helped RC017 Expert but did not guarantee visibility. Intermittent on Spark D software rendering; RC017 ExpertPlus had two visible frames. No deterministic reproduction or physical headset evidence.
- **Verification and recommendation:** compare postrender XR left eye near each unchanged page capture using 467’s bounded observer. A readable eye alongside a blank page supports a capture mismatch; neither proves physical presentation. Preserve failures and avoid changing game behavior until distinguished.

Problem: unreadable completion. Observed symptom: two identical black PNGs. Root cause: unknown. Evidence: `journey-zRyalU`, SHA prefix `658bf3e9`. Failed approaches: delay alone. Corrective action: observe both boundaries. Verification test: Dec 16 Normal. Related files: `journey.mjs`, `feature-proof-media.mjs`. Remaining uncertainty: physical presentation.

**3:47 AM ET — Switch to staged RC 0.1.9 per Coordinator.** Dec 15 ExpertPlus (`journey-5mrkqy`) finished 4/4. Both Results images showed Indie Energy, 7,300 points. RC 0.1.7 ends with 40/21,960 historical checks. 467 confirmed Expert completion but could not distinguish a capture issue from a blackout; 839 retains the separate L3 failure. No replay. Start fresh on `b842cd95` / `integration-DhVc6xm4.js`, newest guest dates first on Spark D, same CPU limits and two-frame capture.

**3:35 AM ET — Dec 15 Expert completed 4/4.** The Coordinator accepted the visible Results entry for `rc017-d10/journey-CU1qR7`: Indie Energy, 12,400 points and 4 of 4. Coverage is 36/21,960 (0.16%). After 12 frames the capture was black, byte-identical to Dec 16 Hard’s original image. Sent both frames to 839 and 467 for L3 review. Whether this reflects the game or capture remains unknown. No replay. Dec 15 ExpertPlus is running.

**3:10 AM ET — Dec 15 Expert running on Spark D.** Latest UI `mzByWciF` (`46b3bec8`) returned Daily 200. Guest Home opened Alt Rock Rush Preview with Flow, Auto and Workout visible. Latest game `D6VDoceB` remains unverified. No RC results transfer to Latest.

**3:04 AM ET — Dec 15 Hard completed 4/4.** Both Results images (`rc017-d09/journey-zEqvq7`) showed Indie Energy, 6,350 points and four songs. All four song events and the workout ended normally. RC 0.1.7 guest Flow off/off now covers 32/21,960. Continue Dec 15 Expert and ExpertPlus.

**2:45 AM ET — Dec 15 Easy completed 4/4.** Both Indie Energy Results captures (`rc017-d08/journey-22lKuV`) showed 1,800 points and all four songs. RC 0.1.7 guest Flow off/off now covers 28/21,960 checks. Continue Dec 15 Hard, Expert and ExpertPlus. The claim refresh succeeded at 2:26 AM ET under the approved B share; C remains excluded. The ordinary ledger is due at 4:00 AM ET.

**2:25 AM ET — Hard passed on the single authorized repeat.** Both Results images (`rc017-d07/journey-0nUd4f`) show Alt Rock Rush, 3,600 points and 4 of 4, matching all four completed song events. Black output did not recur. The original cause remains unknown. Credit only the repeat and do not rerun it. RC 0.1.7 guest Flow off/off now covers all five Dec 16 difficulties plus Dec 15 Normal: 24/21,960 (0.10%). Continue Dec 15 Easy, Hard, Expert and ExpertPlus.

**2:05 AM ET — Expert and ExpertPlus each completed 4/4.** Alt Rock Rush Results matched the runs (`journey-KGgbfY`, `journey-kK0DjI`). The updated runner preserved ExpertPlus entry and checked again 12 frames later. Both showed 10,300 points and 4 of 4; the second panel was fully visible. Local tests passed 15/15. This does not resolve Hard’s missing image. Hold that run outside the 20/21,960 credited checks (0.09%). Continue Dec 15 Easy, Hard, Expert and ExpertPlus. Do not repeat its credited Normal.

**1:29 AM ET — Hold Dec 16 Hard evidence (`hn1az`).** Expert launched independently on the existing runner. No Hard replay or import.

- Problem: Results should show the workout and completion count.
- Observed symptom: `rc017-d04/journey-d23h5D` finished all four songs and the run, but its only Results image is black.
- Root cause: The capture assumes panel state implies a rendered frame. `playJourney` breaks when `results-panel` first reports `show > 0` and immediately takes one screenshot. There is no later image to distinguish a transition from persistent black output.
- Evidence: FFmpeg measured Results luma min=max=16. All four gameplay captures had a range. Normal on the same build showed Results. A skipped track is contradicted by the events. A transient frame is plausible, not proven.
- Failed approaches: None. The original page closed after capture.
- Corrective action: Preserve the first frame and capture again after rendering, without changing playback checks.
- Verification test: Compare both images and completed events on the next independent workout. A persistently blank screen needs game-owner investigation.
- Related files/components: `ops/potd/journey.mjs`, guest IWER on D.
- Remaining uncertainty: Hard’s final visible state cannot be recovered from its trace.

**1:09 AM ET — Alt Rock Rush Normal completed 4/4** (`rc017-d03/journey-xfyMsR`). Guest Flow with turns and knees off reached Results on RC 0.1.7. Coverage: 12/21,960. Resume at Dec 16 Hard, index 12. B retains its approved share and C remains excluded. The claim refresh succeeded at 12:50 AM ET. No new variant throughput confirmed.

**12:09 AM ET — Switch to RC 0.1.7** (`51f7a3c0`, served `integration-CrrQdYjO.js`). D has active Chrome and build work. Start guest Flow Easy, turns and knees off, newest available date first. Use cores 0–3 and 8–11 only, nice 10, CPU and GET only. Protect Latest processes and locks. Keep Pro with 467.

**12:49 AM ET — The authorized quiet repeat passed with unchanged checks.** Before launch, two CPU samples showed 100% idle and Chrome was absent. Dec 15 Normal (`journey-odbiRH`) completed 4/4. Paradise drift peaked at 6.82 ms, versus 1.03 seconds previously. The cause remains unknown. Dec 16 Easy (`journey-l0xbY3`) also completed 4/4. Both Results screens matched. Guest emulation covers 8/21,960 (0.03%). Continue Dec 16 Normal through ExpertPlus. Check Latest UI `B5rqu49l` and game `RU-6BniA` separately. Published history (`ghj01`) and installed enforcement (`m9mw3`) remain open.

**12:12 AM ET — Dec 16 Easy started on D** (`rc017-d01`). Both remote files matched. RC 0.1.7 starts at 0/21,960. Latest UI returned Daily 200 and opened Alt Rock Rush (16 minutes) from Guest Home with Flow selected. No Latest game credit.

Local test setup: `gate.mjs` imports authoring, whose `canonical.js` could not resolve `@aerobeat/web-hash` (`ERR_MODULE_NOT_FOUND`). Neither package tree linked this declared dependency. Preserving symlinks alone failed. Linking the sibling hash package in the service’s ignored dependencies and running `node --preserve-symlinks --test ops/potd/*.test.mjs` passed 15/15 without source changes to the gate. This does not verify installed enforcement.

## December 15 — Catalog claim change (maot4)

- Problem: Restore the approved B marker after the 11:27 AM ET reassignment, without granting catalog work on Blender C.
- Observed symptom: The installed checker returned false for B and C. C reported `claim unavailable or busy lock`.
- Root cause: Each minute Pico compares the sole claim to an old ID. Both IDs changed and B now shares with the approved DeepSeek test. Either mismatch removes the marker.
- Evidence: Source and installed checker matched. Passing current registry rows to `allowed` reproduced both rejections despite reachable owners. A lock could also stop work but cannot explain the local comparison.
- Failed approaches: No retry. Updating IDs alone would reject shared B and wrongly admit Blender C.
- Corrective action: Check only the approved B catalog claim, alone or alongside the exact DeepSeek claim. Stop renewing C. Leave load, lock, stale-marker and queue safeguards unchanged.
- Verification test: Require B alone and approved sharing in either order, deny unknown or unreachable claims, missing B and Blender C. Compare live registry decisions before installing on Pico.
- Related files/components: `ops/spark-prebake/claims.py`, `test_idle.py`, Pico minute timer.
- Remaining uncertainty: Backend2 reports four catch-up workers and an empty queue. Marker eligibility does not prove processing. No direct B access, new leases or restarts.

## December 15 — Guest playback on Latest

**11:08 AM ET — Resumed `rdwmv`.** The execution error cleared. Latest UI `SjnS_d6v` showed the Bon Jovi cover on Guest Home and opened Indie Energy (16 minutes). Game `f1H1YA5M` replaced `DvUJ7tS4` before testing. Coverage starts at 0/21,960. A25 started ExpertPlus. D27 did not start because Chrome was active; this is not a song failure.

**11:29 AM ET — A25 finished all four songs and reached Results on `f1H1YA5M`.** Spark A is now exclusive to 467. Latest moved to game `IvvjT48q` and UI `B5q8lTqg`. The four ExpertPlus passes stay on the previous game. Neither new build has playback credit.

**11:36 AM ET — Guest Home and Preview confirmed on `B5q8lTqg`.** Daily returned 200. Selecting the Bon Jovi cover opened Indie Energy (16 minutes) with Flow selected. This is not playback. The 49 previous successful guest workouts matched the scheduled song order for Dec 12, 14 or 15, but the song events do not establish when those playlists were published.

**12:00 PM ET — Pico now admits only B for catalog work.** Installed at 11:52 AM ET. All four scheduling tests passed. The ordinary timer exited 0 at 11:59 AM ET. The installed checker accepted shared B and rejected A, C and D against the live registry. Backend2 has the pins. Await ordinary worker evidence; no new leases or retries.

**12:12 PM ET — D27 guest Easy finished 4/4 on `B4aTJJxq`.** Indie Energy reached Results (`guest-d27/journey-UeWjJ7`). Both Latest versions still matched. These four emulator checks count only for this game build. Backend2 observed four sleeping workers and no ready jobs at 12:11 PM ET. No catch-up throughput confirmed.

**12:35 PM ET — Fixed release candidate 0.1.4 started on D after 467’s go.** D28 Normal completed 4/4 on `B4aTJJxq`, bringing that build to eight song checks. Latest changed to `Yfop1WMZ` and UI `pAHp5-Sd`. Neither inherits earlier results. Keep Pico clear for R7.

**12:56 PM ET — RC Easy passed 4/4.** `rc014-d01/journey-4NqEFf` reached Results with a completed run on `BWZTcaEM`. Sent to 467.

**1:20 PM ET — RC Normal passed 4/4.** The original workout continued through the session interruption. `rc014-d02/journey-kMJdFc` recorded a completed run and Indie Energy Results showed 4 of 4. Easy and Normal now cover 8/21,960 song checks on `BWZTcaEM`.

**1:41 PM ET — Hard passed 4/4.** `rc014-d03/journey-ZdZDbZ` reached Indie Energy Results. Reported 12/21,960 checks to 467. Yielded D cores 0–3 for the RC performance window (`jwr2w`).

**2:35 PM ET — Guest Flow passed on all five difficulties for Dec 15.** After 467 returned cores 0–3, Expert (`rc014-d04/journey-KXIqZr`) and ExpertPlus (`rc014-d05/journey-4WivHw`) both completed all four songs. All five Results screens and event records support 20/21,960 checks (0.09%) on RC `BWZTcaEM` with turns and knees off. No Latest or physical headset credit.

**3:39 PM ET — RC 0.1.4 ended at 32/21,960.** Dec 14 Easy (`journey-KSIbPk`), Normal (`journey-a1KOC6`) and Hard (`journey-0Ed9Hz`) each completed 4/4. This lane is idle for performance testing. After R7 cleared, Latest UI `C6CSdF07` returned Daily 200 and opened Indie Energy from Guest Home. This does not verify playback on Latest game `CZO7QGBw`.

**4:06 PM ET — RC 0.1.5 started after 467’s CLEAR.** The hosted script matched `integration-CN1Wj_OZ.js` (`6a341cc4`). Prior checks stay on 0.1.4. Latest UI `DDNuhGM2` opened Indie Energy from Guest Home with Flow selected. Latest game `BPjUNxMa` remains unverified. Backend2 confirmed no new B observation and no clearance for schema 5. The earlier `53l` reference is unresolved; `fg1j8` covers producer work only.

**4:27 PM ET — Dec 15 Easy completed 4/4 on 0.1.5.** `rc015-d01/journey-pdfhCq` reached Indie Energy Results. This is guest Flow with turns and knees off in emulation, not real Quest credit.

**4:38 PM ET — Normal did not reach Results.** No credit for this workout. The failure does not establish a skipped song.

- Problem: RC 0.1.5 guest Dec 15 Flow Normal off/off must finish all four songs continuously.
- Observed symptom: `rc015-d02/journey-AC4Vf5` completed `49f2`, then `playJourney` → `verifyFrame` raised `Audio discontinuity` in slot 2 (`4980`).
- Root cause: The check requires less than one second of cumulative drift. Audio advanced 103.360726 seconds over 104.3911 seconds of browser time. Why the clocks diverged is unknown.
- Evidence: All samples advanced, at most 1.287 seconds apart. Lag grew from 0.078 seconds near 79 seconds to 1.030 seconds at 103.46 seconds. Audio still reported playing. No pause, rollback or EOF observed.
- Failed approaches: None. The previous EOF fix addressed a different symptom. No retry.
- Corrective action: Asked 467 about clock diagnostics. Keep the check unchanged.
- Verification test: Compare independent Hard samples and available audio context timing against browser time before attributing this to host load or the game. Easy stayed within 0.01 seconds at the corresponding sample.
- Related files/components: `ops/potd/journey.mjs:229`, game audio clock, Spark-D IWER.
- Remaining uncertainty: Host scheduling or audio rendering delay is plausible. The current trace cannot isolate either or establish an audible gap.

**5:05 PM ET — Dec 15 Hard completed 4/4.** Indie Energy Results (`rc015-d03/journey-UszMDz`) agreed with the completed run. Slot 2 drift stayed below 0.007 seconds. RC 0.1.5 ended at 8/21,960 (0.03%). No Normal retry on that build. No 0.1.6 evidence exists to carry forward.

**10:45 AM ET — Hard and Expert completed all four songs on `CFIYiOPX`.** UI `SjnS_d6v` opened Indie Energy (16 minutes). The game changed to `DvUJ7tS4` during playback. The completed workouts remain on `CFIYiOPX`.

**10:23 AM ET — Easy and Normal completed on `B0XN3E3K`.** Both guest Flow workouts finished 4 of 4. UI `BH4oiN4f` opened Indie Energy (16 minutes) and returned Daily 200. Latest moved to UI `SjnS_d6v` and game `C1_IfYPB` during playback. The eight checks remain on their original build.

**10:01 AM ET — All five guest Flow difficulties completed December 15 on `dTF1fVLB`.** Each played all four songs with turns and knees off. December 14 ExpertPlus also finished, including `121f` (24 distinct checks total). Public Daily matched the December 15 ID and four ordered maps at 9:20 AM ET; it returned only one date, not publication history. All 15 local tests passed. Latest now serves UI `BH4oiN4f` and game `B0XN3E3K`; both require fresh checks.

**9:18 AM ET — Expert also finished 4 of 4 on `dTF1fVLB`.** Both Latest scripts remained unchanged. Coverage is 8 of 21,960 on this build. Backend2 received the last known worker paths for `dkhh6`; no Spark B access, staging or restart here.

**9:07 AM ET — Both Latest surfaces agree.** UI `DEQ8cbul` opened Indie Energy. Game `dTF1fVLB` guest Flow Hard completed 4 of 4 without a skip. Both were still served at 9:06 AM ET. Evidence under `/media/derrick/gambit-sdxc/aerobeat-4a82/`: `ui-DEQ8cbul/ui-post15/stage5.png` and `guest-d22/journey-fp7EnS/results.png`. A returned at 8:52 AM ET after verified Pro teardown. The Coordinator confirmed the full sweep waits for a release candidate because no immutable hosted build is available. Continue per-build guest checks on A and D.

**8:46 AM ET — Normal finished all four on `BF7t6oZ0`.** Latest now serves `dTF1fVLB`. Each recent workout finished on a different game build. The Coordinator confirmed no freeze. Latest remains a per-build regression check. Asked 467 for an existing immutable game URL for cumulative coverage; otherwise use the release candidate when available. No new hosting path. Keep evidence separate and finish any workout already in progress.

**8:26 AM ET — ExpertPlus and Easy reached Results.** D finished all four songs on `BXJ0t9Pb` and A on `B9s9G4O1`. At 8:25 AM ET A went exclusively to 467 until verified teardown before 12:50 PM ET. D started Normal on `BF7t6oZ0`. The new UI `DEQ8cbul` returned Daily 200 and opened Indie Energy (16 minutes). No earlier game passes count on this build.

**8:01 AM ET — December 15 Expert finished all four songs.** Spark D reached Results on `CSBCcO7w` without a skip. The new UI `Cjv_wqGd` returned Daily 200 and opened Indie Energy (16 minutes) from the Bon Jovi cover. Captures under `/media/derrick/gambit-sdxc/aerobeat-4a82/`: `ui-Cjv_wqGd/ui-post15/stage4.png`, `stage5.png` and `guest-d19/journey-U52yc8/results.png`. Latest game moved to `BXJ0t9Pb`; D started ExpertPlus there. The previous result stays on its own build. The Pro owner reported teardown after a stop between songs, not a completed workout.

**7:34 AM ET — Morning report sent.** Ordinary publication completed at 4:38 AM ET: 145,932 eligible, 9,724 converted, 136,056 remaining and 152 failed. At target 1.2.8 all 9,724 bases need regeneration (9,662 analyzed, 62 unresolved). No B access. D completed December 15 Normal on `auBEgxoc` and Hard on `LANDtn9K`, four songs each. Latest now serves `CSBCcO7w`; neither pass transfers. Spark A remains reserved for 467. The local Pro guard stopped a POST before delivery; this is not a live package failure.

**6:53 AM ET — Spark A handed to 467.** No more A browsers here until cleared. 467 alone owns the Pro run and teardown. December 14 Normal and Hard completed on `IXqi6qLL` (56 distinct passes total). December 15 Easy and December 14 Expert completed on `E_Sc9QTS` (8 distinct passes). Both builds are historical. Latest moved to `auBEgxoc`; D is playing December 15 Normal. No in-flight workout was restarted.

**6:09 AM ET — Both Latest surfaces now agree (`wh6et`).** After 92 signaled readiness, D opened `index-DzvPOxy8.js` as a guest. The Daily request returned 200. Home showed the Bon Jovi cover and opened Indie Energy (16 minutes), matching the four-song Results on still-served `IXqi6qLL`. Captures: `/media/derrick/gambit-sdxc/aerobeat-4a82/ui-252227fd/stage4.png` and `stage5.png`. This checks today, not historical tiles. A finished December 12 ExpertPlus and D finished December 14 Easy, four songs each. December 12 and 15 have all five guest Flow difficulties. Remaining guest settings for December 14: Normal, Hard, Expert.

**5:46 AM ET — December 12 Hard and Expert passed.** A and D each reached Results with all four songs on `IXqi6qLL`. Coverage now counts 40 distinct passes. Shared the guest driver interface with 467; it has no account hooks. Pro remains with 467.

**5:25 AM ET — Latest surfaces disagree (`wh6et`).** Guest setup → Home → Playlist of the Day opened Morning Mix (63 minutes, Sunrise Run) in `index-6owOYLk0.js`, not Indie Energy. Captures: `/media/derrick/gambit-sdxc/aerobeat-4a82/ui-post15/stage4.png` and `stage5.png`. Coordinator routed to 92 and 467. Wait for readiness before rechecking. Guest Hard and Expert for December 12 are running on A and D.

Fresh QA confirmed matching original case and key, and matching digest on the normalized pending entry. The base identity matches despite different variant targets. No change requested. Tests passed 10/10, `ec70c60` restores the original ledger source, and `26gnh` is closed. The map stays held.

**5:22 AM ET — Post-refresh game passed.** `guest-a14` on `IXqi6qLL` reached Indie Energy Results, 4 of 4 on Easy. This repeats an existing pass. December 12 Hard started on A. Latest UI still needs a guest Home check. Fresh QA `afcbb4eb-ab79-4d2e-ac09-2103ac1968b5` (verified running) is checking the ordinary ledger against the original assignment, diagnostic removal and offline tests for `26gnh`.

**5:03 AM ET — Temporary diagnostic removed.** Backend2 confirmed the pair and requested removal. Ledger implementation matches the parent of `460dc57`; all ten offline tests passed, including mixed case and takedown. The map stays held. Rebuilt all 122,457 missing positions from the inventory; 310 popular maps come first. The 1.2.8 target has 173,916 outstanding selections on analyzed bases. No worker changes. Latest UI `index-6owOYLk0.js` reached guest Webcam setup, not Home. Post-refresh game playback is under way.

**4:57 AM ET — All five guest difficulties passed for December 15.** ExpertPlus and December 12 Normal finished on `IXqi6qLL` without skips. The ordinary ledger finished at 4:38 AM ET. Its original `32B4B` matches the normalized `32b4b` assignment by chart key and package digest. Backend2 has the pair. Target `1.2.8` now has 9,662 analyzed bases pending plus 62 unresolved. The prior 562 count was for a different target. No restart or B access. Next: verify priority order and both Latest surfaces after refresh; these runs began before it completed.

**4:36 AM ET — December 15 Hard and Expert passed on `IXqi6qLL`.** A and D each completed four songs through Results. December 15 ExpertPlus and December 12 Normal are running. Verified the public playlist validation section from docs `8eca576`: it distinguishes the requirement from installed enforcement and keeps held combinations in the total.

**4:09 AM ET — December 15 Easy and Normal passed on `IXqi6qLL`.** A and D finished all four songs through Results with turns and knees off. Next: Hard and Expert. The ordinary 4:00 AM ET refresh is running; wait for publication before checking identity. Chip filed the skill proposal as `dshoa-t9v2x`; the docs gardener has the source references for the next pass.

**3:41 AM ET — Both retests passed on `IXqi6qLL`.** Assembly `68a1a4a6` with audio `6b1c170c` caps native music position at decoded duration before the scoring tail. Verified the clamp in the served script. D repeated December 14 ExpertPlus with four native ends including `121f`, no retry or skip and full Results. A used the runner’s Next control and December 12 thumbnail to play Easy through Results. The hero stays on today by design. Next: continue guest replays; keep Pro serialized through 467 and knees on hold.

**3:19 AM ET — Correct the runner, not the archive.** Both accessible Easy workouts passed `BC1WPoWf`. December 12 Easy and Normal timed out at `run-iwer.mjs:115` after 45 seconds on Home, before Preview. The runner waited for an already visible tile without navigating. The initial two thumbnails do not prove missing history. On `IXqi6qLL` the guest menu contained all nine prior cards; two real Next presses exposed December 12 and a third centered it (`nav1/home-3.png`). The hero still showed today, so select the actual thumbnail and verify Preview identity. No evidence of a song failure. Next: navigate hidden cards with the normal controller, then verify December 12 through Results. No timeout changes.

**2:54 AM ET — Hold December 14 ExpertPlus pending 467’s fix.** Continue other guest settings. December 14 Normal and Hard finished on `BNX9FVao`, Expert on `97wYC74m`. Offline `a937b99` accepted 1,114 more cached replacements (5,570 packages across 214 maps).

- Problem: December 14 Flow ExpertPlus should reach Results after `121f`. Spark D guest IWER, turns and knees off, 1280×800, `97wYC74m` reached `paused_manual` instead. `playJourney:256` → `verifyFrame:188`: “Preparation failed or playback paused”.
- Evidence: `guest-d6` completed the first three songs. XR stayed active, preparation showed no error. The game reported `audio_clock_rollback`. Last observed clock 228.000111 seconds, decoded audio plus lead 228.000792, scheduled duration 228.026838. No fourth end event.
- Root cause unknown: a backward clock step near the audio boundary is more likely than preparation failure. A Expert completed with the same duration. The previous native-end fix addressed a stopped clock, not necessarily a rollback. No retry or timeout change.
- Verification: 467 should compare successive native and scoring clock samples at the transition before choosing a correction. Retest the same setting after a fix; require all four end events and Results.

**2:10 AM ET — All five guest Flow difficulties passed on `DbTABq5r`.** Expert on A and ExpertPlus on D reached Results without a skip. All 20 song plays remain attached to that build. Latest changed to `BNX9FVao` during testing, so the new build starts at 0/21,960. No restarts. Next: coordinate account access with 467 before locked settings. Offline checks passed for 384 Mixed selections across 214 songs, 420 January 17–31 selections including corrected `242c9`, and 238 December 6–14 selections excluding `66e6` and `7a64`. These are not gameplay or publication results. The six held songs remain excluded.

**1:49 AM ET — Easy, Normal and Hard passed.** On `DbTABq5r`, all three guest Flow workouts reached Results with turns and knees off. A ran Easy and Hard; D ran Normal. The 12 completed song plays count toward 21,960 scheduled checks (0.05%). These are emulated VR runs, not headset results. Expert and ExpertPlus are running. The Coordinator clarified that `azxvz` permits only offline checks of Backend2's local candidates. No live song reads, writes or publication.

## December 15 — Unexpected pause on the second song

**1:03 AM ET — Both failing settings now passed.** The game owner reproduced a stopped audio clock before the queued end event. Assembly `bbfc519e` with audio `d6f8b793` settles confirmed native ends before reporting the clock. On `DkeoiEUn`, A Easy and D Normal played all four songs through Results. Eight native ends, no gameplay pause. Diagnostics `c42a5ed` record pause reasons and optional media events. Latest moved to `DbTABq5r`; keep each journey on its own build. Next: paired stance sanity on A before resuming December 15 guest shards on A/D. No B or headset access. `d9kbq`: 252 offline selectors across 36 maps passed `a937b99` (1,260 difficulty packages), not publication clearance.

**12:18 AM ET — Hold further December 15 runs.** `rdwmv`: Latest `BFc4hLMg` passed December 14 Easy Flow on C at 1600×900. Current full-workout credit: 4/21,960. A and D then reproduced a different failure on December 15. Game owner 467 has the timing. Next: distinguish audio completion from a pause request at the end of `4980` before retesting. Backend2 also received the independent offline pass for 39 more Mixed selectors (195 packages). No publication.

- **Problem and symptom:** Guest Flow with turns and knees off should advance after `4980`. Instead `verifyFrame` reported “Preparation failed or playback paused” at `journey.mjs:187`.
- **Execution and evidence:** At 1280×800, A Easy and D Normal completed `49f2`. Both reached `paused_manual` with XR active, no preparation error and no second end event. Last audio samples were 278.044104 and 277.908027 of 278.044104 seconds. `23598` had downloaded. See `guest-a1` and `guest-d1` in the coverage rows.
- **Root cause unknown:** Timing suggests an audio-end transition rather than the earlier import deadline. An input or lifecycle pause remains possible. The runner did not click Pause, Resume or Skip. No retry. The deadline change addressed startup only.
- **Corrective action and verification:** Trace pause caller, audio end and song-end ordering in the game. Fix the confirmed trigger, not the runner assertion. Repeat both settings and require all four completed events and Results.

## December 14 — Prevent skipped Playlist of the Day songs

**11:40 PM ET — High-load retest passed.** `rdwmv`: Spark C at 1600×900 completed all four songs and Results on `9LuQqDq0` (guest Easy Flow, turns and knees off). Only GETs. Optional timing in `8d0edc6` measured the first package reply at 1.462 seconds and 171 content replies over 18.663 seconds. Another 98 seconds passed before the next map response. This does not identify the cause. Latest moved to `BFc4hLMg`, so all four passes are historical. Next: GET-only sanity workout on C, then CPU-only A/D shards under assigned claims if it passes. Leave B and headsets alone. Backend2 received the independent offline result for 20 more Mixed 360 knees-off gaps: all 100 difficulty packages passed `a937b99` with matching base and audio identity. No publication or playback credit.

**10:40 PM ET — First complete guest workout.** `rdwmv`: Spark C at 1280×800 played all four Arena Anthems tracks through Results on `integration-1RbRzEz8.js` (Flow Easy, turns and knees off). Every final audio sample reached the full duration. The original 1600×900 failure spent over 106 seconds importing song one before the 120-second deadline. The game owner kept that deadline and now reserves startup time before preparing the next track. Latest `integration-BkvAMZKT.js` contains the change. The 1600×900 retest hit the deadline during import, before that guard. The game automatically skipped `7b0b` and started `9d7` without a song-end event. The runner rejected the wrong slot. Game owner 467 and the Coordinator received the timing. Next: verify the game owner's correction under the same load. The four earlier passes are historical, not credit on this build. No other device until the Coordinator lifts the hold.

**10:10 PM ET — First song failed before playback.** `rdwmv`: Spark C guest reached native IWER calibration, Home, Preview and Workout on Latest game `4c9637b6`. Arena Anthems slot 1 (`7b0b`, Easy Flow, turns and knees off) failed twice. Both map requests and both ZIP downloads finished successfully before a later map request aborted. No POST, Retry or Skip. Pico reached playing per game owner. Next: compare Spark preparation phase and error with Pico before expanding to other devices. Recorded failure in `ops/potd/coverage.json`; 0/21,960 full songs verified. All 15 local tests passed. `m9mw3`: Backend2 published nine knees-off repairs for December 17–18 after both validators accepted all 45 difficulty packages. Ten knees-on repairs remain held under `53l`, not cleared by the paired validator.

**9:33 PM ET — Hold December 17–18.** `m9mw3`: the real package check caught a consumer mismatch. Authoring `54e0e17` rejected every knees-on selector on December 17 (36/36); paired `23ec274` accepts schema 5. The deployed script `integration-bATylsIt.js` explicitly permits only 2, 3 and 4 for knee strikes. Backend2 and the game owner have the finding. Do not use paired checks as publication clearance. Plain Flow and Boxing omit annotations with turns and knees off; the checker now follows that contract. `rdwmv`: Spark C reached actual Latest game setup, not Home. The deployed runtime reports `f21401c7+`, not the earlier assembly pin. Next: native onboarding and calibration; zero full workouts credited.

Coordinator approved the coverage table and publication check at 8:58 PM ET. No song may fail to load or be skipped in any mode, difficulty or variant. Owner: 4a82, tracker rows `potd-coverage`, `potd-gate`, `potd-hardware`.

1. `t9l3m` — Build a compact JSON table in `ops/potd` with playlist, date, slot, map, mode, difficulty, turn, knees, build, device, outcome, time and evidence. Count only evidenced current passes over all required cells. Coder 79edd764-32e9-4e9e-a833-ce13f9adaceb verified running on this task.
2. `ghj01` — Reconcile published history including December 13 with 49 scheduled dates. Research worker 35655622-7951-4390-a521-91e3b856ae30 verified running on local history. The calendar alone does not establish publication.
3. `m9mw3` — Before publication, verify each real selected package and audio loads for every required combination. Reject missing or incorrect selections, fallback, conversion and decode failures. Run against the schedule and history. Report failures; do not change the producer or retry held work. Silver Screen slot 4 (`7a64`) had all 18 selectors pending after package validation failed. The December 14 ledger flags 19 unresolved bases and two partially selected songs in the schedule. Metadata is not a load test.
4. `rdwmv` — Derrick requires full playback for every cell, not just starts. Distribute whole four-song journeys across claimed Quest, flat and IWER slots, never Byte. Split 90 journeys per date round-robin; estimate ceil(90 / slots) × 17–18 minutes for one playlist. First: one CPU browser on a claimed Spark. Other devices wait for the Coordinator. Coder e250eff4-221f-4a9a-b260-178b59d48f57 verified running on the athlete journey driver. Keep large scratch on Sparks or the overflow card. Document the rule in AeroBeat docs and propose skill text to Chip. No change to catalog holds or the ordinary refresh.

**9:12 PM ET checkpoint:** The history and coverage workers returned. Combined 12 historical dates (December 2–12 scheduled review records and December 13 Silver Screen) with 49 calendar dates through January 31. Scheduled records alone do not prove publication. All 244 map slots yield 5,490 four-song journeys or 21,960 complete-song checks. Six offline coverage/shard tests passed. No hardware passes yet. Spark C Chromium opened Latest (`integration-BPSfkvfe.js`), not a playback result. Next: exercise the actual selection gate on Backend2’s export, then run the first eligible journey. Dec 17 `abe8` and Dec 18 `c2ef` pending settings sent to Backend2 for offline preparation. The earliest unresolved bases are Dec 21.

## December 14 — Daily is in progress until athletes can use it on Latest

**Next acceptance check (`qoawv`, `daily-latest`, owner 4a82):** Wait for the ordinary December 15 refresh at 4:00 AM ET. Verify fresh publication on Pico and Spark B, counts, popular-first order and the held identity below. Keep the song held even on a match. Then compare the refreshed Daily content with what an athlete sees on latest-ui and confirm the same content plays in the Latest game without starting a conversion. Record both builds, screenshots and the playback result. Report both checks or any gaps to the Coordinator. Include pending regeneration in the 7:30 AM ET count.

The eight successful Daily readbacks and the ledger reconciliation are internal checks only. Neither proves athlete access. No operational changes before the scheduled run.

## December 14 — ledger recovered and reconciled

**Next check (4a82, `26gnh`):** Verify the December 15 scheduled publication after the 4:00 AM ET refresh. No manual run, new bases, retries of held songs or forced worker restarts. The December 14 7:30 AM ET report was delivered and accepted. Coordinator approved plan `5f6d3ac` before implementation. The scheduled Node version passed all 10 offline pre-bake tests. Live identity evidence is still pending.

**Approved identity check for Backend2 (`dkhh6`):** During the next ordinary scheduled refresh only, use the existing catalog projection. For an eligible ordinary base whose normalized ID is `32b4b` and chart key is `1b9c493ddcf34f05975b0d4fd05aba36a5590abc2a262bfac9ad5a5cf760f39d`, retain the original `row.mapId` and `row.chartKey` together in an optional top-level ledger field `heldBaseIdentity`. Omit it if absent or taken down. Keep it separate from pending pins so spreading a pin cannot override the normalized ID. No change to selection, normalization, counts, validation, scan parameters, calls, retries, catalog or workers.

Test the existing ledger builder offline with mixed case, mismatched keys, derivatives, absence and takedown. Check the same three scans and unchanged pending pins. Run the pre-bake suite. After the scheduled publication, verify the pair against the original assignment locally and pass only the matching pair to Backend2. Otherwise report unavailable and leave held. Record the result here and in `26gnh`. Remove the temporary diagnostic after that refresh in coordination with the owner.

At 4:46 AM ET the one authorized `daily.sh --join-only` recovery succeeded. No second inventory pull, targeted reads or changes to held rows. Pico and Spark B ledger SHA256: `bc5e8dc85a8ca5d503b7fbefbd548a3af08d5ba556df49e651840c8624aa57f5`. After one takedown, 145,908 eligible = 9,724 converted + 136,032 remaining (128,385 missing and 7,647 queued or running) + 152 failed. All missing positions verified, including 6,210 popular IDs first.

Of the converted songs, 9,162 have all 18 current variant records. The 562 pending comprise 62 unresolved bases and 500 analyzed songs with 5,448 outstanding selections. All 497 holds match the original assignments and pinned base metadata. The other three are `5669c`, `5669d` and `5669e`. No assigned songs lost or logged twice. This checks catalog metadata, not served package bytes.

At 4:36 AM ET the scheduled run finished 1,489 pages and 145,909 unique IDs before takedowns. It stopped before scanning DynamoDB or publishing to Spark B. The selected authoring worktree linked to a missing dependency directory. Restoring the locked runtime dependencies offline in the main authoring checkout fixed the import without source changes. The scheduled Node version loaded the ledger and both SDK modules offline; 9/9 pre-bake tests passed. The recovery above used that same inventory and the unchanged scheduled metadata scan.

## December 13 — assigned batches drained; new bases remain on hold

**Next check (4a82, qoawv / maot4):** Use only the scheduled December 14 refresh at 4:00 AM ET. Verify publication on Pico and Spark B, ranked order and totals, then compare the exact assigned bases and exceptions with the refreshed ledger. Report once to bb753827 at 7:30 AM ET. No manual scan, retries or new base leases.

The last batch finished at 1:29 PM ET. Logs accounted for all 9,659 assignments exactly once: B logged 4,575 done and 255 held; C logged 4,587 done and 242 held. The 497 holds comprise 372 route failures, 107 authored-package checks, 16 Mixed anchor failures, one identity mismatch (`32b4b`) and one DNS failure (`4a166`). Neither Spark retained the six requested compressed bases for `azxvz`. Adding three other analyzed bases and 62 without analysis gives **562 estimated pending**, not a fresh catalog count.

**After both refresh and report:** 4a82 takes `26gnh` for the next ordinary refresh. Retain the original `32b4b` map ID spelling with its matching chart key for Backend2 (`dkhh6`) if available. Keep it held; do not alter normalized lookup, validation, catalog data or AWS calls. Once catch-up clears, verify variants before the next base lease and popular-first ordering through the switch to history. Game cache-hit proof still awaits the approved build from 467.

**Next natural Spark worker restart only, not installed:** Backend2 relayed Coordinator acceptance of `bfc71ca8df9a2663dc10f210b92a8b6e0fa31361` for `maot4` / `azxvz`. Pick up only `src/pipeline/musical-variants.js` and `src/pipeline/selected-rulebook-lanes.js` in the isolated Spark writer. Verify both file hashes and record actual pickup per host. These diagnostics distinguish authored-package failures and report route fit counts. No version, key or acceptance changes. Do not restart for this change, deploy to AWS or retry held inputs.

## Current catalog decision — December 12, 21:28 ET

Derrick via Coordinator bb753827: catalog generation uses only idle Spark B/C, never AWS compute. Other claims and CPU/GPU use take precedence. Keep existing queue, chart storage and athlete routing. Serve the popular list first, then missing published public maps up to eight minutes, excluding NSFW and takedowns. Do not regenerate older successes.

Lead session-4a820ce6-2f8f-4cd2-b591-ecd1def69656 owns aerobeat-web-assembly-qoawv (maximum safe integer rounds). Under `ops/spark-prebake/`: inventory dpf14, DynamoDB join 3wc4n, idle yield and feed integration qoawv. Live on B/C. Next: check the daily refresh, report counts including pending variants, and observe the switch to history when ranked work runs out. Functional rows `idle-yield`, `catalog-ledger`, `popular-feed` (nonvisual). E3-prebaked-cache-hit still awaits 467. Earlier deployment boundaries below are historical; no producer changes.

### Variant priority — December 12, 21:55 ET

Derrick via bb753827, aerobeat-web-assembly-maot4 (functional row `variant-priority`): cache all 90/360/Mixed variants per difficulty immediately after each new base. Serve queued variant work before leasing another base. Regenerate from the exact base without calling bsgen; a new base requires new variants, never the reverse. Keep old versions until Derrick orders a bust. Each package must identify its bsgen and heuristic versions. Await Backend2's repaired entry point, selector matrix, versioning and authorized artifact. Do not use the starving heuristic. Keep bases moving until the repaired entry point lands. Mark each new base variants pending, include that count in the daily summary, then prioritize catch-up to zero before taking additional bases.

**22:25 ET correction:** After Backend2 clears the repaired writer, regenerate variants for every converted song before taking another base, including songs with old variants. Keep serving the old package until its stable-key replacement is ready. Never rerun bsgen to make variants. The daily total counts each eligible converted ID once. Songs without an exact analyzed base remain unresolved, not new base jobs.

At 22:32 ET the live join counted 145,833 eligible, 9,669 converted, 136,012 remaining (none active), 152 failed. All 9,669 need regeneration: 9,607 exact analyzed bases and 62 unresolved. Pico and B ledger SHA256 `fe3882d9fe57d6aefa98ea4b63d8a775321e431b5f99daa409d6b63a059a5e06`. Seven Node tests passed. QA bd8c05c1-dc05-4e3f-bdcb-42f53788e3f2 verified running to check the live partition and ranked order. All four December 11 Metal base keys and package hashes match Backend2's pins. QA passed the partition and all 136,012 missing positions, including the 13,810 ranked first. Optional status initialization cleanup deferred; no ordering defect.

At 22:42 ET an isolated read-only join found 9,693 converted, 9,631 analyzed and 62 unresolved. Nine Node tests passed locally, including complete and incomplete 18-selector sets. Only the exact base key, package digest, bsgen and heuristic versions qualify. All 62 unresolved songs have ordinary 1.5.3 base pins but no analysis. Backend2 confirmed there is no supported in-place upgrade. Follow-up `aerobeat-web-assembly-zgv8s` covers original-audio CPU analysis; no automatic backfill or rerun.

Coordinator approved a B/C catalog worker switch only after Backend2 explicitly confirms two reviews and the deployed lookup identity. Drain current leases first. Do not change the watchdog, producer or athlete paths. Keep the idle gate for every lease. No AWS compute. Report counts when live.

### Variant catch-up live — December 12, 22:54 ET

Backend2 cleared `9101214` after two reviews against deployed lookup keys. Spark B/C use the isolated writer with its schema-5 authoring `8adffd3`, not the base worker's older authoring. New leases stopped at 22:46. Outstanding leases fell from eight to zero at 22:47 and stayed at zero before the switch. Each host now has four low-priority workers. The Spark-only `worker-idle.js` imports `../../../catchup.mjs`. Do not regenerate that entry from the old wrapper while catch-up is active.

- `variants.mjs --daily` on B replaced four old Mixed 360 and filled four missing Mixed 90 at the pinned keys, knees off. Readback under `.tmp/prebake/daily-readback.jsonl`: eight checksums matched and 40 difficulty entries carried bsgen 1.5.3 and heuristic 1.2.5.
- `split-catchup.mjs` used the fresh post-Daily ledger. It assigned 4,830 unique analyzed bases to B and 4,829 to C, excluding those eight completed selectors. Local partition `.tmp/prebake/regen-2252`. Workers atomically rename batches under `variants-ready` and check idle before each selector. Concurrent claim losers retry without processing the same file. A failed or interrupted batch stays pending in the catalog join. Reconcile both hosts after draining; only resubmit missing selectors from a fresh join.
- At 22:54 the read-only join counted 9,721 converted, two fully regenerated, 11 partial, 9,719 pending including 62 unresolved. The base queue had zero leases. QA f5f2db27-71fb-4fd5-a6bf-4aa2d1caa150 verified running, then passed all eight Daily outputs and 173,854 remaining assignments. Nine tests passed. QA flagged that failed songs and stranded running batches require a fresh ledger join, not a directory count. At 22:56 both hosts had four active batches and 14 completed songs each. Maps 21 and 503 hit a lane rulebook failure; requested Backend2 triage. Keep failed selectors pending. Next: verify catch-up to zero actionable songs, then switch to immediate variants after each new base. The catch-up entry cannot take base leases.

### Overnight handoff — 23:16 ET

Both workers yielded when standing claims rotated. Coordinator bb753827 reassigned B and C for idle-only use. Pico's installed `claims.py` now matches those exact IDs. Both heartbeats resumed at 23:11 ET. Keep C CPUs 8–11 for Blender and yield to non-catalog work. Send a fresh morning count.

Backend2 confirmed producer errors on 21, 503 and 124 (lane route) and holds on 725, 480 and 474 (authored package hashes). Do not retry unchanged failed inputs. Keep them in the pending count. The writer reads base bytes in memory only. `prepare-idle-worker.mjs` now generates the post-catch-up loop locally; **not installed**. Against the deployed worker source, a local injected idle denial preserved the next selector. All 18 attempts preceded the next lease, including one injected error. Node 9/9 and Python 3/3 passed. Continue catch-up and reconcile before any transition.

### Operations and rollout

- The one approved rollover and reload are spent. The feeder stopped between cycles at offset 9,600. At 22:08 ET the public queue and leases were empty and old workers had no children. All eight replacement workers yielded during the busy-directory check, resumed after release and completed jobs. The queue was still empty at 22:09 before B restarted its watchdog at 22:12. No producer change or interrupted lease.
- Pico user timer `aerobeat-claims` checks the registry each minute. A foreign claim, lost assignment or stale heartbeat (150 seconds) prevents new leases. A shared-claim Lead can create `~/aerobeat-prebake/busy` on that Spark before a session and remove it afterward. Allow running jobs to finish. Each new lease checks for foreign CUDA processes and CPU use (25% of one core over one second). Catalog workers run at nice 15. After approved archive intake run `node prepare-idle-worker.mjs` on each Spark before launching; this only wraps the claim loop in a separate entry point. Keep the installed model and queue priority fixes.
- The Pico user timer `aerobeat-ledger` starts at 04:00 Eastern. `daily.sh` refreshes public metadata, joins DynamoDB and atomically transfers the same ledger to B. Use `--join-only` with a completed inventory to repeat the join without crawling. The daily count excludes takedowns. Queued and leased maps count as remaining, not converted. Failures are separate. The catalog row count is not a playback audit. Ranked missing IDs precede other historical IDs. B checks eligibility again at submission. Existing published-map discovery and retained tombstones continue.
- Verified running coder launches: 31efbe24-2c28-42d1-9fa5-4491672701fd (dpf14, metadata inventory) and 8d4c890e-5ce0-4283-bd2f-68b9d3dac8c5 (3wc4n, ledger join). Both returned code for parent integration. At ac4e144 six Node and three Python tests passed. Actual B/C CPU checks yielded under a one-core task.
- December 12, 22:11 ET: the completed crawl and catalog join yielded 145,833 eligible = 9,568 converted + 136,114 missing + 151 failed. None active at snapshot; 9,506 analyzed bases pending variants. Pico and B ledger hashes matched. At 22:15 B logged 100 ranked submissions and four new maps. At 22:19 all 64 queued and eight leased public backfill IDs were in that first hundred and priority zero.
- Fresh QA a29de6e4-9f5f-4afc-8864-ef4fade82d52 (verified running then collected): independently check installed yield logs, ledger order and first feed cycle read-only. Confirmed eight workers resumed, all 136,114 positions matched including 13,910 ranked first, and B persisted offset 100. No defect found. GPU contention and the live switch to history were not exercised. Leave the optional duplicate status initialization cleanup alone: it would change iteration order without changing the result. Screenshots not applicable to queue operations.

## Historical backend record

**Status:** Source backend DEPLOYED and verified December11 at06:28:29ET, approved service0410278/AWS707531d product bytes, Lambda ZIP41a8089cdd00/worker3ced4533f3a3. Configuration/IAM/template64 unchanged; zero old workers/active leases, no termination. Actual ordinary/selected source/native/guard checks pass.467 owns separately authorized paired playback/cold E2E. Exact rollout/results: .plans/2026-12-11-source-audio-backend-rollout.md. Watchdog, metadata backfill, cleanup and bulk Spark remain separate held work.
**Owner:** Backend2, session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb.
**Coordinator:** pico/session-43415b9f-d800-4133-977e-393b093a76a8.
**Beads:** aerobeat-web-assembly-m3i4e; casing fix aerobeat-web-assembly-t6ntf.
**Current decision:** Prepare commonly searched BeatSaver charts on Spark before athletes ask for them. Serve compatible ready charts without starting EC2. Store charts, not BeatSaver audio.
**Next check:**467 runs the separately C4-authorized paired source playback and one normal-route EC2 cold journey against the installed backend. Backend rollout/zero-old-worker check is complete; no Backend2 compute was submitted. Prior101focused+71AWS+7built checks remain valid on identical product bytes; fullJS549/5 retains inherited referrals4kyqg. Actual backend source/native/guard checks now pass; browser/cold-worker execution remains467 evidence. No bulk/watchdog/cleanup authorization.
**Dependencies:** API/catalog changes; later Integration467 and Content/SDK audio contract; Spark Center assignment through C4.
**Historical Phase2A boundary:** C4's December10 22:15ET scope was local-only. December11 06:10ET subsequently authorized the backend deployment recorded above. Live metadata backfill, watchdog/bulk Spark, media deletion and IAM/credential changes remain outside this rollout.467's one normal-route EC2 cold E2E has separate explicit C4 scope.

## Goal and overview

Make ready BeatSaver songs load without a new model run. Use Spark for advance chart preparation and a small metadata watchdog to keep the public catalog current. EC2 remains the fallback for unprepared long-tail requests. Paying-athlete uploads retain their existing conversion, audio/chart storage, ownership and DMCA protections.

Derrick approved this architecture through C4 on December10. C4 requested a source-grounded, pushed plan first. This document proposes the smallest implementation; it is not product delivery or permission to start bulk work.

Only derived BeatSaver charts and necessary source/analysis metadata belong in AeroBeat storage. The browser obtains the matching song from BeatSaver. Workers may temporarily decode audio for generation and must clean up their temporary files. Do not retain source songs in published raw zips, converted packages or audio objects. Do not silently delete existing accepted data during this planning phase.

## Important source correction: two actual client paths

Integration467 corrected its earlier source interpretation on December10 at22:02ET. Backend2 independently read the called functions, not just the run snapshot:

- The run snapshot always contains selected-v1, but app.js106 calls selectedApiRecipe before prepare.
- Ordinary Flow OR Boxing, lanesOff, kneesOff omits the API recipe. This is a genuine ordinary/null-analysis request, not selected-v1.
- Mixed mode, any lane turning, OR kneesOn sends the exact four-key selected-v1 selector. Paid native setup can make kneesOn the default unless Preview overrides it. These selected requests require analysis1.0.0.
- Root sends no generator/version/weights/stars/seed/BPM/offset/NJS/NPS overrides. Backend defaults matter. Normal signed-in ordinary preparation can still POST a pick; a cache-only POST option does not exist.

Therefore prepare BOTH the analyzed ordinary base and selected derivatives. Keep the current conditional client recipe contract; do not change Root to always-selected merely to fit the first draft. An ordinary5E GET is evidence only for its recipe/time. It neither proves a selected cache hit nor authorizes the held live POST QA. The prior diagnosis stays closed.

## Approved Phase2A execution — December10

C4 reviewed249d5ff and authorized local code plus unit/adapter tests for casing/index migration tooling, compatible ready lookup/source association, and queue/launcher safety. Do NOT run the live migration script. Backend deployments, bulk Spark work and audio-object changes remain held. Derrick later chose OptionA: paired source-audio migration BEFORE bulk pre-baking. Paying uploads stay untouched. Phase2A handoff also includes a read-only persisted-artifact inventory and the exact source-audio contract for Integration467/Content; no migration implementation yet.

Parallel ownership: helperu72lo / childd2f47172 owns AWS adapters, migration script and queue/launcher/worker tests; helper6ba56 / child846bb988 owns service canonical identity and version-aware provider resolver/tests. Parent owns service ready lookup, local adapter parity, seam contracts, API regressions, documentation and integration checks. Child IDs verified running. Pre-code checkpoint249d5ff. No extra audit chain.

Completed Phase2A: provider/identity5226a36+781415a; service ready/local-storea026936 and final exact-index integrationfixe5cf942; AWS1d800a5. All pushed with exact remote readbacks. Parent final checks: focused API/pipeline/local stores39/39; new AWS catalog/queue16/16, migration12/12, pool9/9 and nightly34/34 (71/71total); actual local Node22 built import7/7 with0transport attempts. Full JS545pass/5fail550cases reproduces the exact five inherited referral failures on untouched249d5ff517pass/5fail522cases. Helpersu72lo/6ba56/luemz/ik0zy closed. Native tracker holds the five local Phase2A results; historical installed rows are preserved, not re-attested. Umbrella m3i4e/t6ntf remain open for later authorized rollout.

The candidate preserves accepted keys/actual producer/recipe/native bytes, reuses analyzed ordinary and selected CPU families, and joins/promotes compatible active work. Final alias ownership is SERVICE-side bounded canonical/original/uppercase union/deduplication; AWS exact index reads paginate and preserve tombstone helper semantics. An exact-spelling handler regression first reproduced202instead200, then passed aftere5cf942. A stale queued child follow-on edit was stopped/reconciled; no duplicate alias layer remains.

Final actual Node22 build at04:41:49–04:41:57UTC uses committed servicee5cf942 + CLEAN AWS1d800a5 runtime. Service had only documentation/untracked scratch dirt. ZIP SHA256a52439ea81ca9017205170739603e0dbc0f3ed152daa8ba327804eeda2baf6e2;50,137,529bytes, extracted104,704,572bytes;708inputs. Evidence: AWS `.tmp/phase2a-ik0zy/final-build.log`, `lambda/artifact.json`, `smoke.log`. This supersedes the earlier58932 dirty-AWS build. Existing smoke covers import, OPTIONS204, five protected401s and unconfigured private Batch;0network attempts. It does NOT prove authenticated ready flow, real AWS, ARM codec execution or installed acceptance. No release-builder clean-source guard or deployment is claimed.

The read-only inventory and exact paired source-audio handoff are in `.plans/2026-12-10-beatsaver-source-audio-contract.md`. Actual sampled S3 audio exists, raw covers are retained with unknown origin, generated `.dat` files are ours, and sampled raw ZIPs contain no audio. Paired migration/bulk work remains held. Full pre-code249d5ff baseline has517pass/5fail522cases at the exact same referral assertions as the helper source run; unrelated follow-up4kyqg, no speculative business fix. See the triage note. New runtime code is committed; remaining edits are documentation or other owners' work.

## Proposed design

### 1. Canonical map identity without invalidating accepted charts — t6ntf

Lowercase valid BeatSaver hexadecimal IDs at the provider boundary. Use the same helper for new generation/queue identity, metadata and tombstones. Do not lowercase YouTube or upload identity as part of this fix.

Keep historical mapId, chart/intermediate keys, package IDs/hashes and raw bytes unchanged. Reuse existing byMap/byIntermediate catalog indexes; no new cache table. Canonicalize only the catalog's mapRef index attribute to provider#lowercase and paginate its reads. New catalog writes must maintain that attribute.

Only after C4 separately authorizes LIVE metadata backfill, run the resumable metadata-only mapRef migration module, with conditional updates that cannot overwrite concurrent chart data. Original/lower/upper probes cover the known forms during transition, NOT every mixed-case historical row. Complete/check index coverage before calling the canonical rollout complete or allowing it to regenerate supposedly missing legacy content. No runtime catalog Scan and no bulk artifact rewrite are needed.

Before enqueue, inspect canonical-map candidates for a genuinely reusable artifact/raw generation. Include direct legacy artifact fetches and takedown enumeration, not just map lookup. Concurrent case variants must converge on one new intermediate and retain lease fencing.

### 2. Compatible ready lookup, separate from new generation — m3i4e

Current lookup computes one current generator/converter key. Separate that exact-key path from serving compatible accepted charts. Prefer an exact current hit, then a deterministic compatible ready candidate. Return the candidate's REAL chart key, version, recipe and hash; never relabel old output as a new generator.

Unpinned default requests can reuse an accepted older producer's output when the current source archive and requested chart/content contract still match. A producer version or weights change alone must not hide otherwise compatible ready content. Explicit generator-version requests remain strict; cache serving is not permission to generate with an inactive producer.

Compatibility must preserve star ladder, seed, format, BPM/offset/NJS/NPS behavior, modes, selected axes/preset, analysis requirement and supported converter/native schema. Unknown/incomplete historical recipe details cannot be guessed. Do not use listByMap()[0] or cross stale source versions/removals.

The analyzed base already has NO selected annotations: annotateMusicalVariants returns immediately when selection is absent. Test and permit this richer ordinary base to satisfy an unselected ordinary request without pretending its analysis-bearing intermediate has a null-analysis identity. This provides normal Flow/Boxing and selected families from one model run. A null-analysis legacy raw cannot satisfy a selected request requiring analysis1.0.0.

The initial casing slice can keep exact-generation matching. The later ready-lookup slice deliberately introduces the approved cross-producer serving policy, with focused compatibility tests; it is not an accidental side effect of casing repair.

### 3. Bake the actual recipes once — m3i4e

Use one analyzed generation per exact source/model recipe: musicalAnalysisVersion1.0.0, current approved production generator/weights, default stars2–6, seed42, v3, default timing/NJS/NPS and both ordinary modes. Current paired service selected preset is1.2.0; pin actual paired source versions at execution, not a stale shell-script label.

Publish its ordinary Flow/Boxing base and CPU-derived selected-v1 families. Selected requests use exactly {profile,mode,lane,knees}; modes are flow/boxing/mixed and lanes off/90/360. Begin with the normal ordinary base and a small approved high-use selected set, not an unmeasured Cartesian batch. Additional selected choices can derive from the same analyzed raw without a new model run. Preserve requested knees/turning/mixed features and exact response echo.

Reuse the real compute runner, gate, native validator, annotation baker, blobs and catalog. Publish charts before their ready record and recheck source/removal state before readiness. No parallel acceptance, receipt or provenance framework is needed.

### 4. Metadata watchdog and safe background queue — m3i4e

Run a restartable CPU-only metadata reconciler. Reuse the existing chart bucket for a small cursor/version-state object under the existing narrow worker access, or an equivalent existing project-owned state file; no new table or IAM grant is proposed. Metadata watching must not import models or imply a permanent GPU claim. Model work runs only in assigned Spark Center windows.

Interleave genuinely popular/downloaded, highly rated and recent maps; deduplicate and retain room for new maps. Use real counts and no invented votes. Start with a bounded batch and persistent cursor. Source examples exist for rated download/search and weekly mirroring, but no reusable continuous BeatSaver poller was found in the inspected repositories.

Start conservatively: one metadata request at a time with a configured minimum interval, bounded pagination and a shared CDN/download concurrency limit. Honor Retry-After,429 and transient-error backoff with jitter. Measure provider load and throughput before increasing concurrency; do not invent an official quota.

Current provider resolve downloads the entire source archive even on cache lookup. Avoid that repeated warm-read cost: associate the published BeatSaver version hash with the once-verified archive SHA256 and matching ready records. These are different hashes. A metadata-only freshness check can then identify the correct ready artifact without fetching the whole zip again. Bound freshness, select an actually published/available version and retain the exact version for browser audio.

A new source version queues replacement charts; it must not attach new audio to old charts. Confirmed deletion or NSFW makes the map ineligible. Existing DMCA tombstones override discovery, serving and publication. A timeout/429 is unknown, not deletion. Later provider metadata may restore provider availability, but only the existing explicit restore process may lift a manual/legal hold.

Use the current fenced queue, not a second queue. Spark claims must be restricted to public BeatSaver background work and must never claim paid/private uploads. Keep background priority0. The normal API launcher already excludes priority0, but the separate nightly launcher counts ALL queued rows; change that eligibility so unattended Spark work cannot start EC2. Preserve unrelated nightly maintenance.

Also fix the concrete join case: queue.enqueue currently returns an existing queued priority0 row without promotion. When an athlete asks for an unprepared song already queued for a later Spark window, atomically promote eligible unleased work for the ordinary EC2 fallback. If Spark already holds a valid lease, join that work without a duplicate model run or stealing its lease. Test both races and ensure cache/CPU hits never call the launcher.

### 5. BeatSaver source audio requires a paired client migration — m3i4e

This is NOT a drop-in Spark deployment. Current API generation/lookup calls finalAudio.ensure, which uploads final BeatSaver Ogg to S3. Current Root api-content.js380–424 requests that audio and REJECTS manifests unless serverDelivered is true with zero edits. R18b has no source-audio fallback on its API-generated song path.

Replace that BeatSaver-only server/lazy-audio policy together with Root/SDK loading; leave uploads/My Music protected delivery untouched. The vendor already has acquireVersion for a pinned BeatSaver archive and extraction. Full workout audio is inside that archive; the inspected provider does not establish a standalone full-song streaming URL. Never substitute the short preview clip.

Reuse source version/archive/entry verification and the existing manifest timing contract. SDK applyGeneratedAudioEdits exists, but its limiter is not identical to bsgen and Root does not currently supply the required decoder/encoder. The paired slice must settle lead/gain/encoding and native/selected package rebinding explicitly. Do not flip serverDelivered, omit edits, apply them twice or restore an unverified generic fallback.

Prove one real direct-BeatSaver Preview-to-Play flow and Quest2-budget performance before switching the delivery policy or bulk-publishing this recipe. Plan the removal/expiry of old BeatSaver transient audio after successful migration; preserve derived charts and legal holds. No existing audio objects are deleted by Phase1.

## Execution order after C4 review

1. **t6ntf:** canonical map lookup, paginated adapter tests and controlled index-attribute migration. Exact legacy artifacts remain readable.
2. **m3i4e / Backend2:** ready-candidate compatibility, verified source-version association and zero-enqueue cache/CPU reuse. Cover ordinary and explicit selected requests.
3. **m3i4e / Integration467 + Content/SDK + Backend2:** paired source-audio contract and real one-song playback/timing/performance proof. C4 assigns the client owner; Backend2 does not edit foreign trees.
4. **m3i4e / Backend2:** bounded analyzed Spark driver, background-only claim isolation, priority promotion and both launcher paths. Ship the separately packaged analyzer and coherent converter graph. One controlled map precedes any batch.
5. **m3i4e / Backend2:** continuous metadata watch, bounded priority lanes, updates/removals/backoff, then measured bounded batches. No full-catalog cold start.
6. **m3i4e / assigned owners:** actual normal Search → Preview → Play proof, long-tail EC2 fallback and paid-upload regression; update service/AWS READMEs, Spark/nightly runbooks and the client audio contract. C4 authorizes deployment/bulk expansion separately.

## Acceptance, tests and gates

Phase1 is a document deliverable. No source test, actual build, live API, provider, Spark or model check was run for it. Product acceptance remains unproven.

Backend2's native acceptance tracker is authoritative (session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb). Current Phase2A row keys: spark-case-compatibility; spark-version-tolerant-ready; spark-analyzed-base-selected-reuse; spark-background-queue-safety; spark-phase2a-built-lambda. All29 historical required rows/evidence are preserved, not re-attested. The four functional candidate rows require source-only unit/adapter evidence; the Lambda row requires local-built evidence. None is installed acceptance. Watchdog/source-audio/actual Root journey rows belong to later authorized scope. Screenshot N/A for these nonvisual backend checks. Integration owns actual journey/performance evidence and unchanged visual goldens; no new UI is proposed.

Reuse existing service tests: identity, pipeline, selected-api-cache, musical-pipeline, selected-musical-baker, tiers-takedown and beatsaver-budget. Reuse AWS nightly-backfill tests. Add focused adapter/flow regressions for mixed-case legacy coverage, GSI pagination, old/default producer reuse, incompatible/pinned rejection, analyzed ordinary base reuse, watcher checkpoints/429/source replacement/deletion-vs-error/NSFW/tombstones, background claim filters and priority promotion. Test no queue/model/EC2 call on ready/CPU-only paths.

After separate authorization, prove the real installed recipe, returned package/native hashes, direct source audio and actual browser workout. Test an unprepared long-tail request and unchanged paying-upload playback/removal. Record warm chart/API time separately from source-audio download/decode. C4 sets the practical timing acceptance from the real flow; do not promise universal instant playback of unbaked songs. Live POST QA is separately C4/Integration-owned and is not authorized by this local slice.

Keep existing auth, paid access, removal, lease and native validation controls. No added security mechanism or generic proof framework. The new checks address observed casing, cache/version, queue-routing and audio-contract mismatches in this scope.

## References and inspected constraints

- Service src/domain/identity.js90–218; src/domain/selected-musical-profile.js3–16; src/seams/contracts.js33–63: recipe, identities and actual preset.
- Service src/pipeline/generate.js147–220,247–352,404–487,546–630; src/pipeline/musical-variants.js78–85: reusable chart/base/selected paths, reads and removals.
- Service src/providers/beatsaver.js78–143; src/pipeline/manifest.js152–169; src/pipeline/delivered-audio.js52–104; src/api/handler.js550–618: source version/audio and current hosted-audio boundary.
- AWS src/index.js191–221,258–318: case-sensitive index, one-page reads, queued dedup without promotion and current claim behavior.
- AWS src/lambda.js108–112,207–238; src/worker.js34–65: normal versus nightly launcher, analyzer dependency and converter drift logging.
- AWS ops/enqueue-backfill.mjs1–32: defaults to1300, eight concurrent resolves and recipe{}; NOT selected pre-bake and not a safe new batch default.
- AWS ops/spark-backfill.sh1–46; ops/spark-worker-policy.json: old manual rsync/install wrapper, canonical sibling paths, broad pkill and narrow queue/catalog/takedown/bucket access. The wrapper omits the separately shipped analyzer. Do not run unchanged.
- Service ops/setup-gpu-worker.sh8–23,45–47: historical slow network, aarch64/native/CUDA setup and mandatory Center GPU window. Actual host capacity/runtime is unverified; historical four-process guidance is not current capacity.
- AWS ops/beatsaver-mirror.mjs: metadata pacing precedent only; it retains original audio archives and is NOT the approved derived-chart publication path.
- Root /home/derrick/.dsh/projects/aerobeat/aerobeat-web-assembly-menu-integration/src/integration/app.js100–110,1005–1020; run-recipe.js12–35; api-content.js251–326,380–424: actual conditional API recipe and final-audio-only client. Source handoff from Integration467; independently verified called recipe/audio functions.
- Root pinned vendor .tmp/theme-snapshots/aerobeat-web-vendor-beatsaver/src/service.js91–106 and Content authoring generated-assembly.js97–109,183–191: source retrieval and optional SDK reconstruction, not a wired API fallback. Owning Content repo is /home/derrick/.dsh/projects/aerobeat/aerobeat-web-content-authoring.
- Assembly .plans/2026-11-30-aerobeat-verification-standard.md: real affected-build/journey evidence, not source-only acceptance.

## Historical Phase1 checkpoint — superseded by approved Phase2A above

- COMPLETE: two bounded source inspections; helper jzzb2/childd2f47172-d156-4359-8a98-99401e237e4f and helper4og28/child846bb988-6a8a-487f-8ca0-d7424cb8a244. Both verified at launch, reported source-only findings and closed only their helper Beads. No code, external calls, tests or compute jobs.
- COMPLETE: Backend2 source reconciliation and Integration contract handoff. No extra audit chain. Source correction incorporated before plan handoff.
- COMPLETE: final source/contract review. README and the closed diagnosis record now distinguish the actual ordinary and selected API paths; the existing POST hold is unchanged. This is documentation only.
- HANDOFF CONDITION: commit/push/read back these three explicit documentation files, then append the exact checkpoint to m3i4e/t6ntf and the closed paobm correction. The umbrella implementation Beads stay open. Exact Git refs belong in those Bead records rather than a self-referential commit claim here.
- NEXT: C4 reviews the pushed plan and assigns executable scope/client dependency/Spark window. Hold execution until that decision. Do not repeatedly poll unchanged live state.
- Goal: goal-ab3c6309-5099-4918-ba94-c714b46c9ede; C4 assigned objective69, Backend2 refreshed visible Phase1 milestones at revision70. Maximum safe-integer rounds. Task-list mirror tracks inspection, draft, review and pushed handoff.
- Timer51 remains armed hourly while work/review is open. No running owned jobs or workers remain. No Spark claim/window is assigned and no installed readiness is claimed.
- Memory search: local-vector,1686 indexed,0stale/missing. It supports prior lessons, not authority for hardware/release actions.

## Final integration diagnosis — exact map-index seam

### Exact observed failure
AWS1d800a5 `src/index.js:239–248` queries the exact supplied spelling; servicea026936 `prepare:256` issues only one query. A lowercase default cannot discover an old uppercase index row. This is demonstrated source-path incompatibility, not an installed incident claim.
### Expected behavior
Known canonical/original/uppercase aliases must yield the same accepted legacy chart without enqueueing. Arbitrary unknown mixed-case still needs the held backfill.
### Execution path
Lowercase API request → prepare → exact lowercase byMap Query → no uppercase row → compatible candidates empty → cold enqueue despite existing ready chart.
### Most likely root cause
The service assumes the adapter unions aliases; the adapter deliberately preserves exact reads. The delegated decision was queued behind a native routine wait and was not incorporated. Local catalog's case-insensitive read masked this seam mismatch.
### Alternative hypotheses
Digest/producer rejection is less likely: the same ready fixture passes the existing API test with the canonical-tolerant local adapter. Provider failure is not involved; source metadata is unchanged.
### Why previous fixes failed
No attempted repair yet. Existing local-store tests proved a different read contract; adapter tests proved exact reads, not their composition.
### Unknowns
No installed result is known or authorized. A focused actual-handler test using the exact-spelling catalog seam distinguishes missing probes from recipe rejection.
### Minimal reproduction
Seed an accepted analyzed old-producer record indexed under A014; request a014 using an exact-spelling listByMap seam.
### Proposed verification
Run that new regression before and after the change. Assert200, unchanged chart/hash, canonical plus uppercase probes, deduped source associations and zero enqueue/launcher.
### Recommended fix
Retain the tested exact AWS seam. Add one bounded service helper querying canonical/original/uppercase aliases and deduping by chartKey. Reuse it for initial prepare, selected completion recheck and takedown enumeration. Do not change tombstone keys or scan the catalog.
### Debugging record
Problem: case compatibility at service/AWS seam. Observed symptom: one exact query misses legacy opposite-case index. Root cause: mismatched alias ownership. Evidence: returned AWS1d800a5 source versus servicea026936 and local-store implementation. Failed approaches: none; initial test seam masked mismatch. Corrective action: service-owned bounded alias union. Verification test: exact-spelling actual-handler regression and existing focused/AWS suites/build. Related components: generate.prepare/recheck/takedown and Dynamo catalog. Remaining uncertainty: installed GSI timing and arbitrary mixed-case coverage remain untested/backfill-dependent.

## Phase2A final handoff and resume point

- Exact-index regression first returned202instead200; servicee5cf942 fixes it. Final focused39/39, AWS71/71 and actual built import7/7 pass. Full JS still exits1 solely for the same five inherited referral failures;4kyqg tracks them separately.
- AWS1d800a5 is pushed and runtime-clean. A stopped worker's obsolete queued alias edit was removed without touching other work. Final source owns the single alias union; the adapter retains its tested exact seam.
- All required Phase2A native rows carry actual source/local-built evidence at build `phase2a-local-zipa52439ea81ca-servicee5cf942-aws1d800a5`. The tracker remains authoritative; no installed result was re-attested.
- No owned live jobs/coders or hardware claim remain after collection. Timer51 was disarmed at revision2. Helpersu72lo,6ba56,luemz andik0zy are closed; broaderm3i4e/t6ntf remain open. Do not archive this broader plan yet.
- Next executable scope belongs to C4: paired backend/Content/Root source-audio migration and actual normal browser/playback timing proof. Then a separately authorized controlled Spark map using the packaged analyzer/converter and Center window, before any batch. Continuous watchdog/discovery and provider-scoped full cleanup inventory are later work, not implemented or authorized here.
- Existing production final audio stays unchanged until paired cutover. No live metadata migration, deployment, IAM/credentials, model/Spark/bulk, deletion or client implementation occurred in Phase2A. Paying uploads remain untouched.

## Spark prebake lane — started December 11 (Task Lead session on pico, Coordinator C4)

Derrick (08:21 ET via C4) authorized running the prebake on the Sparks, most popular songs first, with a watchdog. Scripts are in `ops/spark-prebake/` (commit b5f4319).

- **What runs:** spark-b runs the deployed worker code (`worker-code/src.tgz` 3ced4533, the same bytes as EC2) from `~/aerobeat-prebake`. Workers use `WORKER_POOL=spark`, so they claim only public BeatSaver priority-0 backfill. EC2 and the launchers ignore that work. Each map gets one analyzed (musicalAnalysis 1.0.0) model run. That run serves ordinary Flow/Boxing and every selected-v1 variant through CPU work only. Only charts are stored; no BeatSaver audio.
- **Pins:** in `pins.env`, matching the Lambda (bsgen 1.5.3, weights 9616d0e0, converter 105a65b55f8c). Change them only when Derrick asks to replace old caches. Older compatible charts count as ready.
- **Watchdog:** `watchdog.mjs` runs a cycle every 10 minutes. It enqueues newly published eligible maps (not NSFW, 8 minutes or shorter), refills the popularity backlog (100 at a time), and restarts up to 4 workers. It re-checks baked maps against BeatSaver. A definite 404, deleted or NSFW result adds a retained tombstone; timeouts count as unknown. State is kept in `watchdog-state.json`.
- **First results:** a controlled 3-map run returned live API cache hits for both the ordinary and the analyzed recipe. The top-200 batch is running with 4 workers, at about 140 maps per hour on one Spark (GB10 GPU about 93%). One map, 3fc, failed the chart sanity check because its notes run past the end of the audio. That is a real data rejection, not a worker fault.
- **Sharing:** CPUs 8–11 on spark-b are reserved for the Blender lane (session ac7c7ec8). The bake workers are pinned to CPUs 0–7 and 12–19.
- **09:45 ET update:** spark-c was added (renderer lane 982755c7 does not use it), so 8 workers now run across spark-b and spark-c. About 235 maps are done with 2 chart-sanity failures (3fc and 19245; follow-up 06yqa). The watchdog popularity offset is 500. Fresh reviews of the output and the watchdog found no blockers, and the watchdog fixes were pushed in 9270912. The m1vj8 enqueue priority fix (AWS e63b8b1, index.js SHA 008f833c) is overlaid on both Sparks, and the temporary hold was removed (1b05e73).
- **Open:** row E3-prebaked-cache-hit, a real-game video of map 570 loading as a cache hit. It waits on 467's zero-prep RC build URL. 467 already has the GET-only tuple (ordinary b53c55e8, analyzed ddb54064).
- **21:32 ET checkpoint (before the Pico migration):** about 3,363 maps baked (spark-b 1,761 + spark-c 1,602) with 58 failures, mostly the 06yqa sanity check. Watchdog popularity offset 3,400. There are 3 correct tombstones: 56631, 56633 and 5663e, each a BeatSaver 404 where the API now returns 410. All bake workers and the watchdog run on the Sparks under setsid and do not depend on the Pico session. Resume point: wait for 467's RC URL, then record the E3 video on map 570 (GET-only tuple already sent). Also wait for Backend2's 3dlvy converter tuple, then re-extract the new src.tgz and update pins.env on both Sparks; that needs CPU reconversion only. No children or jobs are open.
