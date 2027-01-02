# Launch A p21 and C p20

December 23, 2026. Launched after fcb's OK. The commands below have been used; do not run them again.

| Spark | Phase | Started (PM ET) | Supervisor / worker | First song staged | Intake ends Dec 24 |
|---|---|---|---|---|---|
| A | p21 | 9:18:59 | 2824769 / 2824771 | 9714 at 9:20:05 | 8:18:57 PM ET |
| C | p20 | 9:19:06 | 4130787 / 4130789 | 35dac at 9:20:30 | 8:19:04 PM ET |

Code check: the phase and service files on A p20, C p19 and D p17 are identical, and
unchanged since those phases started. The plan records D p17 as 00264fab. That
combined hash was not recomputed, because its exact file order was not found.

Derrick, 8:54 PM ET, relayed by bb75: "I approve new BeatSaver downloads for local
storage and conversion and lift any and all future holds on this". This replaces the
8:04 PM ET stop for A and C. Spark D and all uploads stay with Backend3.

`next-suffix.py` copies the last phase's code, drops the rows it already processed and
any row in `stock-holds.json`, and writes a new 23-hour window. Old phases and their
STOP markers are not changed.

| Spark | From | New | Rows | First | assigned.json SHA-256 |
|---|---|---|---|---|---|
| A | p20 | p21 | 2,956 | 9714 | 418550ae8c47f74f1e7840a0d832bd94595b679ccba2b7f8e23125604e54b196 |
| C | p19 | p20 | 2,975 | 35dac | 8f48f90fb6f238c016e703d72bfe6eb867bbfc2c5de722cb0e098f153b49b8c7 |

## Commands

From `ops/spark-prebake`, first `scp next-suffix.py stock-holds.json dgx-spark-a:/tmp/`
and the same for `dgx-spark-c`. Then run on Spark A:

```bash
set -eu; umask 077
cd ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64
python3 -B /tmp/next-suffix.py . p20 p21 /tmp/stock-holds.json
cd p21
echo "418550ae8c47f74f1e7840a0d832bd94595b679ccba2b7f8e23125604e54b196  assigned.json" | sha256sum -c
export IQ566_STAGE_BATCH=a CHART_BUCKET=aerobeat-charts-843645575621
bash launch.sh offline
bash launch.sh cleared "$(cat gpu-claim)"
```

On Spark C, the same with C's values:

```bash
set -eu; umask 077
cd ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64
python3 -B /tmp/next-suffix.py . p19 p20 /tmp/stock-holds.json
cd p20
echo "8f48f90fb6f238c016e703d72bfe6eb867bbfc2c5de722cb0e098f153b49b8c7  assigned.json" | sha256sum -c
export IQ566_STAGE_BATCH=c CHART_BUCKET=aerobeat-charts-843645575621
bash launch.sh offline
bash launch.sh cleared "$(cat gpu-claim)"
```

To stop a phase: `touch STOP` in its directory. The current song finishes first.

## Later phases

bb75 allows relaunches without a new fcb review while the script, commands and code
stay unchanged. Each failed song is added to `stock-holds.json` first.

- A p21 ended 9:25:18 PM ET: 5 staged, then 143c7 failed the chart sanity check
  (Easy/boxing notes end at 305.3 s, audio at 297.0 s). Held, not retried.
- A p22 started 9:25:57 PM ET, supervisor/worker 2829276/2829278, 2,950 rows, first
  267a staged 9:27:09. assigned.json SHA-256
  `faddb1bf71e4eee6e2303bbc6bc9e3f9d1bfe538134a3c73085ede5890d1ced6`.

Held count, from Backend3: the logs show 45 failed songs before p21. 6e83 and 560f
were later recovered, leaving 43 unresolved. Both stay excluded from replay. With
143c7 the unresolved count is 44.

- C p20 ended 9:43:12 PM ET: 23 staged, then 6424 failed (lane rulebook could not
  fit a route: 127 candidates, 0 accepted). Held, not retried. Unresolved count: 45.
- C p21 started 9:43:35 PM ET, supervisor/worker 4137123/4137125, 2,951 rows, first
  7099 staged 9:44:38. assigned.json SHA-256
  `3be391a8cc6026a94acb1ad93d306247f2c3f9c895f92990525803235aac9629`.

**Spark D stays upload-only** (bb75, 9:46 PM ET). Uploads are the bottleneck, with about
850 songs staged. Ask bb75 again if the staged backlog drops below about 200.

- C p21 ended 9:48:46 PM ET: 4 staged, then 1c67c failed the chart sanity check
  (Easy/boxing notes end at 265.2 s, audio at 241.8 s). Held, not retried. Unresolved
  count: 46.
- C p22 started 9:49:16 PM ET, supervisor/worker 4140094/4140096, 2,946 rows, first
  1bc70 staged 9:50:34. assigned.json SHA-256
  `0550c502f10bead1bf2ecc6daa2a71052a6e3785c3531389375c1506619c61f3`.

143c7 was not a filter miss. It failed at 9:25:18 PM ET and was added to
`stock-holds.json` at 9:25:51 (a11542b). No earlier list containing it was found.

- C p22 ended 9:59:21 PM ET: 8 staged, then 2170 failed the chart sanity check
  (Easy/boxing notes end at 215.8 s, audio at 202.8 s). Held, not retried. Unresolved
  count: 47.
- C p23 started 9:59:42 PM ET, supervisor/worker 4193957/4193959, 2,937 rows, first
  4569e staged 10:00:42. assigned.json SHA-256
  `673d8fe6d9f24c816a95f411b373510524b108241ef5fff31e4c6a1dbe2945a4`.

- A p22 ended 10:19:51 PM ET: 50 staged, then 3f7c1 failed package integrity
  (package[3] flow_content_hash_mismatch, the same class as 534b). Held, not retried,
  no hash bypass. Unresolved count: 48.
- A p23 started 10:24:23 PM ET, supervisor/worker 2910224/2910226, 2,899 rows, first
  30370 staged 10:25:46. assigned.json SHA-256
  `4bb6e0f7e0aa524f77803969c55122a4d71c48545323d3823c2d24bd279da486`.

- A p23 ended 11:28:35 PM ET: 56 staged, then 33558 failed the chart sanity check
  (Easy/boxing notes end at 305.2 s, audio at 268.5 s). Held, not retried. Unresolved
  count: 49.
- A p24 started 11:32:49 PM ET on the current code, supervisor/worker 3008067/3008069,
  2,842 rows, first 4b160 staged 11:34:05. assigned.json SHA-256
  `41b622ca151a6441a33353f3967917b2a4eca473b0114dc9ec5a98bb11850b5f`.

## Spark C p24: hold-and-continue canary (Dec 24, 12:09 AM ET)

- C p23 ended 12:09:30 AM ET: 121 staged, 1 failed. 366e9 is held (notes end 339.6 s, audio ends 332.7 s). Holds file: 83 IDs.
- p24 launched about 12:09:51 AM ET with 2,815 rows; `assigned.json` SHA-256 `29393baf8d794f5f733fbc720ca9db431cc1aa55aa2a324ff0fea7e0d9ae49d9`.
- `service` now links to `../service-a74b30b-hold-length` (tree `8e98383f…`). Phase pin `8003871ca9021b57b52ccaf72e0deed74635513883f1c94cc477857526c6d977`.
- Supervisor 144807, worker 144810. First two songs staged by 12:11:30 AM ET: 115dc, 2cb61.
- No song has been held by the new code yet. Rollback steps are in `2026-12-23-hold-continue-proposal.md`.

## Spark C p25: canary code, relaunch (Dec 24, 12:28 AM ET)

- C p24 ended 12:28:24 AM ET: 17 staged, 1 failed. 6deb is held: "Rulebook Mixed needs 1 eligible real section anchor before the final 30 seconds; found 0". This is not a notes-past-audio failure, so the canary code correctly ended the phase. Holds file: 84 IDs.
- p25 launched about 12:28:40 AM ET with 2,797 rows; `assigned.json` SHA-256 `df5a0f4c4abd608da457a91e271b552a1de4066558d77331e4a6b89c890c9558`. Phase pin `8003871c…`, service `../service-a74b30b-hold-length`.
- Supervisor 149640, worker 149643. First song 28469 staged 12:29:47 AM ET.
- No song has been held by the new code yet.

## Spark A p25: current code, relaunch (Dec 24, 1:44 AM ET)

- A p24 ended 1:44:35 AM ET: 120 staged, 1 failed. 2b779 is held (notes end 357.2 s, audio ends 257.1 s; with tempo changes applied the notes end near 250 s). Holds file: 85 IDs.
- p25 launched 1:44:49 AM ET with 2,721 rows; `assigned.json` SHA-256 `3fa70d371a1c92dfb8a9edba20805575ce5a08f8da8d8e3166bff62760ea6c21`. Phase pin `da7bf139…`, service `../service-a74b30b`.
- Supervisor 3199066, worker 3199068. First song 4171d staged 1:45:46 AM ET.

## Spark A p26: current code, relaunch (Dec 24, 2:02 AM ET)

- A p25 ended 1:59:19 AM ET: 13 staged, 1 failed. 3558c is held: "Rulebook Mixed needs 1 eligible real section anchor before the final 30 seconds; found 0". Holds file: 86 IDs.
- p26 launched about 2:02:05 AM ET with 2,707 rows; `assigned.json` SHA-256 `308b32d8a2bbad8420d6ce8f3b079e059618d4c466cc904c56928154c723be39`. Phase pin `da7bf139…`, service `../service-a74b30b`.
- Supervisor 3262462, worker 3262464. Two songs (c27c, 1da3f) staged by 2:03:28 AM ET.

## Spark A p27: current code, relaunch (Dec 24, 2:29 AM ET)

- A p26 ended 2:27:07 AM ET: 24 staged, 1 failed. 22891 is held: "Musical variants require valid unchanged authored package hashes: package[2]: flow_content_hash_mismatch". This class has been seen before (7626, 3f7c1, 534b, 21592); its cause is still unresolved. The service tree still matched `b8b0c8a5…` before relaunch. Holds file: 87 IDs.
- p27 launched about 2:29:50 AM ET with 2,682 rows; `assigned.json` SHA-256 `aabe8b01466c2783402ccda199c1aa6a72eaed62cb7982d4681c2aa8dc474934`. Phase pin `da7bf139…`, service `../service-a74b30b`.
- Supervisor 3283373, worker 3283376. First song 3dd16 staged 2:30:48 AM ET.

## Spark C p26: canary code, relaunch (Dec 24, 2:36 AM ET)

- C p25 ended 2:33:35 AM ET: 117 staged, 1 failed. fbfc is held: the Python chart generator crashed ("bsgen run failed", inside `make_map`). This failure is in no earlier phase log on A, C or D. Holds file: 88 IDs.
- The cause of the fbfc crash is unknown. The service keeps only the last 2,000 characters of the generator's error output, and the phase log shows even less, ending before the exception itself. No other copy was found in the phase folder, `/tmp` logs or `~/aerobeat-worker`. Finding it would need a replay, which is not approved.
- bb75 approved relaunching C on the same canary code. Stop C and report if the generator crashes on 2 of the next few songs.
- p26 launched about 2:36:31 AM ET with 2,679 rows; `assigned.json` SHA-256 `34b0cd63ce0b8a431d89c868173056c90578ffa43e1f54d437ca25f74ec71160`. Phase pin `8003871c…`, service `../service-a74b30b-hold-length`.
- Supervisor 269359, worker 269362. First song 31d90 staged 2:37:31 AM ET.

## Automatic relaunch (Dec 24)

`ops/spark-prebake/auto-relaunch.sh`, approved by bb75, waits on Pico for one phase to end, then runs the usual steps through `relaunch.sh`. It launches once, only after a known single-song failure, and exits without launching on anything else. It must be armed again for each new phase. fcb's conditions (2:43 AM ET): Spark A only, because C stays manual during the canary; stop after three phases in a row with fewer than 5 songs staged each; log every relaunch in `ops/spark-prebake/auto-relaunch.log`. Disarmed on C, armed on A p27. It has only been dry-run so far.

## Hash mismatch diagnosis (Backend3, read-only)

Likely cause of `flow_content_hash_mismatch` (7626, 3f7c1, 22891, 534b, 21592): `trimPastAudio` removes notes that run slightly past the audio after the package hashes were recorded, so the later hash check fails. Not yet confirmed by a test. Backend3's suggested fix is to trim before the package is finalized, not to relax the check. The songs stay held.

## Spark A p28: first automatic relaunch (Dec 24, 2:47 AM ET)

- A p27 ended 2:47:23 AM ET: 15 staged, 1 failed. 2500b is held (notes end 251.8 s, audio ends 244.0 s). Holds file: 89 IDs.
- The watcher launched p28 by 2:47:31 AM ET, about 8 seconds later, with 2,666 rows; `assigned.json` SHA-256 `2a803d66db382e506cf0021bbe7b08097ee9b0098f06085e30ff46cda2b42d2f`. Phase pin `da7bf139…`.
- Supervisor 3301903, worker 3301904. First song 39038 staged by 2:48:30 AM ET. The watcher is armed again on p28.

## Spark A p29: automatic relaunch (Dec 24, 2:51 AM ET)

- A p28 staged 5, then failed on 328c0 (package[0] `prototype_content_hash_mismatch`, the trimming fault). Held. Holds file: 90 IDs.
- The watcher launched p29 by 2:51:50 AM ET with 2,661 rows; `assigned.json` SHA-256 `002c702b88df18e8a88f7d7bf7c42b8e7005b30f106759243eb5753204329808`. Supervisor 3306402, worker 3306403. First song f8aa staged 2:52:47 AM ET.
- The watcher was not armed on p29 until 2:57 AM ET. Each watcher covers one phase, so the Lead must arm the next one.

## Spark A p30: switched to thuah 1.2.15 (Dec 24, 3:20 AM ET)

- A p29 ended 3:19:08 AM ET: 23 staged, 1 failed. 150d6 is held (notes end 286.5 s, audio ends 222.7 s; near 221 s with tempo changes applied). Holds file: 91 IDs.
- fcb approved thuah for Spark A only. At 3:20:58 AM ET `service` was linked to `../service-a74b30b-thuah`, tree `3bdc1fc7632189984180c7759990b58e86cc55bda999fa51eab5468ad7d29afe`. `../service-a74b30b` is kept for rollback.
- p30 launched by 3:21:01 AM ET with 2,637 rows; `assigned.json` SHA-256 `312c50345fd09658c1d2750637714d45128ba5e44c1e4ea2a882c5265e6251a7`. Phase pin unchanged, `da7bf139…`.
- Supervisor 3370557, worker 3370559. First song 6aac staged 3:22:07 AM ET; all 18 of its variants carry version 1.2.15.
- The watcher is armed on p30 and checks the service tree before relaunching.
- Rollback: link back to `../service-a74b30b`, start a new phase, stop and report.

## Spark A p31: automatic relaunch on thuah (Dec 24, 3:47 AM ET)

- A p30 staged 25, then failed on 1eb8e (no eligible section anchor before the final 30 seconds). Held. Holds file: 92 IDs.
- p31 launched by the watcher with 2,611 rows; `assigned.json` SHA-256 `9938e442f5b616e4234c090fa1da1c89f41337a492571fffaaaa9dfc6602e136`. Service tree `3bdc1fc7…`, phase pin `da7bf139…`. Exact time is in `auto-relaunch.log`.
- Supervisor 3390307, worker 3390317. First song 25790 staged 3:48:20 AM ET. The watcher is armed on p31.

## Spark A p32: automatic relaunch on thuah (Dec 24, 4:05 AM ET)

- A p31 staged 15, then failed on 9d5b (package[0] `flow_content_hash_mismatch`, the note-cutting fault). Held. Holds file: 93 IDs.
- p32 launched by 4:05:34 AM ET with 2,595 rows; `assigned.json` SHA-256 `63cd875694e4c553355ef59513eaa1a9d6722db36a954a3925f44a5a04bca000`. Service tree `3bdc1fc7…`, phase pin `da7bf139…`.
- Supervisor 3462155, worker 3462156. First song 4af1e staged 4:06:37 AM ET. The watcher was re-armed on p32 at about 4:10 AM ET.

## Spark C p27: switched to the no-cut fix (Dec 24, 4:31 AM ET)

- C p26 ended 4:28:32 AM ET: 97 staged, 2 held (2645a, 1b67), 1 failed. 71d6 failed with package[0] `prototype_content_hash_mismatch`, the note-cutting fault. All three are in the holds file: 96 IDs.
- At 4:31:21 AM ET `service` was linked to `../service-a74b30b-nocut`, tree `296a0d1aedf3266a1e6bf03c7bc6bd64fa915e4aee9381875e01d84732d46e43`. `../service-a74b30b-hold-length` is kept for rollback.
- p27 launched by 4:31:23 AM ET with 2,579 rows; `assigned.json` SHA-256 `62aad5618a7f6ee2fd0b82fcdbfe6a45dc0f2c612a6d822ca151ed799d70c565`. Phase pin unchanged, `8003871c…`.
- Supervisor 407153, worker 407155. First song 1f809 staged 4:32:22 AM ET.
- Not proven yet: a real late song held by the no-cut code. Spark A's combined switch waits for that.

## Spark A p33 and p34: automatic relaunches on thuah (Dec 24, 4:44 and 4:48 AM ET)

- A p32 staged 34, then failed on 17e10 (package[2] `flow_content_hash_mismatch`). p33 launched by 4:44:43 AM ET with 2,560 rows; `assigned.json` SHA-256 `7a0e3d8c3a5ba3388dc389b552bea5aac56072d1be3e0631a812235d5610612a`. Supervisor 3512517.
- A p33 ended 4:47:56 AM ET: 3 staged, 1 failed. 2a194 (package[3] `prototype_content_hash_mismatch`). The watcher was not yet re-armed, so the Lead ran the same script by hand.
- p34 launched by 4:48:55 AM ET with 2,556 rows; `assigned.json` SHA-256 `6323eacbce20fefbf33cab14121828a240b6581d36738aab96240e05f01246a1`. Supervisor 3516117.
- Both failed songs are held: 98 IDs. Both hit the note-cutting fault that the combined switch removes.
- p33 was one short phase (under 5 staged). Three in a row stop the watcher.

## Spark C p28: no-cut code, relaunch (Dec 24, 4:55 AM ET)

- C p27 ended 4:55:21 AM ET: 21 staged, 0 held, 1 failed. 11bc7 is held: no eligible section anchor before the final 30 seconds. Holds file: 99 IDs.
- p28 launched by 4:55:56 AM ET with 2,557 rows; `assigned.json` SHA-256 `9807ff8c43c9cc17dcf5415fb1be5102fa8011b9de41be320d6f58aefe531843`. Service tree `296a0d1a…`, phase pin `8003871c…`. Supervisor 460226.
- The no-cut code has not had a real late song to hold yet.

## Spark A p35: automatic relaunch on thuah (Dec 24, 5:12 AM ET)

- A p34 staged 23, then failed on 1a6b5 (no eligible section anchor before the final 30 seconds). Held. Holds file: 100 IDs.
- p35 launched by 5:12:34 AM ET with 2,532 rows; `assigned.json` SHA-256 `67df886b7dab41bbc2925c5f8d1d806a0b98c6cc8d5a999eacf95615e9ede554`. Service tree `3bdc1fc7…`, phase pin `da7bf139…`.
- Supervisor 3594576, worker 3594577. First song 2de67 staged 5:13:11 AM ET. The watcher is armed on p35.

## Spark A p36: automatic relaunch on thuah (Dec 24, 5:31 AM ET)

- A p35 staged 17, then failed on 131da (package[0] `prototype_content_hash_mismatch`, the note-cutting fault). Held. Holds file: 101 IDs.
- p36 launched by 5:31:04 AM ET with 2,514 rows; `assigned.json` SHA-256 `a7f40c75bafce513a53dd20a447204a22b66efcc8e5ca3640709e2fab3da21b9`. Service tree `3bdc1fc7…`, phase pin `da7bf139…`.
- Supervisor 3610197, worker 3610198. First song be25 staged 5:32:29 AM ET. The watcher is armed on p36.

## Spark A p37: automatic relaunch on thuah (Dec 24, 5:44 AM ET)

- A p36 staged 12, then failed on 25297 (notes end 342.1 s, audio ends 288.2 s; near 278 s with tempo changes applied). Held. Holds file: 102 IDs.
- p37 launched by 5:44:53 AM ET with 2,501 rows; `assigned.json` SHA-256 `053c8892af8aa412e29b7e0348a54897c756d83e06ec134bc07c7f90a63be552`. Service tree `3bdc1fc7…`, phase pin `da7bf139…`.
- Supervisor 3618553, worker 3618554. First song 37ace staged 5:46:05 AM ET. The watcher is armed on p37.

## Spark A p38: automatic relaunch on thuah (Dec 24, 6:37 AM ET)

- A p37 staged 50, then failed on e306 (no eligible section anchor before the final 30 seconds). Held. Holds file: 103 IDs.
- p38 launched by 6:37:50 AM ET with 2,450 rows; `assigned.json` SHA-256 `e5828684f60a3fd6e146d7a2c083277cf0132683620ec4b1a66242aff03da3f0`. Service tree `3bdc1fc7…`, phase pin `da7bf139…`.
- Supervisor 3694920, worker 3694921. Two songs staged by 6:39:13 AM ET. The watcher is armed on p38.

## Spark A p39: combined switch (Dec 24, 7:04 AM ET)

- A p38 ended 7:04:45 AM ET: 26 staged, 1 failed. 4fbc (package[1] `flow_content_hash_mismatch`, the note-cutting fault) is held. Holds file: 104 IDs.
- At 7:04:56 AM ET `service` was linked to `../service-a74b30b-thuah-nocut`, tree `b3bc271dfc6e9d645f8fa4c59b758301af261a329677dbee94f6ef99bf5b86cb` (thuah 1.2.15, hold-and-continue, length fix, no-cut). Phase pin `8003871c…`.
- p39 launched by 7:04:58 AM ET with 2,423 rows; `assigned.json` SHA-256 `94d885a0823440b4c031090bd813e11fd6ef8b9046454a0f737c82cf71b8f1d7`. Supervisor 3757560, worker 3757570.
- First song 1f18c staged 7:07:12 AM ET with all 18 variants on 1.2.15. It took over 2 minutes, so the one-time script's 100-second check found no journal and exited 1. The switch itself had succeeded.
- The reviewed watcher is armed on p39 with the new pin and tree.
- Rollback: link back to `../service-a74b30b-thuah`, restore the old `gpu-split.mjs` and `pilot.mjs`, new phase, stop and report.
- Not seen yet: a real late song held on Spark A.

## Spark A p40: automatic relaunch on the combined code (Dec 24, 8:05 AM ET)

- A p39 staged 55, held 2 (28d0c; 216b1, notes end 380.171 s, audio ends 377.968 s), then failed on 126c2 (no eligible section anchor before the final 30 seconds). All three are in the holds file: 107 IDs.
- p40 launched by 8:05:32 AM ET with 2,365 rows; `assigned.json` SHA-256 `aa83d77787a6b69e742ba7fdeef1eecfbcd9cc9dabd52762d8211c74c3985b75`. Service tree `b3bc271d…`, phase pin `8003871c…`.
- Supervisor 3839637, worker 3839638. First song 3067c staged 8:07:08 AM ET. This was the first real relaunch by the held-row watcher; it is armed on p40.

## Spark C p29: combined switch (Dec 24, 10:05 AM ET)

- C p28 ended by itself at 10:05:39 AM ET: 282 staged, 5 held (2de02, 2dd2a, 7bc, 8154, 2cca1), 1 failed. 47595 had no eligible section anchor before the final 30 seconds. All six are in the holds file: 113 IDs.
- bb75 and fcb had approved ending p28 early with a STOP file. It was not needed and none was written.
- At 10:05:46 AM ET the one-time script linked `service` to `../service-a74b30b-thuah-nocut`, tree `b3bc271dfc6e9d645f8fa4c59b758301af261a329677dbee94f6ef99bf5b86cb`. Phase pin `8003871c…`. A and C now run the same code.
- p29 launched by 10:05:49 AM ET with 2,269 rows; `assigned.json` SHA-256 `8c109d53c573713bba893b5524bf2af3c03175a496d6e7d10276256997d66f45`. Supervisor 755496, worker 755498. First song 98c2 staged.
- Rollback: link back to `../service-a74b30b-nocut`, new phase, stop and report.
- C still relaunches by hand: `auto-relaunch.sh` accepts Spark A only.

## Spark C p30: relaunch by hand (Dec 24, 10:26 AM ET)

- C p29 ended 10:22:32 AM ET: 16 staged, 0 held, 1 failed. db0a: "Lane rulebook cannot fit an outward/return route around higher-priority windows and genuine moments: candidates=126 accepted=1". Held. Holds file: 114 IDs.
- The watcher correctly refused, because this failure type is not on its list. C was idle about 4 minutes.
- Not new and not from the combined code: 260e6 (C p12) and 6424 (C p20) failed the same way on Dec 23, before the switch. The file that throws it is unchanged, and lane planning runs before the 1.2.15 stance step.
- p30 launched by 10:26:34 AM ET with 2,252 rows; `assigned.json` SHA-256 `d5457a22e753312590edd53e2a2ac6387a69a34212f17c3fa9598c1a77e22b40`. Service tree `b3bc271d…`, phase pin `8003871c…`. Supervisor 765536. The watcher is armed on p30.

## Spark C p31: automatic relaunch (Dec 24, 10:47 AM ET)

- C p30 staged 15, held 1 (42896, notes end at 539.367s, audio ends at 281.547s), then failed on 37a57 (no eligible section anchor before the final 30 seconds). Both are held. Holds file: 116 IDs.
- p31 launched by 10:47:33 AM ET with 2,235 rows; `assigned.json` SHA-256 `21dd2a5dd2d345c079ff02a4733b7c33a02a8a9a949e4cc6cf8b0414fe067415`. Service tree `b3bc271d…`, phase pin `8003871c…`.
- Supervisor 770196, worker 770197. First song 4b461 staged 10:48:01 AM ET. This was the watcher's first real relaunch on C; it is armed on p31.

## Outage: Sparks A to D and Chip unreachable (Dec 24, from about 11:15 AM ET)

- Pico, Cookie and Byte all time out; Tailscale shows all five offline. Cause unknown (network or power).
- Both relaunch watchers on Pico exited with connection timeouts. Nothing was launched by them after C p31.
- Last readings, 10:49 AM ET: A p40 156 staged (tree `b3bc271d…`), C p31 3 staged (tree `b3bc271d…`).
- When they return, before launching anything: check boot time, `readlink service`, the service tree, the last phase's journal and log ending, the guard socket, STOP files, the GPU and free memory. Then re-arm: A with `/tmp/auto-switch-allow.sh a p40 3839637` if p40 is still running, C with `auto-relaunch.sh c p31 770196 …`.
- After a reboot or an unfamiliar ending, report to bb75 before relaunching.

## Recovery: Spark A p41 and C p32 (Dec 24, 12:00 PM ET)

- The house wifi went down at about 11:15 AM ET (Derrick). A and C did not reboot. Both were reachable again at 11:58 AM ET.
- Both phases ended on a failed name lookup (`getaddrinfo EAI_AGAIN dynamodb.us-east-1.amazonaws.com`), not a song fault: A p40 at 11:15:25 AM ET on 4a624, C p31 at 11:15:59 AM ET on 25561.
- A p40: 180 staged, 3 held (7d84, aebd, 5585). C p31: 26 staged, 0 held.
- 4a624 and 25561 are on the holds file only because of the no-retry rule. Neither has output. Re-queueing them needs approval. Holds file: 121 IDs.
- Checked before launch: boot times, trees, guard sockets, no STOP files, memory, disk, no other phase running, and 4 good lookups each to AWS and BeatSaver.
- A p41 launched by 12:00:20 PM ET, 2,181 rows, `assigned.json` SHA-256 `60702f2ea269f3928187571067a4a9d2c42eb429660ea701fb4421f800d128a7`, supervisor 61787. First song 2c355 staged 12:01:24 PM ET.
- C p32 launched by 12:00:26 PM ET, 2,208 rows, `assigned.json` SHA-256 `8b160d61a7b463273f2dd0a11a0fc8c00e138323d18c13cd262f26dcfd3031c8`, supervisor 966946. First song 3dcba staged 12:01:18 PM ET.
- Both on `b3bc271d…`, pin `8003871c…`. A's allowance switch is armed for the end of p41; C's watcher is armed on p32.
- D's upload cycle gpu1798128059 lost its connection too: 735c is marked `uncertain` (`OBJECT_UNRESOLVED`). Backend3 owns that.

## Spark C p33: automatic relaunch (Dec 24, 3:01 PM ET)

- C p32 staged 170, held 3 (3e591, 2b4da, 8b3f), then failed on 4b48f (no eligible section anchor before the final 30 seconds). All four are held. Holds file: 125 IDs. 8b3f is 144.3 s late, so it does not join the re-queue.
- p33 launched by 3:01:03 PM ET with 2,034 rows; `assigned.json` SHA-256 `309f97f7777fdf89988d2826b1d1d365aaf660d874175dbcea5a82b0cd3cf2e9`. Service tree `b3bc271d…`, phase pin `8003871c…`.
- Supervisor 1841922, worker 1841923. First song 2124a staged 3:01:40 PM ET. The watcher is armed on p33.

## Spark A p42: 0.25 s allowance switch (Dec 24, 5:58 PM ET)

- A p41 staged 323, held 10, then failed on 35555 (no eligible section anchor before the final 30 seconds). All 11 are in the holds file: 136 IDs.
- At 5:58:20 PM ET `service` was linked to `../service-a74b30b-allow`, tree `8fd1cef5cb5d4f71a75cb7a470508f64ceea926b41fde3ece513cf05438345ef`. `../service-a74b30b-thuah-nocut` is kept for rollback.
- p42 launched by 5:58:28 PM ET with 1,847 rows; `assigned.json` SHA-256 `5d9dc743e3774919550837fe8a6dadfd1040106f36323f8c3d53ce413528bf02`. Phase pin `8003871c…`. Supervisor 3157376, worker 3157377. First song 3bead staged 5:59:27 PM ET.
- Armed for p42's end: `/tmp/requeue-launch.sh`, which launches p43 with 28d0c, 7d84, aebd, c37c and 4a624 first. If it stops, check that those five IDs are back on the holds file unless p43 launched.

## Spark A p43: approved re-queue (Dec 24, 6:48 PM ET)

- A p42 staged 47, held 0, then failed on 2664e (no eligible section anchor before the final 30 seconds). Held.
- p43 launched by 6:48:58 PM ET with 1,804 rows, starting with 28d0c, 7d84, aebd, c37c and 4a624. Those five were released from the holds file for this one try: 132 IDs. `assigned.json` SHA-256 `539d879af8fb93424ec54c190e5b750424e7aac27a569547026a84e6105d796f`.
- Service tree `8fd1cef5…`, phase pin `8003871c…`. Supervisor 3561945, worker 3561962. The watcher is armed on p43 with the new tree.
- 28d0c staged by 6:50:09 PM ET: last note 30.6 ms after the audio, present in all 18 variants (`late-proof.py`).

## Spark C p34: 0.25 s allowance switch (Dec 24, 7:22 PM ET)

- C p33 staged 241, held 10, then failed on 1dddd (no eligible section anchor before the final 30 seconds). All 11 are in the holds file: 143 IDs.
- At 7:22:20 PM ET `service` was linked to `../service-a74b30b-allow`, tree `8fd1cef5cb5d4f71a75cb7a470508f64ceea926b41fde3ece513cf05438345ef`. `../service-a74b30b-thuah-nocut` is kept for rollback. A and C run the same code.
- p34 launched by 7:22:28 PM ET with 1,782 rows; `assigned.json` SHA-256 `9e00e48b6bd1154e9b46961f80d54eb3bee9fe356e94ae73f13f9492ed5b47a8`. Phase pin `8003871c…`. Supervisor 3097303, worker 3097304. First song 25f87 staged 7:23:25 PM ET.
- Armed for p34's end: `/tmp/requeue-launch.sh`, which launches p35 with 2dd2a, 1310f, 3e591, 24550, 27b73, 2b4da, 2e1ca, 16a0f and 25561 first. If it stops, check that those nine IDs are back on the holds file unless p35 launched.

## Spark C p35: relaunched by hand (Dec 24, 11:15 PM ET)

- C p34 staged 202, held 6 (4b5b8, 3debc, 293ea, 16aaa, 2898a, 1e60e), then failed on 53153 at 11:14:46 PM ET with "No unique queued job or intake closed". The watcher doesn't know that message, so it stopped without launching or changing holds.
- Cause, checked read-only: the intake window was open (it closes Dec 25, 6:22 PM ET), and the queue has no job for 53153's current version. BeatSaver shows that version was published Dec 18, so the likely reason is that the song was updated after it was queued. The song staged just before it, 4394b, still has its one usable job.
- 53153 and the six held songs were added to the holds file: 150 IDs. 53153 needs a new queue job before it could ever convert.
- p35 launched by 11:15:56 PM ET with 1,573 rows, starting with 300d2 (staged). `assigned.json` SHA-256 `0948239a9bf6323cc2d050c393ac19d7876c13a05712afa00afae35036c9c331`. Service tree `8fd1cef5…`, phase pin `8003871c…`. Supervisor 53154, worker 53182.
- The nine approved re-queues did not run in p35. `/tmp/requeue-launch.sh` is armed to launch them first in p36.

## Watcher: "No unique queued job" case (Dec 24, 11:24 PM ET, reviewed, installed 11:25 PM ET with bb75 OK)

- bb75 approved adding this failure to `auto-relaunch.sh`: hold the song, relaunch, and run any armed re-queues. bb75 said to deploy between phases.
- Patch: `ops/spark-prebake/auto-relaunch-nojob.patch`. Patched file SHA-256 `8579eee2b87fe46c25663a2fa01fcf0113ee5cf5c48d70269cd2e025d57a1c83`, at `/tmp/nojob/auto-relaunch.sh` on Pico. It accepts the message only if intake was still open when the phase ended.
- A fresh reviewer gave GO after running old and new checks on all 35 C phases: only p34 is judged differently.
- Install by rename, never in place. If this message ends two phases in a row, check the queue before re-arming, because a queue-wide fault gives the same message.

### Songs with no queue job for their current version (bb75 decides on re-queuing)

| Song | Spark, phase | Found | BeatSaver version published |
|---|---|---|---|
| 53153 | C p34 | Dec 24, 11:14 PM ET | Dec 18 (likely updated after it was queued) |

## Spark A p44: converter 1.2.16 (Dec 24, 11:59 PM ET)

- A p43 staged 288, held 6 (8a5b, 6f2a, 3b2ad, 3f862, 1e295, 21798), then failed on 2565f (no eligible section anchor before the final 30 seconds). All seven are in the holds file: 157 IDs.
- At 11:59:23 PM ET `service` was linked to `../service-a74b30b-cg6at`, tree `f7c2dfcb9a764d913cc5100559fb351bca62e448f5148093807adc2bc89f9b22`. Rollback: `../service-a74b30b-allow` (`8fd1cef5…`) with `/tmp/auto-rollback-cg6at.sh`. C stays on the allow tree.
- p44 launched 11:59:33 PM ET with 1,509 rows; `assigned.json` SHA-256 `ce2de91acbf396319599f4b0c87d509b709cc0a21766147a14626b7b672fe6bd`. Phase pin `8003871c…`. Supervisor 1788806, worker 1788807. First song 35b8b staged 12:01:00 AM ET.
- bb75's guard applies from p44: see the end of `2026-12-24-hold-past-audio.md`.

## Spark A p45: automatic relaunch on 1.2.16 (Dec 25, 12:28 AM ET)

- A p44, the first 1.2.16 batch, staged 24, held 1 (ace1), then failed on 890a ("Lane rulebook cannot fit…", candidates=126 accepted=0). 890a is 146 s, outside bb75's 60–120 s count, which stays 0 of 3. Whether it also fails on 1.2.15 is untested. Holds file: 159 IDs.
- p45 launched 12:28:38 AM ET with 1,483 rows, first song 1f095 (held, 0.5 s late). `assigned.json` SHA-256 `595680f23083547f6281c4949ce3f65d88d389ebf0d269c2a9d0118eab48617a`. Tree `f7c2dfcb…`, pin `8003871c…`. Supervisor 1908600, worker 1908602.
- Two relaunches since 11:59:33 PM ET. `/tmp/auto-rollback-cg6at.sh a p45 1908600` is armed until 12:59:33 AM ET; after that, swap in the plain watcher with tree `f7c2dfcb…`.

## Spark A p46: rolled back to converter 1.2.15 (Dec 25, 12:44 AM ET)

- A p45 staged 13, held 2 (1f095, 1dbf7), then failed on 29ee8 at 12:43:57 AM ET ("Lane rulebook cannot fit…", candidates=77 accepted=0). Holds file: 162 IDs.
- That would have been the third relaunch on 1.2.16 within an hour, so bb75's guard applied. `service` was linked back to `../service-a74b30b-allow` (tree `8fd1cef5…`) at 12:43:59 AM ET.
- 1.2.16 totals (p44 and p45): 37 staged, 3 held for late notes, 2 failed on lanes (890a, 29ee8). `../service-a74b30b-cg6at` stays on A but is not linked.
- p46 launched 12:44:06 AM ET with 1,467 rows, first song 30b02 staged. `assigned.json` SHA-256 `ab87b0aa173668b7e05c6f0670d61ff5ebb5443869ee886544eca1c87cf4d0ec`. Pin `8003871c…`. Supervisor 1975692, worker 1975693. Plain watcher armed about 1 AM ET.
- Next: 5824's converter 1.2.17 (marks lanes unavailable when no route fits), after review, at a phase end with the same guard.

## Spark C p36: approved re-queues (Dec 25, 2:29 AM ET)

- C p35 staged 174, held 5 (40574, 48b32, 1d9ee, 4dc11, 46e68), then failed on 40c6b (no eligible section anchor before the final 30 seconds). All six are held.
- p36 launched 2:29:58 AM ET with 1,402 rows, starting with 2dd2a, 1310f, 3e591, 24550, 27b73, 2b4da, 2e1ca, 16a0f and 25561. Those nine were released from the holds file for this one try: 159 IDs. `assigned.json` SHA-256 `5147ca481467faf75561413996ffa8a898ccd729ad143383f098b65d77ece3d4`.
- Converter 1.2.15, tree `8fd1cef5…`, pin `8003871c…`. Supervisor 994617, worker 994619. Plain watcher armed.

## Spark C p37 and the nine re-queues (Dec 25, 2:33 AM ET)

- C p36 staged 3, held 1 (24550), then failed on 27b73 at 2:33:46 AM ET (no eligible section anchor before the final 30 seconds). Holds file: 161 IDs.
- p37 launched automatically 2:33:58 AM ET with 1,397 rows, first song 2b4da. `assigned.json` SHA-256 `6a17f42e5bf3124e7d89431313e2887bcfc912cd56f8113980c7a9b7d3a284d3`. Converter 1.2.15, tree `8fd1cef5…`, pin `8003871c…`. Supervisor 1013507, worker 1013508. Plain watcher armed.
- Re-queue result: seven staged (2dd2a, 1310f, 3e591 in p36; 2b4da, 2e1ca, 16a0f, 25561 in p37). `late-proof.py` found every late note in all 18 variants of the six late songs.
- 24550 and 27b73 are now held permanently (second hold or failure). 24550's first hold message named only its boxing chart, 0.175 s late; its flow chart ends 0.67 s late, over the 0.25 s limit. A hold message may not name the latest chart, so check the `generated(...)` end times before listing a song for re-queue.

## Spark C p38: relaunched by hand after a network error (Dec 25, 4:31 AM ET)

- C p37 staged 78, held 0, then ended at 3:56:30 AM ET on 1c2fd with "socket hang up" (`ECONNRESET`, one attempt, AWS SDK error). Network errors are deliberately not on the watcher's list, so it stopped without launching.
- C was idle for about 35 minutes: the watcher's exit notice reached the Lead only at the 4:30 AM ET scheduled wake. Scheduled waits are now 15 minutes or less.
- Before relaunching: DynamoDB and BeatSaver each answered 6 of 6 requests from both Sparks, A kept staging, and there was no STOP or memory trip.
- 1c2fd is on the holds file (162 IDs) although the song itself did nothing wrong. It is a candidate for one `:network` re-queue if bb75 approves.
- p38 launched 4:31:02 AM ET with 1,318 rows, first song 24252 staged. `assigned.json` SHA-256 `d7d04370b39e7967e70335432f7cb8df23b6acba7ca8e9bbe039bbed2926890a`. Converter 1.2.15, tree `8fd1cef5…`, pin `8003871c…`. Supervisor 1592448, worker 1592453. Plain watcher armed.
- 1c2fd: bb75 approved one retry at the start of C's next phase (4:35 AM ET). `requeue.py` now also accepts the exact message "Error [TimeoutError]: socket hang up" for `:network` (SHA-256 `6eb8247d…`; fresh review GO, bb75 GO 4:40 AM ET). `/tmp/requeue-launch.sh c p38 1592448 1c2fd=p37:network` is armed for p39. A second failure is permanent.
- bb75's rule for a single network error: probe connectivity, relaunch without waiting, and report it in the hourly status.

## Spark A p47: converter 1.2.17, switched by hand (Dec 25, 5:03 AM ET)

- A p46 staged 219, held 6 (1a3c7, 20d8c, 4f42a, 6ea0, 2756b, 37555), then ended at 4:48:15 AM ET on 1db11 with "socket hang up" (`ECONNRESET`), the same error as C p37 at 3:56 AM ET. All seven are held: 169 IDs. 1db11 is a candidate for one `:network` re-queue if bb75 approves.
- The armed switch script stopped, as designed, because it doesn't accept network errors. A was idle about 15 minutes.
- DynamoDB and BeatSaver answered 6 of 6 requests from A; C kept converting; no STOP or memory trip.
- The same switch steps were then run by hand: `service` linked to `../service-a74b30b-cg17` at 5:03:15 AM ET, tree `ca662122be3f5347bb84c5ee36e43c3255714e443062dd0088a4aa1cca1cf6fd`. Rollback: `/tmp/auto-rollback-cg17.sh`, back to `service-a74b30b-allow`.
- p47 launched 5:03:18 AM ET with 1,241 rows, first song 29d11 staged. `assigned.json` SHA-256 `1911d48fd42d14c38030fa72e7998c838f0b71783331188360c6d199df904a37`. Pin `8003871c…`. Supervisor 3265041, worker 3265042. Plain watcher armed. bb75's guard applies from this launch.
- bb75 (5:05 AM ET): the manual 1.2.17 switch stands, no rollback armed. 1db11 gets one re-queue at the start of A's next phase; a second failure is permanent.
- bb75 also approved automatic relaunch after a single network error: probe first, at most 2 an hour per Spark, armed re-queues included, fresh review off Pico, installed between phases, each one reported hourly. Patch: `ops/spark-prebake/auto-relaunch-network.patch` (patched file `a0f0eb72…`), in review, not installed. Its cap is stricter: it refuses if 2 phases of any kind started on that Spark in the past hour.
- Network-error watcher `a0f0eb72…` installed about 5:11 AM ET, mid-phase with bb75's OK, after a fresh review GO. bb75 accepted the stricter cap. `/tmp/requeue-launch.sh` (`366458a8…`) now takes the service tree from `TREE`; set it for A.
- Armed: A p47 with 1db11 first in p48 (tree `ca662122…`), and C p38 with 1c2fd first in p39.

### Network check on A, C and D (Dec 25, 5:11 AM ET, read-only)

- All three share one wifi network, one router (192.168.86.1) and one public IP.
- D's resets are not new: every upload cycle since 10 PM ET Dec 23 logged some, usually 75–125 lines an hour, no rise tonight. D mostly survives by retrying; A and C make one attempt per AWS call, so one drop ends a phase.
- Wifi reconnects (A about 25, C about 34 since 9 PM ET) don't line up with the two failures, and D gets resets without reconnecting. Cause unknown: router, provider, AWS or connection reuse.

## Spark A p48: 1db11 re-queued (Dec 25, 6:02 AM ET)

- A p47, the first 1.2.17 batch, staged 57, held 1 (35a92, 0.4 s late), then failed on 50152 (no eligible section anchor before the final 30 seconds). No lane failures and no `lane-fallback` lines. Songs too short for lanes log nothing, so they are not counted. Holds file: 170 IDs.
- p48 launched automatically 6:02:54 AM ET with 1,183 rows, 1db11 first. 1db11 staged. `assigned.json` SHA-256 `23259187c48cb8a845debc75a2160e705fd9738348cd2f5caf16db29e5051c4d`. Converter 1.2.17, tree `ca662122…`, pin `8003871c…`. Supervisor 3565106, worker 3565108. Plain watcher armed.

## Spark A p49 (Dec 25, 6:11 AM ET)

- A p48 staged 9, held 0, then failed on 3d3dc (no eligible section anchor before the final 30 seconds). No lane failures and no `lane-fallback` lines, but only 10 songs. Holds file: 171 IDs.
- p49 launched automatically 6:11:19 AM ET with 1,173 rows, first song 41c8c staged. `assigned.json` SHA-256 `0c1583fc02a60dc26812be63415ac45d054c0b879ca3d7f98005c72532c71574`. Converter 1.2.17, tree `ca662122…`, pin `8003871c…`. Supervisor 3600652, worker 3600653.
- Launches at 6:02:54 and 6:11:19 AM ET, so another before 7:02:54 would break bb75's guard. `/tmp/auto-rollback-cg17.sh a p49 3600652` is armed until then; after that, swap in the plain watcher.
- C's 1.2.17 switch is not armed: bb75 was asked whether a 10-song p48 is enough.

## Spark C stopped: second generator crash (Dec 25, 9:22 AM ET)

- C p38 staged 268, held 5 (35a91, aaf6, 72d8, 20fff, 32262), then ended at 9:22:33 AM ET on 19496: "bsgen run failed", inside `make_map`. The visible stack matches fbfc (C p25), but both logs are cut off before the exception.
- The launcher stopped on an unknown failure; nothing was launched and the holds file is unchanged. bb75's rule for a second generator crash is to stop C and ask. C is waiting for bb75.
- Asked: relaunch as p39 (19496 held, 1c2fd first, 1.2.15), and run the approved private fbfc generator-only rerun first.
- To add to the holds file on relaunch: 19496 and the five held songs. Release 1c2fd.

## Spark C p39 and p40, and the generator crash explained (Dec 25, 9:36 AM ET)

- bb75 approved both steps. The private fbfc rerun took 19 seconds: one download, generator step only, audio folder deleted, nothing stored, fbfc stays held. Text output only: `~/aerobeat-scratch/fbfc-diag.log` on C.
- Real error: `IndexError: list index out of range` in `bar_repeat`, `bsgen/rhythm.py` line 388 (SHA-256 `34d3b175…`, same on A and C). It takes the most common bar in each 55-bar window and crashes if all 55 bars are empty. Reproduced with no song data: two notes 55 bars apart pass, 56 bars apart crash. Sent to 5824 for a fix; installing one needs a review and bb75's GO.
- At fbfc's detected 256 BPM, 55 bars is about 52 seconds. 19496 is also 256 BPM with the same visible stack, so the same cause is likely but not proven.
- p39 launched 9:36:43 AM ET with 1,045 rows on converter 1.2.15 and 1c2fd first. 1c2fd staged. 19496 and p38's five late songs were held. `assigned.json` SHA-256 `d7546acb719d24305f351170f0101b6dbf104df34a722367ef6dde4c7202bba0`. C was idle 14 minutes.
- p39 ended at 9:38:28 AM ET on 2107a (no eligible section anchor before the final 30 seconds): 1 staged, 1 failed. Holds file: 177 IDs.
- A's 1.2.17 marks at 9:38 AM ET: 252 staged, 0 lane failures, 2 songs losing lanes. The armed switch linked C to `../service-a74b30b-cg17` at 9:38:36 AM ET, tree `ca662122be3f5347bb84c5ee36e43c3255714e443062dd0088a4aa1cca1cf6fd`. Rollback: `/tmp/auto-rollback-cg17-c.sh`.
- p40 launched 9:38:44 AM ET with 1,043 rows, first song 24b32. `assigned.json` SHA-256 `cd3dc8b628c3579bc06ca22fbfb5a46d177d991cf444edbcaf7213d0799a5eff`. Pin `8003871c…`. Supervisor 3135596, worker 3135597. Plain watcher armed. bb75's 1.2.17 guard applies to C from p40.

### Generator fix armed on A and C (Dec 25, 9:55 AM ET)

- 5824's fix (`fix/bar-repeat-empty-window` `510a70b`): an all-empty 55-bar window counts as 0 repeats. New `rhythm.py` SHA-256 `5b4e363c47354daa1eda9adf9de9de01c0d0bb96ce4e8c4ec8f19f0b58d94399`; generator version stays 1.5.3. Fresh review GO; bb75 GO for the fix, the install step and the `:generator` re-queue option.
- Staged on both Sparks as `~/aerobeat-worker/rhythm.py.5b4e363c`. The install runs at a phase end, refuses while a producer runs, and keeps the old file as `~/aerobeat-worker/rhythm.py.34d3b175`.
- A: `/tmp/fix-relaunch.sh a p49 3600652`. C: `/tmp/requeue-launch.sh c p40 3135596 fbfc=p25:generator 19496=p38:generator` with `TREE=ca662122…`, so both retries go first in p41. A second failure of either is permanent.
- If a phase first ends on this same crash, the watcher stops: hold the song, install the fix by hand with the same steps, then relaunch.
- If the install works but the relaunch fails after the holds commit, finish by hand; don't rerun the script.
- Open: C's four idle workers use `~/aerobeat-prebake/bsgen`, which has the same bug, and `setup-gpu-worker.sh` would overwrite the fix unless its source includes it. Legacy copies stay untouched (bb75).
- bb75 (9:55 AM ET): installing the fix by hand is fine if a phase ends on this same crash. Leave C's `~/aerobeat-prebake/bsgen` alone while its four workers are idle; 5824 patches it after the merge. **Those workers must not be restarted before that copy is patched.** 5824 also merges `510a70b` into the source `setup-gpu-worker.sh` installs from; don't rerun that script on A or C until then.
- Both follow-ups done by 5824 and checked at 9:57 AM ET. C's `~/aerobeat-prebake/bsgen` copy has the fix (`5b4e363c…`), so the restart restriction above is lifted. `bsgen` `main` is at `510a70b` on GitHub and in Pico's `aerobeat/gambit-bsgen` checkout, which `setup-gpu-worker.sh` copies from by default, so a rerun from Pico keeps the fix. Legacy copies are untouched.

## Spark A p50: generator fix live (Dec 25, 10:39 AM ET)

- A p49 staged 242, held 6 (3d98, 31e04, 1a4b5, 42d0c, 176bc, 37f6b), then failed on 24990 at 10:39:37 AM ET (no eligible section anchor before the final 30 seconds). No lane failures; 1aac7 and 4999b lost some lanes. Holds file: 184 IDs.
- The generator fix was installed at 10:39:40 AM ET: live `rhythm.py` is `5b4e363c…`. Old file kept as `~/aerobeat-worker/rhythm.py.34d3b175`.
- p50 launched 10:39:49 AM ET with 924 rows, first song 29dfe staged. `assigned.json` SHA-256 `58943278b652619e715e06e70d3feb099d35b2d424c667ef0f0fda487515c67b`. Converter 1.2.17, tree `ca662122…`, pin `8003871c…`. Supervisor 713370, worker 713397. Plain watcher armed.

### Re-arm after Pico's DSH restart (announced Dec 25, 10:51 AM ET)

First check for a half-finished relaunch: a new phase folder, the live `rhythm.py` hash, and the last holds commit. Don't rerun a script after its holds commit is pushed; finish by hand.

- A, from `.e5-song-service`: `bash ops/spark-prebake/auto-relaunch.sh a p50 713370 8003871ca9021b57b52ccaf72e0deed74635513883f1c94cc477857526c6d977 ca662122be3f5347bb84c5ee36e43c3255714e443062dd0088a4aa1cca1cf6fd`
- C: `TREE=ca662122be3f5347bb84c5ee36e43c3255714e443062dd0088a4aa1cca1cf6fd bash /tmp/requeue-launch.sh c p40 3135596 fbfc=p25:generator 19496=p38:generator`

## Spark C p41: generator fix live, both retries done (Dec 25, 12:50 PM ET)

- Pico's DSH restarted at 10:54 AM ET and killed both watchers. Both were re-armed at 11:10 AM ET; no phase had ended meanwhile.
- C p40 staged 177, held 3 (28b71, 4c847, 392a4), then ended at 12:45:19 PM ET on 440ae: "bsgen run failed" inside `make_map`, still on the old generator. The visible stack matches fbfc's; the exception itself is cut off. No lane failures; 3de49 lost its lanes.
- The launcher stopped on the unknown failure as designed. As bb75 agreed at 9:55 AM ET, 440ae was held and the same steps were run by hand (`/tmp/requeue-hand-p41.sh`: the launcher with only its ending check replaced by the known IDs). Holds file: 186 IDs.
- The generator fix was installed on C at 12:45:51 PM ET: live `rhythm.py` is `5b4e363c…`.
- p41 launched 12:45:57 PM ET with 864 rows, fbfc and 19496 first. `assigned.json` SHA-256 `8702dee37273918a8dd840c90a8378b2a402017adbe336f8b5ed6bb9409688e6`. Tree `ca662122…`, pin `8003871c…`. Supervisor 4071242, worker 4071244. Plain watcher armed. C was idle 38 seconds.
- Retries: fbfc staged. 19496 no longer crashes but was held for late notes, so it is now permanently held; add it to the holds file at the next relaunch.
- 440ae: bb75 approved one `:generator` retry, first in p42; a second failure is permanent. Armed at 12:52 PM ET in place of the plain watcher: `TREE=ca662122be3f5347bb84c5ee36e43c3255714e443062dd0088a4aa1cca1cf6fd bash /tmp/requeue-launch.sh c p41 4071242 440ae=p40:generator`.

## Watchers run as their own services on Pico (Dec 25, 1:50 PM ET)

Pico's DSH restarted again at 1:21 PM ET and killed both watchers (re-armed 1:39 PM ET, no phase had ended). bb75 approved moving them out of the DSH service. The scripts are unchanged; a fresh review said GO.

Run from the `.e5-song-service` root in bash. This is now the way to arm every watcher:

```bash
PIN=8003871ca9021b57b52ccaf72e0deed74635513883f1c94cc477857526c6d977 TREE=ca662122be3f5347bb84c5ee36e43c3255714e443062dd0088a4aa1cca1cf6fd
OPTS="-p Restart=on-abnormal -p RestartSec=10 -p StartLimitIntervalSec=600 -p StartLimitBurst=3 -p MemoryMax=256M -p MemorySwapMax=0"
# plain watcher
systemd-run --user --unit=aero-watch-a-p50 --working-directory=$PWD $OPTS bash $PWD/ops/spark-prebake/auto-relaunch.sh a p50 713370 $PIN $TREE
# with an approved retry
systemd-run --user --unit=aero-watch-c-p41 --working-directory=$PWD --setenv=TREE=$TREE $OPTS bash /tmp/requeue-launch.sh c p41 4071242 440ae=p40:generator
```

- Check: `systemctl --user status 'aero-watch-*'`. Output: `journalctl --user -u aero-watch-a-p50 -o cat`. Stop: `systemctl --user stop <unit>`.
- Tested in `dry` mode: `kill -9` restarts the watcher after 10 seconds; a refusal (exit 1) stays stopped; Git, SSH and scp work inside a unit.
- A successful watcher's unit disappears; a refusal shows as `failed`. Run `systemctl --user reset-failed <unit>` before reusing its name.
- If a unit failed late in a relaunch, first check the next phase folder, its supervisor, and `git status` for `stock-holds.json` or a leftover `index.lock`. Finish by hand.
- A Pico reboot removes the units and `/tmp/requeue-launch.sh`: arm again by hand.
- Known small gap: `requeue-launch.sh` doesn't take the lock `auto-relaunch.sh` uses, so A and C ending within seconds of each other could collide in Git. Add the lock in its next version.

## Spark C p42: 440ae staged (Dec 25, 2:09 PM ET)

- C p41 staged 77, held 3 (19496, 4636c, 18480), then ended at 2:07:14 PM ET on 4c6df (no eligible section anchor before the final 30 seconds). No lane failures; c0b4 lost Boxing lanes with knees. Holds file: 189 IDs.
- First relaunch by a watcher running as its own service. p42 launched 2:07:24 PM ET with 784 rows, 440ae first. `assigned.json` SHA-256 `b2dbfa8fc13dbed77fc01b5d3512c5e6e0e1dae62b9c0a112f8cf0682d53ced3`. Tree `ca662122…`, pin `8003871c…`, `rhythm.py` `5b4e363c…`. Supervisor 304755, worker 304757.
- 440ae staged, so its earlier crash is cleared by the generator fix. No retries are pending.
- Plain watcher armed as `aero-watch-c-p42`.

## Spark C p43 (Dec 25, 2:14 PM ET)

- C p42 staged 6, held 0, then ended at 2:14:14 PM ET on 29999 (no eligible section anchor before the final 30 seconds). No lane failures. Holds file: 190 IDs.
- p43 launched automatically 2:14:23 PM ET with 777 rows, first song 310c2 staged. `assigned.json` SHA-256 `3f4167d54891800a8a26e20b007170dc82d8c811bae107ee700b27c26a8ce554`. Tree `ca662122…`, pin `8003871c…`, `rhythm.py` `5b4e363c…`. Supervisor 336375, worker 336376. Watcher: `aero-watch-c-p43`.

## Spark A p51 (Dec 25, 5:29 PM ET)

- A p50 staged 370, held 5 (2a494, 2f076, 42031, 46e1c, 454b8), then ended at 5:29:04 PM ET on 34a48 (no eligible section anchor before the final 30 seconds). No lane failures; 273cd, 3750a and 3b7fc lost some lanes. Holds file: 196 IDs.
- p51 launched automatically 5:29:12 PM ET with 548 rows, first song 368cc staged. `assigned.json` SHA-256 `e6349ab4e4ba9fbf6651cce9048353ab411075e55fb8753d97a235465cbcdac1`. Tree `ca662122…`, pin `8003871c…`, `rhythm.py` `5b4e363c…`. Supervisor 2707805, worker 2707806. Watcher: `aero-watch-a-p51`.

## Next lists for A and C (Dec 25, 5:56 PM ET, NOT launched)

- bb75 approved: A and C take Spark B's and D's unused shares of the frozen popular list, alternating songs, in popularity order. Spark B stays untouched, D stays upload-only. New variants for published songs stay unapproved.
- Daily songs and the ledger's "ready" songs are not used: they already have published charts, and this producer only takes songs with none.
- `next-list.py` built `next-a.json` (3,187) and `next-c.json` (3,186) from the Dec 25 4:38 AM ET ledger. Excluded: anything tried, staged or assigned on A, C or D, held, or not `active`. Backend3 uses both files as exact allowlists, so tell it before any change.
- `extend-phase.sh` does one planned stop per Spark, then starts the next phase with the remaining and new songs in popularity order (`append-list.py`, `popular-order.json`). Later automatic relaunches inherit the longer list. Two fresh reviews: GO (commit 6a7d76c).
- **Do not run it before Backend3's clearance.** D's uploader cannot yet handle B or D songs made on A or C.
- Run, per Spark: `systemctl --user stop aero-watch-<s>-<phase>`, then `bash ops/spark-prebake/extend-phase.sh <s> <phase> <pid> $PIN $TREE`, then arm the new watcher with the printed PID. On A, wait until at most one phase start falls within the past hour.
- If it fails after STOP, the Spark is idle: finish the remaining steps by hand, don't rerun. If the current song failed for a known reason, remove STOP and restart the old watcher. "No unique queued job" right after STOP is not a song fault.

## Spark C p44: next list live (Dec 25, 6:04 PM ET)

- Backend3 cleared the uploader for both lists at 6:02 PM ET (its commit 84d5528).
- C p43 staged 201, held 6 (175a8, 1c260, 4429b, 48d98, 513ce, 7361), 0 failed. Planned stop at 6:03:27 PM ET, ended 6:04:12 PM ET. 360c2 and 4147f lost some lanes. Holds file: 202 IDs.
- p44 launched about 6:04:24 PM ET with 3,756 rows (570 remaining, 3,186 new). First three new songs staged: a020, 351d8, 335b4. `assigned.json` SHA-256 `3145e708bb1f36a1251dc95b51e1c2ca9d45501261561b4ce5a3f475bc4c632f`. Tree `ca662122…`, pin `8003871c…`, `rhythm.py` `5b4e363c…`. Supervisor 1470126, worker 1470128. Watcher: `aero-watch-c-p44`.
- A gets the same step after 6:30 PM ET, so its watcher can still recover from one network error.

## Spark C p45 (Dec 25, 6:13 PM ET)

- C p44 staged 8, held 0, then ended at 6:12:36 PM ET on 1d61a: "socket hang up", a dropped connection, not a song fault. The watcher's network check passed. Holds file: 203 IDs, including 1d61a.
- p45 launched automatically 6:13:02 PM ET with 3,747 rows, first song 3aa0 staged. `assigned.json` SHA-256 `240fd402488943b975030bab431e4dcd3426605f333d8c9b590b8ce93a10beb3`. Tree `ca662122…`, pin `8003871c…`. Supervisor 1505931, worker 1505932. Watcher: `aero-watch-c-p45`.
- Two phases started on C within the hour, so the watcher refuses another network error until 7:04 PM ET.
- 1d61a: bb75 approved one `:network` retry, first in C's next phase; a second failure is permanent. `aero-watch-c-p45` now runs `/tmp/requeue-launch.sh c p45 1505931 1d61a=p44:network` with `TREE` set.

## Spark A p52: next list live (Dec 25, 6:31 PM ET)

- A p51 staged 56, held 0, failed 0. Planned stop at 6:31:28 PM ET, ended 6:31:51 PM ET. 28afe and 8d6a lost some lanes. Holds file: 203 IDs.
- p52 launched about 6:31:57 PM ET with 3,679 rows (492 remaining, 3,187 new). First three new songs staged: 2cd3b, 7c6d, 24ded. `assigned.json` SHA-256 `f018d60dc5c5ffd1b5c5c07c5191eb6bdb2f4185177a6a01765671fae804320e`. Tree `ca662122…`, pin `8003871c…`. Supervisor 3018775, worker 3018777. Watcher: `aero-watch-a-p52`.
- Both Sparks now carry their full lists. Do not run `extend-phase.sh` again with these files.

## Spark C p46: 1d61a staged (Dec 25, 9:06 PM ET)

- C p45 staged 150, held 5 (22dbf, 22e11, 46f, 6ec7, 40ae7), then ended at 9:05:52 PM ET on 3ccd: "socket hang up", a dropped connection, not a song fault. Network check passed. 24a32 lost some lanes. Holds file: 208 IDs, including 3ccd.
- p46 launched 9:06:30 PM ET with 3,592 rows. 1d61a, first in the list, staged on its one retry. `assigned.json` SHA-256 `db0b320482eebebd95d7aa5f1ad1f18a44636070c1e8f67338b86bad6fe563e6`. Tree `ca662122…`, pin `8003871c…`. Supervisor 2352321, worker 2352323. Plain watcher `aero-watch-c-p46`, armed 9:17 PM ET.
- 3ccd: bb75 approved one `:network` retry, first in C's next phase; a second failure is permanent. `aero-watch-c-p46` now runs `/tmp/requeue-launch.sh c p46 2352321 3ccd=p45:network` with `TREE` set.
- bb75: if C gets more than 3 dropped connections in an hour, tell bb75 and probe the network.

## Spark A p53 after an unreadable cover (Dec 25, 11:47 PM ET)

- A p52 staged 266, held 11 (c165, 36084, 148f8, 779b, 18d20, 294a0, 8041, 35a6b, 6902, 11259, 3ce85), then ended at 11:40:38 PM ET on 1a96d: `bake-cover.py` crashed. The watcher refused the unknown failure. No lane failures; f51f and 355fa lost some lanes. Holds file: 220 IDs.
- bb75 approved holding 1a96d and a hand relaunch. p53 launched 11:47:29 PM ET with 3,401 rows, first song a2e3 staged. `assigned.json` SHA-256 `251909ef1bade0c60fdd02114ab0dbd93c630ee712b2bdfb9546c36c5a127a09`. Tree `ca662122…`, pin `8003871c…`. Supervisor 304767, worker 304768. Watcher: `aero-watch-a-p53`. A was idle 6 minutes 51 seconds.
- Cause, from an approved cover-only rerun on C (one download, deleted, nothing staged): `PIL.UnidentifiedImageError`. The song's `cover.png` (1,257,973 bytes) is not an image format the worker's Pillow can read. A song fault, not a Spark A fault.
- bb75: a second song failing at the cover step means stop that Spark and ask.

## Spark C p47: 3ccd staged (Dec 26, 12:01 AM ET)

- C p46 staged 157, held 1 (2d82a), then ended at 12:01:21 AM ET on 31355: "socket hang up", a dropped connection, not a song fault. Network check passed. No lane failures. Holds file: 221 IDs, including 31355.
- p47 launched 12:01:53 AM ET with 3,434 rows. 3ccd, first in the list, staged on its one retry. `assigned.json` SHA-256 `5943655b4d189f9de4e17b335a3039e64a4051110c6a4b5f255aeec00797e846`. Tree `ca662122…`, pin `8003871c…`. Supervisor 3188211, worker 3188213. Plain watcher `aero-watch-c-p47`, armed 12:05 AM ET.
- 31355: bb75 approved one `:network` retry, first in C's next phase. `aero-watch-c-p47` now runs `/tmp/requeue-launch.sh c p47 3188211 31355=p46:network` with `TREE` set.
- bb75 standing rule (12:07 AM ET): every song that fails on a dropped connection gets one automatic retry; a second failure is permanent. Report each in the hourly status. The limit of 3 drops an hour stays.

## Continuous watcher on Spark C (Dec 26, 12:17 AM ET)

- bb75 GO: `watch-chain.sh` (5c75e73, two reviews) replaces the per-phase watcher. C first; A only after C's next phase launches cleanly under it. If it misbehaves, go back to the per-phase units and tell bb75.
- Unit `aero-chain-c`, same limits as before: `systemd-run --user --unit=aero-chain-c --working-directory=$PWD $OPTS bash $PWD/ops/spark-prebake/watch-chain.sh c`.
- State in `~/.local/state/aerobeat` on Pico: `watch-c` (phase, PID, pending retry), `watch-c.retried` (songs that used their one retry), `watch-c.out` (last watcher output). Lists need a newline at the end.
- It arms itself for each new phase. A `failed` unit means it refused to launch: Lead reviews, fixes the state file, runs `systemctl --user reset-failed aero-chain-c`, then starts it again.
- For A later: `watch-a` = current phase and PID, `watch-a.retried` = 1db11.

## Spark A p54 (Dec 26, 2:07 AM ET)

- A p53 staged 126, held 6 (9422, 4b7e, 40558, 210a3, 4ade1, 2adfe), then ended at 2:07:35 AM ET on 400f9: "socket hang up", a dropped connection. Network check passed. No lane failures. Holds file: 228 IDs, including 400f9.
- p54 launched automatically 2:07:59 AM ET with 3,268 rows, first song 4633 staged. `assigned.json` SHA-256 `0868d4eb9626f307506836aa2d2047f8ea533e66c9e6781e9c80a4aeb5117aea`. Tree `ca662122…`, pin `8003871c…`. Supervisor 1023027, worker 1023028.
- `aero-watch-a-p54` runs the repo's `requeue-launch.sh a p54 1023027 400f9=p53:network` with `TREE` set: 400f9's one retry under bb75's standing rule, first in p55.
- When A moves to the continuous watcher, `watch-a.retried` must list 1db11 and 400f9.

## Continuous watcher on Spark A (Dec 26, 2:17 AM ET)

- bb75 said to switch A now instead of waiting for C's phase change. `aero-chain-a` replaces `aero-watch-a-p54`, started the same way as `aero-chain-c`.
- `watch-a` = `p54 1023027 400f9=p53:network`; `watch-a.retried` = 1db11, 400f9. Same fallback: per-phase units, and tell bb75.

## Spark A p55: first phase change under the continuous watcher (Dec 26, 4:22 AM ET)

- A p54 staged 120, held 2 (338a4, 2dfe6), then ended at 4:21:53 AM ET on 2774a (no eligible section anchor before the final 30 seconds). No lane failures; 2784 and 2adc5 lost some lanes. Holds file: 230 IDs.
- p55 launched 4:22:05 AM ET with 3,146 rows. 400f9, first in the list, staged on its one retry. `assigned.json` SHA-256 `81c99adb3b3ccd893bb4df82ece44324e5ea9f9aecebcb0904833ad17069eeaf`. Tree and pin ok. Supervisor 1675643, worker 1675645.
- `aero-chain-a` updated its state to p55 and began watching it right after launch. No retry pending on A.

## Spark C p48: C's first phase change under the continuous watcher (Dec 26, 9:56 AM ET)

- C p47 staged 545, held 5 (3faa, 380ba, e1e8, 4679c, 32f00), then ended at 9:56:37 AM ET on 25577 (no eligible section anchor before the final 30 seconds). No lane failures; 36a23 and 38bc0 lost all lane options. Holds file: 235 IDs.
- p48 launched 9:56:51 AM ET with 2,884 rows. 31355, first in the list, staged on its one retry (4 lane options lost). `assigned.json` SHA-256 `2cbcadf28a0b2f567b920fdf5ac58fc2eb45c5ac11f5d0970c2a91c89d1304f7`. Tree and pin ok. Supervisor 1947810, worker 1947812.
- `aero-chain-c` moved to p48 by itself. No retry pending on either Spark. The per-phase units are no longer needed.
- Spark D's uploader stopped on 1ddf2 (staged in A p54) after dropped connections on D, and resumed by 8:01 AM ET. Backend3 excludes 1ddf2; never restage it or touch its files.

## Spark A p56 (Dec 26, 12:59 PM ET)

- A p55 staged 458, held 11 (45284, 1f1a4, 14194, 31979, 35080, 21489, 3b110, 38002, 40745, 2044, 6c4), then ended at 12:59:39 PM ET on 26ddd (no eligible section anchor before the final 30 seconds). Holds file: 247 IDs.
- p56 launched automatically 12:59:56 PM ET with 2,676 rows, first song 2ef2f staged. `assigned.json` SHA-256 `ef0fb6e260b13d49d6ced09dc2dbd1719aff7649b6724cdeeabf9a8758504e63`. Tree `ca662122…`, pin `8003871c…`. Supervisor 4074278, worker 4074279. No retry pending.
- The Lead's phase-change notifier jobs were found not running at 1:17 PM ET, so bb75 heard of this launch about 18 minutes late. The watcher itself was unaffected.

## Spark A p57 (Dec 26, 4:16 PM ET)

- A p56 staged 178, held 2 (2b6ba, 29e08), then ended at 4:16:44 PM ET on 29b1 (no eligible section anchor before the final 30 seconds). No lane failures; 280f8 lost some lane options. Holds file: 250 IDs.
- p57 launched automatically 4:16:56 PM ET with 2,495 rows, first song 7c0f staged. `assigned.json` SHA-256 `ee54088acb937c41d8bd3c407db2a82cdf5d514a8a326ab1c9c4bfce7b47d80e`. Tree `ca662122…`, pin `8003871c…`. Supervisor 72163, worker 72164. No retry pending.

## Spark A p58 (Dec 26, 4:39 PM ET)

- A p57 staged 16, held 0, then ended at 4:39:23 PM ET on 26bd4 (no eligible section anchor before the final 30 seconds). No lane failures. Holds file: 251 IDs.
- p58 launched automatically 4:39:33 PM ET with 2,478 rows, first song 2b7ed staged. `assigned.json` SHA-256 `306d8e7345ce0a113eba5dd9e115066e2887bffaf8fda1e721a02965d3e840bc`. Tree `ca662122…`, pin `8003871c…`. Supervisor 76668, worker 76669. No retry pending.

## Spark C p49 (Dec 26, 5:20 PM ET)

- C p48 staged 396, held 11 (17f9f, 24120, 47eda, 2852a, 27111, 16143, 2752e, 608a, 27150, 23111, 34393), then ended at 5:19:49 PM ET on 11105 (no eligible section anchor before the final 30 seconds). No lane failures; 31355, 28d6, 1f631, 2b718 and 659e lost some lane options. Holds file: 263 IDs.
- p49 launched automatically 5:20:01 PM ET with 2,476 rows, first song 1bf5f staged. `assigned.json` SHA-256 `457c1b6d75e1cca2794225aa4b801937d606cad8d04321a2e43d041ae4264780`. Tree `ca662122…`, pin `8003871c…`. Supervisor 2937395, worker 2937397. No retry pending.

## Spark C p50 (Dec 26, 9:24 PM ET)

- C p49 staged 219, held 4 (4d66, 33555, 16787, 48164), then ended at 9:24:17 PM ET on 10de6 (no eligible section anchor before the final 30 seconds). No lane failures; 2191e lost some lane options. Holds file: 268 IDs.
- p50 launched automatically 9:24:29 PM ET with 2,252 rows, first song 21fca staged. `assigned.json` SHA-256 `7b448bb98f76c632a8e3cdc01c27ff2996ed53064b3d19a56441bf4bdb625e97`. Tree `ca662122…`, pin `8003871c…`. Supervisor 3180371, worker 3180372. No retry pending.

## Spark A p59 (Dec 26, 10:45 PM ET)

- A p58 staged 322, held 8 (1256d, 13f2b, 4043b, 39f62, 26edf, 14879, e6e0, 4d8b9), then ended at 10:45:47 PM ET on 3112f: "No unique queued job or intake closed" (intake was open, so the song had no single queue job for its current version; same kind of ending as 53153). No lane failures. Holds file: 277 IDs.
- p59 launched automatically 10:45:55 PM ET with 2,147 rows, first song 3b05a staged. `assigned.json` SHA-256 `42fc090faa34b0856eca59dde8511ab44d54f148edb231f3b7fa372589cb89cf`. Tree `ca662122…`, pin `8003871c…`. Supervisor 434319, worker 434320. No retry pending.

## Spark A p60 (Dec 27, 12:59 AM ET)

- A p59 staged 123, held 0, then ended at 12:59:20 AM ET on 4265a (no eligible section anchor before the final 30 seconds). No lane failures. Holds file: 278 IDs.
- p60 launched automatically 12:59:32 AM ET with 2,023 rows, first song 46d8e staged. `assigned.json` SHA-256 `318ae1784d65c8bacb2f40e7931fd06f1e0cf996cc82b4ba31286110fab372e2`. Tree `ca662122…`, pin `8003871c…`. Supervisor 647912, worker 647913. No retry pending.

## Spark C p51 (Dec 27, 1:36 AM ET)

- C p50 staged 233, held 5 (45a7, 29e0c, 425f2, 1d5bb, 42b6e), then ended at 1:36:39 AM ET on 9462 (no eligible section anchor before the final 30 seconds). No lane failures; 24902, 4c546 and 2941e lost some or all lane options. Holds file: 284 IDs.
- p51 launched automatically 1:36:52 AM ET with 2,013 rows, first song 1b36a staged. `assigned.json` SHA-256 `23d658b607ad2e98b58ea1b19c8f8279cf4500e9b9b458222c3a085aa71e8f27`. Tree `ca662122…`, pin `8003871c…`. Supervisor 3420962, worker 3420963. No retry pending.

## Spark A p61 (Dec 27, 1:42 AM ET)

- A p60 staged 37, held 0, then ended at 1:41:52 AM ET on 11f09 (no eligible section anchor before the final 30 seconds). No lane failures. Holds file: 285 IDs.
- p61 launched automatically 1:42:03 AM ET with 1,985 rows, first song 18be9 staged. `assigned.json` SHA-256 `c999fdd378ed692c5d613ce00e01b8c27ddb82dde3b12cdccb6a310ba11a77a9`. Tree `ca662122…`, pin `8003871c…`. Supervisor 672551, worker 672593. No retry pending.

## Spark C p52 (Dec 27, 1:56 AM ET)

- C p51 staged 19, held 0, then ended at 1:56:41 AM ET on 7d21 (no eligible section anchor before the final 30 seconds). No lane failures. Holds file: 286 IDs.
- p52 launched automatically 1:56:54 AM ET with 1,993 rows, first song 14631 staged. `assigned.json` SHA-256 `8f6ce0ffd50e37e36e084648bfa9796c420db6e78816a7a2c5800428e7f00776`. Tree `ca662122…`, pin `8003871c…`. Supervisor 3473314, worker 3473315. No retry pending.

## Spark A p62 (Dec 27, 3:08 AM ET)

- A p61 staged 77, held 1 (16400), then ended at 3:08:34 AM ET on 1e347 (no eligible section anchor before the final 30 seconds). No lane failures; 23600 lost some lane options. Holds file: 288 IDs.
- p62 launched automatically 3:08:44 AM ET with 1,906 rows, first song 2aa9d staged. `assigned.json` SHA-256 `6073e473d991b4ae656c6a7a631a9355f6ce6034bc59b7b7e4324399fe461bc4`. Tree `ca662122…`, pin `8003871c…`. Supervisor 821821, worker 821822. No retry pending.

## Spark A p63: hand relaunch after 115ca (Dec 27, 5:42 AM ET)

- A p62 staged 132, held 4 (3e222, 2060, 21bc5, 26077), then ended at 5:37:18 AM ET on 115ca: "source declared audio is missing or ambiguous". The watcher does not list this error, so it refused and `aero-chain-a` failed, as designed. No lane failures.
- Likely cause, a song fault: in the October archive copy, Info.dat names `song.Ogg` but the zip holds `song.ogg`; the check needs an exact match. The live BeatSaver version was not compared.
- bb75 gave GO to hold 115ca (no retry) and relaunch by hand with unchanged scripts. Holds file: 293 IDs. Follow-up Bead: `da54-0fu` (P3).
- p63 launched 5:42:51 AM ET with 1,769 rows, first song 182f6 staged. `assigned.json` SHA-256 `f5d929bfb2013e713e831582f6a981df4fc1032f77948a84619756e6bb971798`. Tree `ca662122…`, pin `8003871c…`. Supervisor 1015369, worker 1015370. A was idle 5 minutes 33 seconds. `aero-chain-a` restarted on p63; no retry pending.

## Spark C p53 (Dec 27, 6:16 AM ET)

- C p52 staged 227, held 5 (35672, 2ba02, e07e, 35f3, 108be), then ended at 6:16:12 AM ET on 1d98c (no eligible section anchor before the final 30 seconds). No lane failures; 23fee, f9d2, 31861 and 2a496 lost some or all lane options. Holds file: 299 IDs.
- p53 launched automatically 6:16:23 AM ET with 1,760 rows, first song 22adf staged. `assigned.json` SHA-256 `ed169915276fea179ec7fabf1d02f40243384d34e19fcd8e814007300e949e84`. Tree `ca662122…`, pin `8003871c…`. Supervisor 3712419, worker 3712420. No retry pending.

## Spark A p64 (Dec 27, 7:06 AM ET)

- A p63 staged 79, held 2 (40300, 25329), then ended at 7:06:13 AM ET on 3c775 (no eligible section anchor before the final 30 seconds). No lane failures. Holds file: 302 IDs.
- p64 launched automatically 7:06:25 AM ET with 1,687 rows, first song 46129 staged. `assigned.json` SHA-256 `812f65122e784fefc28b688e5a07e50d23903020ff17101f23e87913338c5c0b`. Tree `ca662122…`, pin `8003871c…`. Supervisor 1159453, worker 1159454. No retry pending.

## Spark C p54: hand relaunch after 9a5e (Dec 27, 7:58 AM ET)

- C p53 staged 83, held 1 (15fd0), then ended at 7:46:48 AM ET on 9a5e: "Rulebook Mixed needs 1 eligible real section anchor after knee priority; found 0". The watcher knows only the "before the final 30 seconds" wording, so it refused and `aero-chain-c` failed, as designed. No lane failures.
- Cause, from the code: a single-song chart rule. No section change in 9a5e could be used as a boxing/flow switch point.
- bb75 gave GO to hold 9a5e (no retry) and relaunch by hand with unchanged scripts. Holds file: 304 IDs.
- p54 launched 7:58:14 AM ET with 1,675 rows, first song 52fe5 staged. `assigned.json` SHA-256 `f159b5194eb9e3706f7c8fa7d808177ae8fdf24a060370ef11fdc40c510cc8de`. Tree `ca662122…`, pin `8003871c…`. Supervisor 3828188, worker 3828189. C was idle 11 minutes 26 seconds. `aero-chain-c` restarted on p54; no retry pending.
- bb75 standing OK (7:58 AM ET), until `da54-0fu` is live: hold and relaunch by hand without asking when the log shows exactly one of two errors, on one song, on a healthy Spark: "section anchor after knee priority; found 0" or the audio-filename mismatch ("source declared audio is missing or ambiguous"). Report each one. Ask first about anything else.

## Spark A p65 (Dec 27, 9:03 AM ET)

- A p64 staged 106, held 4 (11cc1, 3781e, 23de, 21215), then ended at 9:03:06 AM ET on 31111 (no eligible section anchor before the final 30 seconds). No lane failures; 1e759 lost some lane options. Holds file: 309 IDs.
- p65 launched automatically 9:03:19 AM ET with 1,576 rows, first song 34ed7 staged. `assigned.json` SHA-256 `86bfcaeabdc542ed8c60abe6ebeb9dd3d78d081e42f791b99413f59a7c263307`. Tree `ca662122…`, pin `8003871c…`. Supervisor 1324526, worker 1324527. No retry pending.

## Spark C p55 (Dec 27, 10:06 AM ET)

- C p54 staged 122, held 0, then ended at 10:06:34 AM ET on 3f7ba (no eligible section anchor before the final 30 seconds). No lane failures; 25091 and 19eee lost some or all lane options. Holds file: 310 IDs.
- p55 launched automatically 10:06:43 AM ET with 1,552 rows, first song 46740 staged. `assigned.json` SHA-256 `fe83188b31255a101ebfb2903d355452fccc48c641def60ebebd42affea0d812`. Tree `ca662122…`, pin `8003871c…`. Supervisor 3975728, worker 3975729. No retry pending.

## Whole catalog approved, and the tempo-change bug (Dec 27, ET)

- Derrick, 11:24 AM, via bb75: "yes continue with the next most popular songs until we've completed 100% of the BeatSaver catalogue completed."
- Derrick, 11:44 AM, via bb75: "The goal is 100% BeatSaver catalog coverage, so yes the unpopular songs also get converted and supported." Every song is converted and uploaded. Backend3 lifts the earlier storage cap at rank 23,539.
- Next list: 122,700 candidates from the 7:33 AM ledger (121,354 without a queue job, 1,346 active), ranked together by upvotes minus downvotes, the same order as the current popular list. No mod filter: these charts are made from the audio.
- Backend3 creates the missing queue jobs about 5,500 songs ahead (bb75 pre-approved, under $3 a day, once rate and cost are confirmed). A and C are extended only from IDs whose jobs it has verified. Current lists run out about 1 PM Dec 28.
- Tempo bug (Bead `aerobeat-web-assembly-sv949`, Backend3 owns the fix): the converter drops tempo changes inside a song, so later notes land at the wrong time. Found in chart files and code, not by playing a song.
- Of about 10,060 finished songs, 190 have a note more than 0.1 s off (A 89, C 101). Backend3 excluded the 72 waiting for upload. The other 118 are in archive folders and probably uploaded; confirmation pending.
- The bug probably explains 129 held or failed songs, including 19496. They get one re-run after the fix, under a separate GO from bb75. Conversion continues meanwhile.
- Lists are on Pico in `~/.local/state/aerobeat/tempo-drift/`.

## Tempo-aware converter switch (Dec 27, ET)

- bb75 GO, 1:00 PM: Spark C first; Spark A only if C's first songs are clean. Check tempo in the base and all 18 variants, and last notes inside the audio, including the first song with tempo changes. Anything off: A stays on the old converter and bb75 is told.
- Not covered by that GO: publishing the repaired songs, and the one re-run of the 129 held or failed songs.
- Merged as `943b2f1`. Two independent review rounds: GO WITH FOLLOW-UPS, no blockers. The final commit `94ade62` only adds recovery notes as comments.
- New: tree `539a7a9a2d2e23eaf7ad66ae602ca146d132f6f8bc1ca7fec7579b5e6c9d3dd4` (`service-a74b30b-tempo`), pin `e04cf45812919fe70215b0758c5c7bf9ffae893469e5818ece2a6bca517e8d97`, converter source `f52997db5450`. Chart keys stay on `105a65b55f8c`, so catalog records cannot tell old charts from new; use the first tempo phase recorded here.
- 1:00:51 PM: `aero-chain-c` stopped and `aero-switch-c` started (`tempo-switch.sh c tempo`). It waits for p55 to end by itself, starts p56 on the new converter and restarts the watcher.
- Rollback: `tempo-switch.sh <spark> old`, at the next known phase ending. Manual recovery steps are in that script's header.

## Switch target changed to converter f97b310 (Dec 27, ET)

- bb75 confirmed at 2:46 PM: the target is authoring `f97b310`, the tempo fix (sv949) plus Backend3's fix for conflicting same-hand Flow notes (t40nt). Spark C first. Spark A only after C's first songs pass my checks and Backend3's independent Flow check. A never goes to `de6eade`.
- Installed beside the old converter on A and C: `service-a74b30b-flow`, converter source `e1c32695e458`, pin `4db809161df699037106a7df148ae4499564e46c548c29cede9d31a1cbbb55ce`. Its tree hash equals the tempo one, because only the `node_modules` link differs; the source check in `pilot.mjs` and the pin tell them apart. Chart keys stay on `105a65b55f8c`.
- Scripts `5e7cf1d`: fresh independent review GO WITH FOLLOW-UPS, no blockers. Merged as `3cfcf7d`.
- 3:07 PM: the armed `de6eade` switch on C was replaced with `tempo-switch.sh c flow` (`aero-switch-c`). p55 kept running. No phase ever ran on `de6eade`.
- The first phase on `f97b310` must be recorded here: chart records cannot show which converter made them.
- Tempo repairs stay on `de6eade`: 118 live and 78 staged songs, all verified. Pilot 491cb is live; the other 117 wait for a check in the installed game, and the 78 need a separate GO.

## Spark A p66: automatic relaunch (Dec 27, 3:48 PM ET)

- A p65 staged 367, held 11 late songs (4142d, 29bdd, 45b51, 2c324, 46642, 4c52b, 706d, 50488, 29778, 8151, 204c6), then ended at 3:47:59 PM on 2d98e: "No unique queued job". Usually the song was updated on BeatSaver after it was queued. All 12 are held; holds file: 322 IDs.
- p66 launched by the watcher at 3:48:12 PM with 1,197 rows, first song 33879 staged. Supervisor 1918851, `assigned.json` SHA-256 `96259208e0b8bfecaf861f4499d48fa5aee08b84d340f3d3fed72d1aab4e6c34`. Idle 13 seconds.
- Still on the old converter (tree `ca662122…`, pin `8003871c…`), as planned: A waits for C's `f97b310` checks.

## Approved reruns of late-note songs (bb75, Dec 27, 4:08 and 4:27 PM ET)

- Approved: the original 129 held or failed songs, 9 newer holds, 4802f, any later hold that clearly shows the tempo bug before its Spark switches (report each to bb75), and 8 older late-note failures of unproven cause (34f19, a5da, 21981, 5e03, 1e8b7, 7f2e, fe17, 531c0).
- Terms: one try each, original Spark, front of a phase on `f97b310`, only after that Spark's switch checks pass. A second failure is permanent. A rerun lost to a dropped connection keeps its one automatic retry.
- Script change `87d36bb` reviewed (GO WITH FOLLOW-UPS), merged as `f352521`. Not started yet.
- Picks are on Pico in `~/.local/state/aerobeat/tempo-drift/rerun-picks-{a,c}.txt`. Rebuild with `build-rerun.py` there just before use, and retire them afterwards.

## Spark A p67: automatic relaunch (Dec 27, 4:41 PM ET)

- A p66 staged 45, held none, then ended at 4:41:00 PM on 40400 (no eligible section anchor before the final 30 seconds). Holds file: 323 IDs.
- p67 launched by the watcher with 1,151 rows, first song 4277e staged. Supervisor 2005177, `assigned.json` SHA-256 `0edce829b6cc8adb93789a7ed75e044b4a27a65b3f1f5554039f54bd6b391e13`. Still on the old converter, as planned.

## Spark C p56: first phase on the fixed converter f97b310 (Dec 27, 7:12 PM ET)

- **Every C song from p56 on was made with `f97b310` (converter source `e1c32695e458`). C songs up to p55 were made with the old converter.** Spark A was still on the old converter at this point.
- Switched on purpose with the new `switch-now.sh` instead of waiting for p55 to fail, because p55 would have stopped taking songs at 9:06 AM ET Dec 28 and left C idle. Script `9b30df9`: independent review GO; bb75 approved running it; merged as `4d453bf`.
- p55 staged 509, held 13 (4b2dd, 4028b, 2fbc4, 51045, 54624, 1d6b6, 2d30d, 33999, 4802f, 31b93, 45a26, 4b943, 1f332), no failures. STOP was set at 7:10:53 PM and the phase ended at 7:11:52 PM. Holds file: 336 IDs.
- p56 launched with 1,030 rows, first song 2b9b7 staged. Supervisor 2502137, `assigned.json` SHA-256 `f95e1af290df4a5dd1fa5923e9467c0948f41f3be0b520d5a060626de97cc032`. Tree and pin ok. Watcher `aero-chain-c` now uses the new pin.
- First six songs pass: 19 records each, tempo segments match the raw charts (2d195 has 92 at every level and variant), last notes inside the audio. Backend3's independent Flow check is pending; Spark A waits for it.

## List extension scripts (Dec 27, 6:28 PM ET)

- `extend-phase.sh` and `append-list.py` add new catalog songs after a Spark's current list. Independent review GO, bb75 GO, merged as `4beda9e`. Not used yet; the first real run is to be watched closely.

## Spark C p57 and p58: automatic relaunches (Dec 27, 7:39 and 7:42 PM ET)

- p56 staged 23, held none, then ended at 7:39:23 PM on 867f. p57 staged 1, then ended at 7:42:30 PM on a733. Both: no eligible section anchor before the final 30 seconds, a failure the old converter also had. No lane failures; 4d10c lost some lane options. Both songs are held; holds file: 338 IDs.
- p57 launched with 1,006 rows, supervisor 2612942, `assigned.json` SHA-256 `52326c6066c5de2addd31dff12556a596f6d875b672f3e32fc3a3aa0e2ffaaa1`.
- p58 launched with 1,004 rows, first song d626 staged. Supervisor 2624921, `assigned.json` SHA-256 `9b7e83367852acebb49ef0119b6a9551f43537a8a7d24c6d0f8f7b9698eacd9c`. Both phases are on `f97b310`.

## Spark A p68: first phase on f97b310 (Dec 27, 8:11 PM ET)

- **Every A song from p68 on was made with `f97b310` (converter source `e1c32695e458`). A songs up to p67 were made with the old converter.** With C on it since p56, no Spark uses the old converter any more.
- Backend3's Flow check on 2b9b7, 2d195 and 2f0d7 from C passed first: 285 Flow streams, no same-hand conflicts.
- p67 staged 186, held 5 (419b9, 4f013, 2d47f, 25cd2, fef5), no failures. STOP was set at 8:11:15 PM and the phase ended at 8:11:35 PM. 40aaa lost some lane options. Holds file: 343 IDs.
- p68 launched by `switch-now.sh` with 960 rows, first song 26b4e staged. Supervisor 2356329, `assigned.json` SHA-256 `47fdf3593ba3b7f47a8973623e52ddca817609514e4c9d5f86a9247dda698324`.
- First six songs pass, all single-tempo. A multi-tempo song is still to be checked before A's reruns.
- The last old-converter songs on both Sparks have been scanned. Tempo repairs total 207: 118 live, 89 staged.
- 8:10 PM: C's 73 approved reruns were added to `watch-c`, to go first in p59. The used list is `rerun-picks-c.txt.used-p59` on Pico.

## Spark A checks complete, reruns queued (Dec 27, 9:00 PM ET)

- Spark A's first 41 `f97b310` songs pass. Four have several tempos: 3507d (191 segments), 4280c (5), 42db6 (61) and c3a0 (197), all matching the raw charts. Backend3's Flow check on 26b4e, 27567 and 286e0 passed.
- A's 82 approved reruns were added to `watch-a`, to go first in p69. All 155 reruns (A 82, C 73) were rechecked on BeatSaver just before: no version had changed. The used list is `rerun-picks-a.txt.used-p69` on Pico.

## Spark A p69: automatic relaunch, reruns first (Dec 27, 11:24 PM ET)

- p68 staged 174, held 1 (537e1, a real late-note song), then ended at 11:23:38 PM on 470e2: no eligible section anchor before the final 30 seconds. That is a known failure of single songs. 470e2 and 537e1 are held; holds file: 263 IDs, after 82 were released for their approved rerun.
- p69 launched with 866 rows: the 82 reruns first, then 784 new songs. Supervisor 2619848, `assigned.json` SHA-256 `9416b37ef1d7929ee92a1094ac56648ec46203f8e7ac2a4a2749366e032f7e61`. Tree and pin ok, still `f97b310`. First rerun 11259 staged at 11:28 PM. It stops taking songs at 10:24 PM ET Dec 28.

## Spark A reruns finished (Dec 28, 2:02 AM ET)

- All 82 approved late-note reruns on Spark A staged in p69; none failed or was held again. Each one I could still open on the Spark at 12:27, 1:27 and 2:27 AM passed the tempo and last-note checks. Songs uploaded and removed between those times were not checked.
- p69 has moved on to its 784 new songs. Spark C's 73 reruns still wait for p59.

## Catalog orders 1-2,500 added on both Sparks (Dec 28, 6:09 and 6:13 AM ET)

- First use of `extend-phase.sh`. Source: Backend3's verified file, SHA-256 `fc68a6acde3f51787493547e9eea06ec7e3283ee3336cfe2e431190ed9e13e17`, 2,497 songs (odd orders A, even orders C; 466, 1801 and 2424 left out). Before use, all 2,497 versions, ZIP digests and intermediate keys were recomputed from the saved ZIPs and matched. Lists: `catalog-1-a.json` (1,249) and `catalog-1-c.json` (1,248), commit `995e573`. Backend3 installed its reader ranks through order 2,500 on Spark D at 6:06 AM.
- C: p58 staged 575, held 6 (45b2b, 13d62, 124e1, 18334, 28d2b, 354d7), no failures. STOP 6:09:05 AM, ended 6:09:47 AM. p59 launched with 1,671 rows (423 left from p58, then the catalog songs), first song 14340 staged. Supervisor 1450135, `assigned.json` SHA-256 `04ac8a9b372e8531c9a56b76d9fdf262a6ba40540ea389b828b2e308b93a2b77`.
- A: p69 staged 309 (82 of them reruns), held 3 (25e3e, 38714, 4266e), no failures. STOP 6:12:05 AM, ended 6:12:55 AM. p70 launched with 1,803 rows (554 left from p69, then the catalog songs), first song 1fb28 staged. Supervisor 3233726, `assigned.json` SHA-256 `21fda3076ec82b95c8feb1229ded2cf50ef293bb92d3ee92a0e9b012b4d3a95f`.
- Tree and pin ok on both, still `f97b310`. Holds file: 272 IDs. C's 73 reruns are still in `watch-c`; they now go first in p60, not p59.
- Both phases stop taking songs about 5:10 AM ET Dec 29. The watcher does not relaunch after that, so extend or replace them before then.

## 19496 removed from Spark C's queued reruns (Dec 28, 6:50 AM ET)

- bb75 confirmed that 19496, 24550 and 27b73 must never be uploaded. All three are on the holds file and none has staged output on A or C.
- 19496 was still in `watch-c` from the Dec 27 rerun approval. The next watcher relaunch would have released its hold and staged it for upload, so it was removed before p60. C now has 72 queued reruns. The watcher was restarted; p59 was not interrupted.

## Spark C p60: automatic relaunch, reruns first (Dec 28, 8:59 AM ET)

- p59 staged 151, held none, then ended at 8:59:30 AM on 548a0: no eligible section anchor before the final 30 seconds, the known single-song failure. 548a0 is held. Holds file: 201 IDs, after 72 were released for their approved rerun.
- p60 launched with 1,591 rows: the 72 reruns first, then 1,519 new songs ending with the catalog list in order. No row is on the holds file, and none of 19496, 24550, 27b73 or the seven excluded ZIPs is present. Supervisor 2288415, `assigned.json` SHA-256 `d34b83bd10c744cff2e98b1be9a2a5d2bd19c9e03194324b17fbf7088fe038ff`. Tree and pin ok, still `f97b310`.
- First 13 reruns staged and passed the tempo and last-note checks. One of them ends up to 0.25 s late, which is allowed.
- p60 stops taking songs at 7:59 AM ET Dec 29. Spark A p70 still stops at 5:13 AM.
- Restart plan approved by bb75 at 8:28 AM, order changed at 9:28 AM because A's cutoff is now earlier: extend A at about 12:45 AM ET Dec 29, then C at about 1:30 AM once A's new phase has staged a song and passed its checks. Only if the next catalog batch is not ready by 3:30 AM: raise the cutoff in the running `window.json` to 8 PM ET Dec 29, A first, confirmed in its log, then C.

## Spark C reruns finished (Dec 28, before 11:27 AM ET)

- All 72 approved late-note reruns on Spark C staged in p60; none failed or was held again. With Spark A's 82, all 154 reruns are done. 19496 was removed beforehand and stays held.
- Each rerun I could still open on Spark C at 9:27, 10:27 and 11:27 AM passed the tempo and last-note checks. Songs uploaded and removed between those times were not checked.
- p60 has moved on to its new songs.

## Spark A p71: relaunched by hand after a generator crash (Dec 28, 12:51 PM ET)

- p70 staged 344, held 3 (2d55b, 3405e, 41037), then ended at 12:29:00 PM on 8c81: "bsgen run failed". The log shows numpy "Mean of empty slice" warnings and is cut off before the exception, so the cause is unknown. The watcher does not know this error and stopped without relaunching, as designed. A was idle 23 minutes.
- bb75 approved holding 8c81 (no retry) and relaunching. If A crashes the same way again, it stays stopped and bb75 decides. Holds file: 205 IDs.
- p71 launched with 1,455 rows, exactly the songs p70 never started. No held song, 19496, 24550, 27b73 or excluded ZIP is present. First song d230 staged. Supervisor 3797368, `assigned.json` SHA-256 `9d4ac9d7e028acc2d4ad5064d405749062875f8feaff35a2ac59ff7d523164f8`. Tree and pin ok, still `f97b310`. It stops taking songs at 11:51 AM ET Dec 29.
- Tonight's order is now C first (cutoff 7:59 AM), then A, for both the restart and the moved-cutoff fallback. No restart between 1:30 and 2:45 AM ET (quiet window; backup at 2:30).

## Spark C p61: automatic relaunch (Dec 28, 1:16 PM ET)

- p60 staged 202 (72 of them reruns), held 2 (1059d, 37f65), then ended at 1:16:18 PM on 54735: "No unique queued job or intake closed" while intake was open. That usually means the song was updated on BeatSaver after its job was made; not checked for this song. Holds file: 208 IDs.
- p61 launched with 1,386 rows, exactly the songs p60 never started. No held or excluded song is present. First song 675f staged. Supervisor 3506244, `assigned.json` SHA-256 `403ccf9b5f8e314206fcdc41055ef8cfa979fb7909c3a8ecab68568bf054a95c`. Tree and pin ok, still `f97b310`. It stops taking songs at 12:16 PM ET Dec 29.
- A's cutoff (11:51 AM) is now the earlier one, so by bb75's earliest-cutoff-first rule tonight's order is A, then C.

## Catalog orders 2,501-5,500 added on both Sparks (Dec 28, 1:52 and 1:54 PM ET)

- Backend3's batch came about ten hours early, so the restarts planned for tonight were done now, A first and then C. bb75's approved plan allowed going early.
- Source: `catalog-verified-2501-5500.jsonl`, SHA-256 `ce2a9bd89707e355b82b258c35e2ed217310699f54dcbbc22d3001d7894ccf9b`, 2,989 songs. Order, split, versions, ZIP digests and intermediate keys all matched the saved ZIPs. Lists: `catalog-2-a.json` (1,494) and `catalog-2-c.json` (1,495).
- 11 orders are missing. Four have unusable audio (2a03, 2958, 3f55, 309d). Seven have valid local keys and need a reason from Backend3: 5654a, 3921c, 33941, 23c80, 5648f, 56591, 5617f.
- A: p71 staged 56, none held or failed, ended 1:52:12 PM. p72 has 2,893 rows (1,399 left from p71, then the new songs), first song 4bd3d staged. Supervisor 3901249, `assigned.json` SHA-256 `17ce058491987ccc7d9062f8036441b3e181135bb139c857df3ac17af4a885f6`. Stops taking songs at 12:52 PM ET Dec 29.
- C: p61 staged 36, none held or failed, ended 1:54:18 PM. p62 has 2,845 rows (1,350 left from p61, then the new songs), first song 39271 staged. Supervisor 3695583, `assigned.json` SHA-256 `3eaef5addc56e2b5dadd6a6d515839c7c0734aa8dafb6f61625d0e68053cb4ac`. Stops taking songs at 12:54 PM ET Dec 29.
- No held or excluded song is in either phase. Tree and pin ok, still `f97b310`. No restart is needed tonight; both need one before about 12:50 PM ET Dec 29.

## Spark C paused for uploads, then p63 and p64 (Dec 28, 4:22 to 5:23 PM ET)

- Uploads had stalled since 2:15 PM because C was under the uploader's 109 GiB start floor. bb75 approved pausing C with the new `pause-phase.sh` (commit `f3e1584`, independent review GO). p62 staged 126, held 1 (ce8a), and ended cleanly at 4:22:16 PM. C then had 109.3 GiB available. Two upload batches ran: 37 of 37, then 36 of 37 archived.
- First `resume` attempt stopped before launching because another push reached the shared branch at the same moment. The second launched p63 at 4:54:17 PM with 2,718 rows, exactly p62's remainder. `assigned.json` SHA-256 `99c9ff27ba52c281183d1e1f97660f9e43e722e9dc52ba18a2c08d31d4acaa8b`.
- p63's first song, 453, failed at 4:54:33 PM: "bsgen run failed" inside `make_map`, log cut off before the exception.
- Cause run on 453 at 5:21 PM (generator only, saved ZIP, production settings, nothing kept): finished in 1 min 55 s, all five levels, exit 0. The crash did not repeat, so the cause is still unknown. Output: `~/aerobeat-scratch/453-diag.log` on C. 453 stays held.
- p64 launched 5:23:16 PM with 2,717 rows, exactly p63's remainder. No held or excluded song. First song c32d staged. Supervisor 554160, `assigned.json` SHA-256 `620f4000812614078013c6acb012621652cc895bfca38e0abce6843219ae5f80`. Tree and pin ok. Stops taking songs at 4:23 PM ET Dec 29. Holds file: 210 IDs.
- Standing OK from bb75 for "bsgen run failed": hold the song, relaunch by hand, report. Stop and ask if the same Spark crashes this way again within an hour. Never between 1:30 and 2:45 AM ET.
- First catalog songs are staging on A: 48 processed in p72 by 5:25 PM.

## Second upload pause, A p73, C p65 and p66 (Dec 28, 6:14 to 6:51 PM ET)

- A: p72 staged 257, held 1 (4f4c6), then ended at 6:39:53 PM on 290: no eligible section anchor before the final 30 seconds, a known single-song failure. The watcher launched p73 at 6:40 PM with 2,634 rows, exactly p72's remainder. First song 1da27 staged. Supervisor 146865, `assigned.json` SHA-256 `cbd8ed07189457b813e2aa651c5bedba0f46d0cb4bc7b54cdfd7d6e5c0128342`. Stops taking songs at 5:40 PM ET Dec 29.
- C: p64 staged 45, held 1 (decf), paused 6:16:30 PM. One upload batch archived 37 of 37. p65 resumed at 6:49:17 PM with 2,671 rows, exactly p64's remainder. Its first song, 10f87, failed 8 seconds later: "bsgen run failed".
- Likely cause of this crash and of 453 in p63: the GPU driver logged "Out of memory" (NV_ERR_NO_MEMORY) in the kernel log seconds before both. Since Dec 22, those two minutes were the only ones with that error on C until p66 started. Both were the first song after an upload pause, with about 109 GiB available and most of the rest in file cache. Python's own error was cut off in the log, so this is not proven. 8c81 on A had no such error at its time, so its cause is separate and unknown.
- 10f87 held; p66 launched by hand at 6:50:16 PM under bb75's standing OK, with 2,670 rows, exactly p65's remainder. First song 13a0 staged. The same driver error was logged again after 6:50 PM, but the song survived. Supervisor 989821, `assigned.json` SHA-256 `c65e5b666f8e36e2a2dc00151f744822b9d58f28cccbac5df8d0d969e9ee1736`. Stops taking songs at 5:50 PM ET Dec 29.
- No held or excluded song in p73 or p66. Holds file: 214 IDs.

## Spark C stopped: third GPU memory crash (Dec 28, 6:53 PM ET)

- p66 staged 2 (13a0, e4d), then failed on 1a67e at 6:53:19 PM: "bsgen run failed", one second after another NV_ERR_NO_MEMORY from the GPU driver. This was the third song, so the crash is not limited to the first song after a pause. 1a67e is held. Holds file: 215 IDs.
- C had about 109 GiB available but only about 35 GiB free, most of the rest in file cache, and almost no large unbroken blocks. Memory fragmentation is a guess, not proven. Bead `aerobeat-web-assembly-a0dcz`.
- bb75: keep C stopped except for upload batches. Next, one generator-only run on 453 after the current batch, to get the full error. bb75 is asking Derrick about clearing C's memory or rebooting it. 10f87 and 1a67e join 453 on the Dec 29 retry list. Spark A continues.

## Dec 29 restart script: review GO (Dec 28, 6:55 PM ET)

- Branch `restart-dec29` at `8df9f26` has an independent review GO, including several crash retries at once. It was run in full against local stubs with zero, one and two retries. A real stop and launch is untested.
- Approved retries for Spark C, one attempt each, in this order: `453=p63:generator 10f87=p65:generator 1a67e=p66:generator`. Name each song only once: a repeat fails after the stop and leaves C idle.
- If one crashes again, the phase ends before the later ones are tried. Those stay first in the next phase and keep their one attempt, so hold only the song that crashed.
- `extend-phase.sh` needs a running phase. p66 has ended, so C needs a healthy launch first, after its GPU memory problem is dealt with.

## Spark C crash cause confirmed (Dec 28, 7:23 PM ET)

- Generator-only run on 453, 7:23:36 to 7:23:48 PM, with C otherwise idle: it crashed with `torch.AcceleratorError: CUDA error: out of memory` while moving the map model onto the GPU. The driver logged NV_ERR_NO_MEMORY at 7:23:45 PM. Nothing was stored and no process was left.
- The same song finished at 5:21 PM, so the cause is Spark C's memory state, not the songs. C had about 109 GiB available but only about 36 GiB free. Why the GPU could not use the cached memory is not proven.
- C stays stopped until its memory is cleared or it is rebooted (both need Derrick). It is used for upload batches meanwhile, none after 1:00 AM ET. Repeat the 453 run before relaunching, if bb75 agrees.

## Spark A p74 (Dec 28, 8:22 PM ET)

- p73 staged 72, then ended at 8:21:24 PM on 1d26: dropped connection ("socket hang up"). The watcher held it for its one automatic retry and launched p74 at 8:22:03 PM with 2,561 rows, exactly p73's remainder. First songs 13d0a and bd1d staged. Supervisor 295758, `assigned.json` SHA-256 `12e46d4e63b81095bf9f597720a800d94757ba4b9a8bb0016afb13067a3054f6`. Stops taking songs at 7:22 PM ET Dec 29. Holds file: 216 IDs.
- Spark C: Derrick approved clearing its memory at 8:00 PM. It waits for upload batch1798505937 to finish. Then the 453 test, and a relaunch only if it passes. No reboot.

## Spark C memory cleared, p67 running (Dec 28, 8:28 to 8:35 PM ET)

- Derrick approved the clear. With no upload active: `sync`, drop file cache, compact memory, restart `polkit.service`. No reboot.
- Free memory went from 31.2 to 116.5 GiB, available from 109.3 to 116.0 GiB, and polkitd from 6.3 GiB to 10 MiB. Large free blocks (4 MB and up) came back: almost none before, over 4,900 after. Compacting changed nothing after the cache drop.
- The 453 generator-only run then passed: 8:28:45 to 8:30:42 PM, all five levels, exit 0, no driver error, nothing stored.
- p67 launched at 8:31:02 PM with 2,667 rows, exactly p66's remainder, no held or excluded song. First songs 1fa21, 3dd3 and 12dc3 staged with no driver error. Supervisor 1543342, `assigned.json` SHA-256 `cdd0b2168b52540c88a0fa53c43b97625a752f23b776be140d27585457f10764`. Stops taking songs at 7:31 PM ET Dec 29.
- The problem can return as the file cache refills. Watch MemFree and `journalctl -k` for NV_ERR_NO_MEMORY.

## Uploads without pausing Spark C (Dec 28, 9:09 PM ET)

- Trial batch, 8:37:45 to 9:09 PM, while C converted: 36 of 37 archived; the last missed the publish time window. C's lowest available memory was 107.2 GiB, against the 106 GiB stop line.
- bb75 approved back-to-back batches until 1:00 AM with guards unchanged (109 GiB to start, stop below 106). The 9:58 and 11:58 PM pauses are cancelled. If a batch is refused or stops on memory, go back to pausing C.
- 9:52 PM: the guard stopped batch 1798512116 on one reading of 105.9 GiB, a normal dip while a song was generated. bb75 kept C converting; the guard now needs two low readings in a row, about 10 seconds apart. Batches restarted at 10:02 PM. If it trips twice more before 1:00 AM, uploads without a pause end for the night and C is paused once at 11:58 PM.

## Spark A p75 (Dec 28, 11:08 PM ET)

- p74 staged 124, held 2 (360f, 877: notes past audio), then ended at 11:08:23 PM on 27f: no eligible section anchor before the final 30 seconds. All three are held.
- The watcher launched p75 at 11:08:52 PM with 2,435 rows: p74's 2,434 left plus 1d26 for its one retry after the 8:21 PM dropped connection. 1d26 staged. Supervisor 527950, `assigned.json` SHA-256 `1c755e750c6aed3def09e03885f665bd082f28647e93433faccef58ccb9390df`. Stops taking songs at 10:08 PM ET Dec 29. Holds file: 218 IDs.
- Spark C: 310 held in p67 (notes past audio). Uploads without a pause ended at 10:33 PM after two more guard trips. C pauses at about 11:55 PM for one last batch.

## Spark C p68 (Dec 29, 12:27 AM ET)

- p67 staged 167, held 2 (310, 522: notes past audio), and was paused cleanly at 12:10:48 AM for one last upload batch. That batch was cancelled: Pico's DSH server ran out of memory and restarted at 11:52 PM. No uploads until after the Daily, at about 10:30 AM.
- p68 launched at 12:27:42 AM with 2,498 rows, exactly p67's remainder. First song 12fa2 staged. Supervisor 2819158, `assigned.json` SHA-256 `d3a719a948ea30f3f0dbd85824b7f44af52dfcea536ae1530721f67d8ad2011d`. Stops taking songs at 11:27 PM ET Dec 29. Holds file: 220 IDs.
- Spark A and both watchers were not affected by the DSH restart. c88f held in p75 (notes past audio).

## Quiet window and Spark C p69 (Dec 29, 2:46 AM ET)

- Both watchers were off from 1:24 to 2:46 AM. p68 staged 61, then ended at 1:57:21 AM on 8ad7: no eligible section anchor before the final 30 seconds. C sat idle for 49 minutes.
- The watcher held 8ad7 and launched p69 at 2:46:36 AM with 2,436 rows, exactly p68's remainder. First song 2dd staged. Supervisor 3425854, `assigned.json` SHA-256 `77648e39567f868aa6382e5120b78b95948c8a609e2927faf9e796fce9d34b6f`. Stops taking songs at 1:46 AM ET Dec 30. Holds file: 221 IDs.
- Spark A p75 kept running; 3c9a held (notes past audio). A had only 13.5 GiB truly free with about 85 GiB of file cache, similar to C before its GPU memory crashes, but no driver errors. bb75 asked about clearing A's cache at the 11:15 AM stop.

## Planned restarts: Spark A p76 and Spark C p70 (Dec 29, 11:05 and 11:08 AM ET)

- `restart-dec29` was merged as `f843c5a`. New phases no longer copy the old `archive` folder, and generator errors are logged at up to 2,100 characters.
- Spark A: p75 stopped after 531 songs (528 staged; late songs c88f, 3c9a and 277b7 held). p76 (supervisor 1437844) started at 11:05 AM with 3,399 songs, 1,495 of them from `catalog-3-a.json`.
- A's file cache was cleared during the stop, under Derrick's standing approval `apr-82b45cacd988`. Free memory went from 19.9 to 111.5 GiB; available memory went from 111.4 to 112.0 GiB.
- Spark C: p69 stopped after 380 songs, all staged. p70 (supervisor 1694773) started at 11:08 AM with 3,555 songs, 1,496 of them from `catalog-3-c.json`.
- 453, 10f87 and 1a67e, which crashed on Dec 28, went first in p70 and all staged. They are in `watch-c.retried`, so they get no further retry.
- New launch-file hash for both Sparks: `e2d84a86831cd0b939968cbf65df09c0bac4fd206efc3856f319d51540460957`. The service tree is unchanged.
- New songs are taken in until 10:05 AM ET (A) and 10:08 AM ET (C) on Dec 30.

## Upload pauses on Spark C, network drop, A p77 and C p71 (Dec 29, 11:33 to 11:46 AM ET)

- bb75 chose planned C pauses because upload batches kept tripping C's 106 GiB guard. Agreed with Backend3: one pause an hour at about :35, one batch each, last at 12:35 AM ET, none until the Daily ends. Guards are unchanged.
- Spark C: p70 staged 21 and was paused cleanly at 11:33 AM. The batch archived 11 songs, then D lost DNS for about 30 seconds and it stopped. p71 (supervisor 1874596) started at 11:46 AM with 3,534 songs.
- Spark A: p76 staged 22, held 1 (b473, notes past audio), then failed on 3aa01 at 11:40:28 AM ("socket hang up"). Pico could not reach A, C or D for a short time, so the watcher exited without a relaunch.
- The watcher's first restart was refused by its network probe. After a clean 36-request test on Pico, A, C and D, the second restart launched p77 (supervisor 1488302) with 3,375 songs. 3aa01 is held and gets its one network retry in the next phase.

## Spark C paused by day for uploads (Dec 29, from 12:35 PM ET)

- bb75's decision: getting songs live matters more than converting them early. Spark C stays paused from about 10:30 AM to 12:35 AM ET each day while Backend3 runs batches back to back, and converts overnight. Spark A converts all day. This replaces the hourly pauses.
- p71 staged songs from 11:46 AM and was paused cleanly at 12:35:19 PM. 45da is held (notes past audio); the next resume adds it to the holds file. C had 115.6 GiB available.
- To resume C: wait for Backend3's "uploads done" (last batch starts by 12:35 AM), then run `pause-phase.sh c p71 1874596 PIN TREE resume` before 1:20 AM ET, or after 2:45 AM. Never resume while a batch is running.
- To get C back early: create `.e5-recovery/standing55/c-hold` and wait for Backend3 to say the running batch has archived.
- Estimates to check after 3 hours: up to about 1,800 songs uploaded and 1,600 converted a day.

## Upload speed-up and Spark C's return to daytime conversion (agreed Dec 29, 3:39 PM ET)

- Measured: about 110 songs an hour uploaded (288 songs in 8 batches since 12:37 PM ET). bb75 approved parallel object uploads and 100-song batches, after an offline suite and a canary. Backend3 owns that change; canary expected around 6 to 7 PM ET.
- Until the switch, C stays paused from after the Daily (about 10:30 AM ET) until the night's last batch archives (last start 12:35 AM, done by 1:20 AM).
- Switch: when fewer than 500 songs wait on A and C together, Backend3 sets `c-hold`, the Lead confirms the count, and C resumes after the running batch archives.
- After the switch C converts by default. At 800 or more waiting, the Lead pauses C and sends "C paused"; Backend3 runs batches until fewer than 300 wait, then sends "uploads done". No batches from 1:30 AM until the Daily ends. Guards and the stop rule are unchanged.
- Finish date: about mid-March at today's rate; about late February projected with the speed-up. Recalculate from the measured rates.

## Spark A p77 → p78: BeatSaver download timeout, December 29, 8:03 PM ET

- p77 ended at 8:00:45 PM ET on song 47871. Its BeatSaver download timed out on the last of the converter's built-in tries. p77 staged 397 songs, held 5 for late notes and failed 1.
- The watcher does not know this error ("The operation was aborted due to timeout"), so it stopped without relaunching, as designed.
- Checks before relaunch: 12 of 12 test requests from Spark A succeeded, the 47871 ZIP downloaded in 1.3 seconds, and 36 of 36 requests from Pico succeeded.
- The Lead relaunched by hand with the usual script. p78 is supervisor 89745 with 2,972 songs; intake closes about 7:03 PM ET on December 30. First song 48445 staged.
- 47871 and the five late songs (7fb3, 58f, 2e1b, 8331, 2859d) are on the hold list, now 229 songs. 47871 and 3aa01 each get their one retry at the front of p79.
- **Watcher change, live 8:10 PM ET (891b2b5; bb75 approved, fresh review GO):** this exact timeout now counts as a dropped connection, with the same probe, one retry per song and no relaunch after 2 launches in an hour. A second BeatSaver timeout within an hour stops the relaunch, and the Lead holds the song and tells bb75. Only the watcher was restarted; p78 kept running.
- Known limit: the hour is counted back from when the check runs. After a late watcher restart, compare the two failure times by hand.

## Spark A p78 → p79: second BeatSaver timeout within an hour, December 29, 9:01 PM ET

- p78 ended at 8:54:50 PM ET on 2a097, 54 minutes after the first timeout. The watcher stopped, as the new rule requires. p78 staged 38 songs and failed 1. A was idle for about 7 minutes.
- Test downloads from Spark A and Pico: 18 of 20 took 0.8 to 2 seconds, one took 17 seconds (Pico) and one stalled past 30 seconds (A). The cause is not known. It is not one bad song.
- bb75 approved the relaunch. The restarted watcher passed its probe and launched p79 at 9:01:25 PM ET: supervisor 238374, 2,935 songs, 3aa01 and 47871 first for their one retry. 2a097 is held and gets its one retry in p80.
- **For tonight only, until 9:00 AM ET December 30 (bb75):** after a second timeout within an hour, the Lead holds the song, runs the probe, relaunches by hand and then tells bb75. A third within an hour stops A until bb75 answers. Any 429 or 503 from BeatSaver stops A at once. No relaunch between 1:30 and 2:45 AM ET.

## Spark A p79 ended on its first song; A stays stopped, December 29, 9:01 PM ET

- p79 ended at 9:01:57 PM ET, 32 seconds after launch: 3aa01's download timed out. 3aa01 has now used its one retry and stays held. 47871 was not tried, so it still has its retry and is first in line. 2a097 still has its retry.
- The Lead did not relaunch. Downloads were stalling too often for a relaunch to be likely to last.
- Test downloads, 9:05 to 9:10 PM ET, 18 per machine. Over 30 seconds: A 5, C 2, Pico 1. One of A's 4 test downloads from another site (speed.cloudflare.com) also stalled; C and Pico had none.
- Correction: `pilot.mjs` creates the BeatSaver provider with `attempts: 1`. Each download gets one 30-second try, not three. This corrects "the last of the converter's built-in tries" in the p77 entry above.

## Spark A p80 with download retry, December 29, 9:19 PM ET

- p80 launched at 9:19:38 PM ET: supervisor 257503, 2,935 songs, 2a097 and 47871 first for their one song-level retry. 3aa01 stays held for good. A was idle for about 18 minutes after p79.
- **Launch-file change (bb75 approved, fresh review GO):** `retry-pilot.py` (dacf711) makes `pilot.mjs` retry a timed-out BeatSaver request, up to 3 tries in total, waiting 5 then 10 seconds. Only the exact error "The operation was aborted due to timeout" is retried. A 429, 503 or any other error still fails at once. Each retry writes a `download-retry` line to `supervise.log`; its time is UTC.
- **New launch pin for A:** `cae8f4e60e59e614324f1625416d771c816a34d98e1f1559039d022ba80997f9` (in `watch-a.pins`). The service tree hash is unchanged. p79's `pilot.mjs` was patched after p79 ended, and later phases copy it.
- Test downloads on A just before launch: 1 of 12 stalled.
- **Spark C, before tonight's resume:** run `retry-pilot.py` on p71, write the same new pin to `watch-c.pins`, then `pause-phase.sh c p71 1874596 <new pin> <tree> resume`. The script has no quiet-window guard, so do not run it between 1:30 and 2:45 AM ET.

## Spark C resumed overnight as p72, December 30, 12:39 AM ET

- Backend3 finished uploads at 12:36 AM ET (1,182 songs since 7:27 PM). p71 was patched with the download retry, then resumed as p72: supervisor 2566661, 3,495 songs, launched 12:39:55 AM ET. 45da is on the hold list.
- C's new launch pin is the same as A's: `cae8f4e60e59e614324f1625416d771c816a34d98e1f1559039d022ba80997f9` (in `watch-c.pins`). The tree hash is unchanged.
- C converts until after the Daily on December 30 (about 10:30 AM ET). Then the Lead pauses it for daytime uploads.

## Spark C p72 → p73: dropped connection in the quiet window, December 30, 2:46 AM ET

- p72 ended at 1:37:56 AM ET on 31239: an AWS request was cut off ("socket hang up"). It staged 52 songs and failed 1. Nothing relaunches between 1:30 and 2:45 AM ET, so C was idle for about 69 minutes.
- Both watchers were off from 1:25 to 2:46 AM ET. C's restarted watcher passed its probe and launched p73 at 2:46:34 AM ET: supervisor 3279219, 3,442 songs. 31239 gets its one retry in p74.
- A's p80 kept running through the window.

## Spark C p73 → p74 → p75, December 30, 3:01 and 4:27 AM ET

- p73 ended at 3:01:21 AM ET on 3c3b (no section anchor in the final 30 seconds). It staged 13 songs. The watcher launched p74 14 seconds later, with 31239 first; 31239 converted on its one retry.
- p74 ended at 3:43:27 AM ET on e8ef, a dropped connection ("socket hang up"). It staged 29 songs. The watcher refused to relaunch because C had launched twice within the hour.
- The Lead's poller alert arrived only at the 4:27 AM ET wake-up, so C was idle for 44 minutes. The restarted watcher passed its probe and launched p75 at 4:27:51 AM ET: supervisor 3789859, 3,399 songs. e8ef gets its one retry in p76.
- Until the Daily, the Lead checks both Sparks every 20 minutes.

## Spark C p75 → p76, December 30, 7:00 AM ET

- p75 ended at 7:00:01 AM ET on 6798 (no section anchor in the final 30 seconds). It staged 115 songs. The watcher launched p76 16 seconds later: supervisor 400428, 3,284 songs, e8ef first. e8ef converted on its one retry.

## Spark A stopped on an unreadable cover; Spark C p76 → p77, December 30

- A: p80 ended at 9:09:49 AM ET on 121d0. It staged 570 songs, held 1 (3b392, late notes) and failed 1. The worker's Pillow cannot open the song's `cover.png` (`UnidentifiedImageError`, reproduced from a fresh download). A song fault, the same kind as 1a96d on December 25. The watcher refused the unknown failure.
- bb75's December 25 rule: a second song failing at the cover step stops that Spark until bb75 answers. A is stopped and bb75 is asked.
- C: p76 ended at 9:14:27 AM ET on a23b (no section anchor in the final 30 seconds). It staged 105 songs and held 2afc. The watcher launched p77 8 seconds later: supervisor 1075166, 3,177 songs.

## Spark A p81, December 30, 9:28 AM ET

- bb75 approved the relaunch. p81 launched by hand at 9:28:33 AM ET with the same script and files: supervisor 1499916, 2,363 songs. A was idle for about 19 minutes.
- bb75 also approved a watcher change, after a fresh review: an unreadable cover holds that one song and the next phase launches.
- Separate proposal, later: repair or strip the corrupt colour profile in the cover step so 121d0 and 1a96d can convert, the way BeatSaver handles it.
- **Unreadable-cover hold, live 9:36 AM ET December 30 (9cc2006; bb75 approved, fresh review GO):** when the cover step fails, the watcher downloads the song again and reopens its cover. Only `UnidentifiedImageError` holds the song and launches the next phase. Anything else still stops for the Lead. Only the watchers were restarted.
- Known limit: the "song changed" check does nothing while the lists carry no version hash. A republished song with another unreadable cover would be held, which is harmless.

## Spark C paused for day uploads, December 30, 10:25 AM ET

- The Daily finished at 10:22 AM ET (bb75). C's p77 stopped cleanly at 10:25:31 AM ET: 57 songs staged, none held or failed, 3,120 left. Supervisor was 1075166. C's watcher is off.
- C resumes from p77 after tonight's last upload batch, before 1:20 AM or after 2:45 AM ET, or earlier if fewer than 500 songs wait to upload.

## Cover step repaired, December 30, 12:49 PM ET (Bead da54-njq)

- Why: 121d0 and 1a96d failed because the colour-profile block in `cover.png` has a bad checksum, and the image library then refuses the whole file. The picture is intact.
- Fix: `bake-cover.py` drops that block, only when its checksum is wrong. Every other file is read as before. Commit 8f3bf5e, branch `fix/cover-bad-iccp`. bb75 gave the GO at 12:36 PM; a fresh reviewer said GO at 12:49 PM.
- New service folder on A and C: `service-a74b30b-cover-flow`, tree `5bd82d1b…`. It differs from `service-a74b30b-flow` only in that file. The launch pin stays `cae8f4e6…`.
- Spark A: still on the old folder. User service `aero-switch-a` runs `cover-switch.sh`: when p81 ends by itself, it links the new folder, puts 121d0 and 1a96d first in p82 and starts the watcher. Until then an inactive `aero-chain-a` is correct.
- Spark C: linked to the new folder while paused at p77, and `watch-c.pins` updated. Resume with the pins file as usual.
- Not proven yet: the two songs converting live on A.

## Cover step live on Spark A, December 30, 1:20 PM ET

- p81 ended by itself at 1:19:50 PM on 1d69d (Mixed has no section anchor; held). 191 processed: 186 staged, 4 held, 1 failed.
- p82 started at 1:20:09 PM on `service-a74b30b-cover-flow`, supervisor 1922749, 2,174 rows, watcher active.
- 121d0 and 1a96d went first and are both staged. Their 256 px PNG was checked by eye and all three texture sizes are present, so the fix is proven live.
- `cover-switch.sh` did its one job and is deleted; it stays in Git at 0a7e20c.
- To go back: pause A, link `service` to `../service-a74b30b-flow`, put tree `539a7a9a…` in `watch-a.pins`, then resume with it.

## Spark A p86: hand relaunch, and source ZIPs kept, December 30, 9:56 PM ET

- p85 ended at 9:48:51 PM on 4225: "Rulebook Mixed needs 1 eligible real section anchor after knee priority; found 0". The relaunch script does not know this wording, so `aero-switch-a` stopped before changing anything. p85: 41 staged, 1 held (10ba6), 1 failed. A was idle about 7 minutes.
- 4225 is held, with no retry. Relaunched by hand under bb75's standing OK of December 27, 7:58 AM. Holds file: 249 IDs.
- p86: supervisor 2841838, 1,733 rows, watcher active.
- **New launch pin on A: `c5f69e2a…`** (keeps each song's source ZIP, da54-5h2). Tree unchanged, `5bd82d1b…`. The first staged song, 4b7c, has a correct ZIP; no save errors.
- Rollback: old file in `/tmp/gpu-split.p85.before` on A, old pin `cae8f4e6…`.
- `keep-zip-switch.sh` is deleted: its steps were done by hand. C's p77 is already patched; it takes effect at the resume.

## Resume point before the Pico DSH restart, December 30, 10:42 PM ET

DSH on Pico restarts at 10:56 PM ET. Conversion and the watcher service keep running without it.

- **Spark A:** p86, supervisor 2841838, watcher `aero-chain-a` active, launch pin `c5f69e2a…`, tree `5bd82d1b…`. If p86 ends, the watcher launches p87 by itself on the same tree.
- **Late-note cut** (Derrick: "cut the notes"; bb75's GO at 10:37 PM): service folder `service-a74b30b-trim-flow`, tree `7eeab20e…`, on A and C.
  - A is **not switched and not armed**. `late-switch.sh` (64b66b0) passed a dry run; its fresh review is running. After the restart and a review GO: check the running phase, stop `aero-chain-a`, run the script as user service `aero-switch-a`. The 64 reruns are in `~/.local/state/aerobeat/late-picks-a`.
  - C is linked and `watch-c.pins` is updated. `watch-c` holds 39 reruns, which go first in the phase after p78.
  - The reruns are not live and have no output. Check the first cut song on each Spark: staged, title kept, nothing past the audio. If a title is dropped (da54-2fw), hold those uploads. Rollback: link `../service-a74b30b-cover-flow`, tree `5bd82d1b…`.
- **Spark C:** paused at p77 on purpose, 3,120 left. Resume after Backend3's "uploads done" and before 1:20 AM ET, otherwise after 2:45 AM, with `pause-phase.sh c p77 1075166 <pins file> resume`. Then check the first saved source ZIP and tell bb75 and Backend3.
- **After the restart:** start A's alert job again, and check that `aero-chain-a` is still active.

## Spark C resumed as p78, December 31, 12:57 AM ET

- The restart stopped nothing on A. A's late-note switch was armed at 11:08 PM ET (`aero-switch-a` active, `aero-chain-a` inactive) and waits for p86 to end.
- **Spark C:** p78, supervisor 2879942, 3,120 songs, pin `c5f69e2a…`, tree `7eeab20e…` (late-note cut). Started one minute after Backend3's last upload batch. The 39 reruns go first in p79. No repairs on C until "C paused".
- The first staged song, 70b6, has a correct source ZIP: file, index and manifest hashes match. No save errors. da54-5h2 is closed; building the originals is da54-9gb (Backend3).
- Stop `aero-switch-a` and `aero-chain-c` at 1:25 AM ET; start both again just after 2:45 AM.

## Late-note cut live on both Sparks, December 31, 3:12 AM ET

- p86 on A ended by itself at 3:12 AM ET on 9a51 (known rulebook limit, now held). The switch ran as planned and p87 started 15 seconds later: supervisor 3441830, 1,526 songs (1,462 left plus the 64 reruns, which go first), tree `7eeab20e…`.
- Checked outputs: f66 on C (a new song), 2648c and 2634c on A (reruns). All 19 charts of each end within the audio, titles are kept, and only 1 or 2 late walls were cut.
- a698 was held 0.46 s late in p86, just before the switch. It gets one rerun in p88 (`a698=p86` in `watch-a`).
- `late-switch.sh` is deleted. Rollback stays: at a phase end link `../service-a74b30b-cover-flow` and put tree `5bd82d1b…` in `watch-a.pins`.

## The two very late songs explained, December 31, 4:28 AM ET

- 2a494 (52 s late, held in p50 on A) and 1b67 (12 s late, held in p26 on C) were both held by the old converter, which ignored tempo changes. With the tempo changes applied, their last notes end at most 0.5 s after the audio.
- Neither has been rerun and neither is live (404 on listing and package). Each gets one rerun: 2a494 in p88 on A (with a698), 1b67 in p79 on C (with the 39).
- All 64 late-note reruns on A are staged; none failed or was held.

## Spark C paused for the day, December 31, 5:39 AM ET

- bb75's DAILY-DONE came at 5:36 AM ET. C stopped cleanly at p78: supervisor 2879942, 232 staged, none failed or held, 2,888 left. Its watcher is off and `STOP` is set on purpose.
- Backend3 has C for uploads, K5hog repairs and zh3r4's round 2.
- Resume tonight after "uploads done", before 1:20 AM ET or after 2:45 AM: `pause-phase.sh c p78 2879942 <pins file> resume`. The 40 reruns (39 late-note songs and 1b67) go first in the phase **after** the resumed one, p80.

## Spark A p88, December 31, 5:48 AM ET

- p87 staged 149 and held none, then ended on 55999 (no section anchor before the final 30 seconds; now held). The watcher launched p88 by itself: supervisor 3673599, 1,378 songs.
- The late reruns a698 and 2a494 staged first. All 19 charts of each end within the audio, and titles are kept.

## Spark C converting again as p79, December 31, 7:28 AM ET

- Backend3 does not need C before 10:25 AM ET, so C resumed: p79, supervisor 654483, 2,888 songs. The 40 reruns go first in p80.
- Pause C from about 10:15 AM and send Backend3 "C paused" by 10:25 AM. zh3r4's round 2 runs 10:30 AM to 1:00 PM; normal uploads start about 1:05 PM, last start 12:35 AM.

## Spark C paused again, December 31, 10:17 AM ET

- C stopped cleanly at p79: supervisor 654483, 131 staged, none failed or held, 2,757 left. Its watcher is off and `STOP` is set on purpose. Backend3 has C for zh3r4's round 2, then uploads.
- Resume tonight after "uploads done", before 1:20 AM ET or after 2:45 AM: `pause-phase.sh c p79 654483 <pins file> resume` starts p80. The 40 reruns go first in p81.

## Spark A cache cleared, now p89, December 31, 11:32 AM ET

- A had 18 GiB truly free and 76 GiB of file cache at 11:27 AM ET. I paused it between songs and cleared the cache under `apr-82b45cacd988` and A's sudo grant. Free memory went from 33 to 112 GiB.
- p88 ended as planned: 283 staged, none failed or held. p89 started at 11:32 AM: supervisor 25166, 1,095 songs.

## Spark A p90, December 31, 1:07 PM ET

- p89 staged 84 and held none, then ended on 2532b: a dropped connection (socket hang up), the first one on A today. The watcher launched p90 by itself: supervisor 190263, 1,010 songs. 2532b gets its one retry in p91.

## Progress and corrected finish date, December 31, 6:15 PM ET

- **Finish: about mid-March**, not Feb 24-26. The February date needed about 2,100 songs a day; the last 24 hours gave 1,584 (A 1,221, C 363). bb75 confirmed using mid-March.
- Library: 26,633 songs live, 14,962 of them (56%) with an original chart, no double counting. The whole catalog is about 146,000 songs.
- Not in the library yet: about 1,670 waiting to upload, 140 failed or held (about 40 queued for a rerun), about 117,600 still to convert.
- Originals have no 100% date: about 9,500 library songs are held for review, converter changes or mods. bb75 approved publishing about 150 clean ones tonight (Backend3, done by 11:20 PM ET).

## Spark A p91, December 31, 8:23 PM ET

- p90 staged 360 and held none, then ended on 24eb9: a dropped connection (socket hang up), the second on A today, seven hours after the first. The watcher launched p91 by itself: supervisor 866994, 650 songs. 24eb9 gets its one retry in p92.
- 2532b, the first dropped-connection song, staged on its retry.

## Next catalog batch for Spark A, started December 31, 8:30 PM ET

- A's list runs out about 9 AM ET January 1 (648 songs left at 8:27 PM). Next: 2,499 songs, catalog orders 8,501 to 11,002, all for A. Left out: songs already live or held, the never-convert IDs, and 54f90 (already in a list or a saved ZIP).
- Source ZIPs download to A's `~/aerobeat-scratch/catalog-zips` with the Dec 28 script, at most one per second, as user service `f979-catalog-dl`. It stops by 11:05 PM ET at the latest. ID list: `~/aerobeat-scratch/ids-8501-11002.json`.
- Then: Backend3 creates and verifies the queue jobs (asked 8:31 PM), I recompute digests from the ZIPs, and extend A with `extend-phase.sh` before about 7 to 9 AM.
- **Correction, 8:34 PM ET:** 54f90 belongs in the batch. We only have an older version of it, and it is not live. It is downloaded after the main run. Left out: af9 and aa3 only. Backend3 skips 8 songs with active jobs (563dd 562b3 56372 565ab 56488 5657f 56467 564c3), so about 2,492 jobs.

## The whole catalog, by popularity, without stopping (Derrick, December 31, 8:37 PM ET)

Derrick, via bb75: "once we're done with the popular songs on beat saver we should just be continuing on words till the rest of the catalog sorted by popularity".

- **Order, checked 8:37 PM ET:** `main.jsonl` holds 108,828 songs sorted by votes, with no gaps, down to the last one. 97,826 come after the batch now downloading (order 11,002).
- **Gap 1, short songs:** 13,868 songs under 60 seconds are in `short-under-60s.jsonl`, not in the main order. They need a small test first, because our mixed mode needs a section anchor before the final 30 seconds. Then they join by popularity.
- **Gap 2, new maps:** the list dates from December 27. Later maps and updates are not in it. Refresh it regularly.
- **Gap 3, not automatic:** each batch is started by hand (download, digests, queue jobs, extend). Until that is automated, start the next batch when a Spark has two days of songs left.
- To build: a job that prepares the next batch by itself at that level. It needs a fresh review and bb75's GO, and Backend3 owns the queue-job step.
- **Rule, 8:42 PM ET: reader first, extension second.** Never extend a Spark with songs the upload reader (`gpu-ready.py`) does not know. One such staged song raises KeyError and stops all uploads from that Spark. Wait for Backend3's "installed" for the order range. For orders 8,501 to 11,002 it should be in by about 7 AM ET January 1.
- bb75's GO, 8:39 PM: build the automatic batch job (worktree `.next-batch`, branch `feat/auto-next-batch`), test 50 short songs, add the list refresh. Queue command: Backend3, Bead aerobeat-web-assembly-qs9bc. The 50 short songs are staged in a separate folder outside `continuous-64`, and are not uploaded until bb75 has seen the results.
- **HOLD, 9:08 PM ET: no even-order catalog songs on Spark A yet, and no odd ones on C.** `gpu-ready.py` line 45 ranks odd orders only on A and even orders only on C. Any other staged song raises KeyError on line 58 and stops that Spark's uploads. Backend3 is asked to fix it (fresh review plus bb75's GO). Fallback without a code change: extend A with the odd orders only, about one day of songs.
- **Hold lifted in part, 9:29 PM ET:** Backend3 installed the fixed reader (`2eafcdf8`, range map 8,501 to 11,002 on A). It knows orders 8,501 to 8,700 so far, odd and even. Only extend A inside `accepts_even_on_a` in `reader-installed.json`. Plan: one extension tonight, about 11:30 PM to 12:50 AM, with everything installed by then; the rest after the Daily.
- **Downloads done, 9:32 PM ET:** 2,500 ZIPs on A, no errors or faulty ZIPs. Full digest file `digests-8501-11002.jsonl` (SHA-256 `8527da5a…`) sent to Backend3 at 9:39 PM. The 50 short songs are downloaded too (`digests-short-sample.jsonl`, `62db6db1…`).
- Extend A only with the exact rows the installed reader was built from, not with everything inside its order range.
- **Automatic batch job (da54-5de):** first review of `73e9fa7`: GO WITH FOLLOW-UPS. Four fixes are required before it goes live: alerts that reach someone, lost connections during an extension, a stricter reader check, and songs unaccounted for at the end of a batch. The coder is on them; then a fresh check and bb75's GO.

## Spark A extended, now p92, December 31, 10:54 PM ET

- Backend3 created and verified all 2,492 jobs for orders 8,501 to 11,002 and installed the reader (`a0713e13`) for all of them, odd and even. No refusals. Only the 8 already-active songs are left out.
- List: `catalog-4-a.json`. All rows matched the digest file (version, SHA-256, intermediate key). Source rows: `installed-8501-11002.jsonl`, SHA-256 `06d5e60a…`.
- p91 ended as planned: 134 staged, none failed or held. p92: supervisor 1132141, 3,008 songs (516 older ones first), same pin and tree. 24eb9 gets its retry in p93.
- A has about two and a half days of songs. Start the next batch (from order 11,003) at the two-day mark, about midday January 1, unless the automatic job is live.

## Spark C resumed as p80, January 1, 12:42 AM ET

- Tonight's uploads finished at 12:40 AM ET. C runs p80: supervisor 1471968, 2,757 songs. The 40 reruns go first in p81. Pause C after the Daily and send Backend3 "C paused".

## Next catalog block for Spark A, prepared January 1, 2:10 AM ET

- bb75's GO at 2:00 AM ET (via Backend3). Orders 11,003 to 13,511, all for A: 2,500 songs. 9 songs with active jobs are left out; no exceptions. The Spark entry is in `catalog-spark.json`.
- Downloads start after the Daily-done note (about 5:45 AM) and take a bit over an hour. The digest file goes to Backend3 at about 7 AM. Extend A only after its reader install.
- `~/.local/state/aerobeat/daily-done` is now a folder. 4a82's `touch` and Backend3's dated markers inside it both work, and the automatic job reads its modified time.
- **To fix before the automatic job goes live:** `queue-range.sh` now takes `<first> <last>` before the digest file, but `next_batch.py` does not pass them yet.

## Spark A p93, January 1, 2:46 AM ET

- p92 staged 166 and held none, then ended at 2:26 AM ET on 6b07 (no section anchor before the final 30 seconds; now held). It fell in the quiet window, so A was idle for 20 minutes. The watcher launched p93 at 2:46 AM: supervisor 1441493, 2,842 songs, with 24eb9's retry first.

## Spark C paused, next downloads started, January 1, 5:40 AM ET

- The Daily finished at 5:35 AM ET. C stopped cleanly at p80: supervisor 1471968, 243 staged, none failed or held, 2,514 left. `STOP` is set on purpose. Resume tonight with `pause-phase.sh c p80 1471968 <pins file> resume` (p81); the 40 reruns go first in p82.
- Downloads for orders 11,003 to 13,511 run on A since 5:39 AM (`f979-catalog-dl`, log `digest-11003.log`).

## Spark C converting again as p81, January 1, 5:49 AM ET

- Uploads cannot start before 10:15 AM ET (hours rule in Backend3's script), so C resumed: p81, supervisor 1851204, 2,514 songs. Pause it from about 10:03 AM and send Backend3 "C paused" by 10:15. The 40 reruns go first in p82. On later days, pause C at about 10 AM instead of right after the Daily.
- The 50 short-song jobs exist: `.e5-recovery/short-sample/pins-000.verified`, SHA-256 `91bd9b55…`.

### Automatic next batch merged but off, January 1, 6:08 AM ET

- `next_batch.py` (Bead `da54-5de`) is merged. It is not switched on. A fresh reviewer gave GO, and all 50 tests pass.
- `alert-wait.sh` brings its alerts to the Lead's session. A test alert arrived at 6:08 AM.
- bb75 approved the switch-on once orders 11,003 to 13,511 are on Spark A, outside the Daily. The Lead watches and reports the first batch. The job must run from the `.e5-song-service` checkout.
- `short-test.sh` runs the 50 approved short songs in `short-test/`, a folder that the upload reader never scans. bb75 approved Spark C's 26 songs for about 9:20 AM on January 1, with C clear by 10:10 AM. Spark A's 24 follow in a later pause. Nothing is published before bb75 has seen the results.

### Spark A extended to order 13,511 as p94, January 1, 8:27 AM ET

- The upload reader for orders 11,003 to 13,511 was installed at 8:25 AM. All 2,499 installed rows match the digest file. 1cee9 has no published version and is left out.
- p93 ended as planned with 275 songs staged. p94 started with 5,066 songs (supervisor 1908235), and its watcher is running.
- Songs 56630, 56622, 5661b and 5664b are not added. They already have catalog rows for an older source version, and this pipeline only makes first conversions. They wait for the version-refresh work, so their range entry 900001-900004 is removed again.
- The automatic next-batch job is switched on with bb75's OK: user timers `aero-next-batch` and `aero-next-batch-health`, every 15 minutes, run from this checkout. Switch off: `systemctl --user disable --now aero-next-batch.timer aero-next-batch-health.timer`.

### Spark C paused, 26 short songs converted, January 1, 9:26 AM ET

- p81 ended as planned at 9:19 AM with 173 songs staged. C stays paused for the uploads until tonight.
- All 26 short songs (4.5 to 59 seconds) converted in under 7 minutes, with no failures. They are in `short-test/s1` and are not published.
- All have Boxing and Flow charts and knee strikes. None has Mixed switches: the rules need 30 seconds before a switch and 30 after it, and the packages mark Mixed as unavailable. Most have no lane changes either, also marked.
- The automatic next-batch job started its first batch at 8:33 AM: 2,500 songs for Spark C, orders 13,512 to 16,017. Its download stopped at 9:22 AM on a failed name lookup. The alert arrived, and the download was resumed at 9:28 AM.

### Spark A short songs stopped at 1241f, A converting as p95, January 1, 9:35 AM ET

- p94 ended as planned at 9:33 AM with 58 songs staged. p95 started at 9:35 AM with 5,008 songs (supervisor 1996612), and its watcher is running.
- 7 of A's 24 short songs converted. The run then stopped on 1241f, which is 2 seconds long: the note generator crashed. It is not tried again. 16 songs are not tried yet.
- bb75's plan for now: songs of 10 seconds or more (11,742) join the main order by popularity. The 2,126 shorter ones are held in their own list, and Derrick may still add them. Nothing short is published before bb75 has seen A's results.

### Second short-song pause on Spark A stopped at b361, A converting as p96, January 1, 9:45 AM ET

- p95 ended as planned at 9:44 AM with 5 songs staged. p96 started at 9:45 AM with 5,003 songs (supervisor 2005188), and its watcher is running.
- 2 more short songs converted (467a, 754). The run stopped on b361, which is 14 seconds long, with the same crash as 1241f. 13 songs are not tried yet.
- Cause (Bead `aerobeat-web-assembly-duhph`): a log line in the note generator fails when a level has too few notes to get a star rating. The short-song merge waits for a fix.
- Short songs so far: 35 of 37 converted (C 26 of 26, A 9 of 11).

### Short-song test finished, Spark A converting as p97, January 1, 9:56 AM ET

- p96 ended as planned at 9:53 AM with 6 songs staged. p97 started at 9:56 AM with 4,997 songs (supervisor 2065648), and its watcher is running.
- Spark C has had a generator fix since November 30 that Spark A lacks (gambit-bsgen f15bc5a, one log line). The test used a copy with that fix, `~/aerobeat-worker/bsgen-duhph` on A. The live generator on A is unchanged.
- With the copy, all 13 untried songs converted. b361 got past the old crash and failed at a second place, because one of its difficulties has no notes. 1241f was not reached.
- Result: 48 of 50 short songs converted and staged, none published. The two failures are 1241f (2 seconds) and b361 (14 seconds). See Bead `aerobeat-web-assembly-duhph`.

### Generator file on Spark A updated, converting as p98, January 1, 10:01 AM ET

- With bb75's GO, Spark A now runs the same `generate.py` as Spark C (SHA-256 33e84c72). The old file is `~/aerobeat-scratch/generator-before/generate-93ba7d4c.py` on A.
- p97 ended as planned with 5 songs staged. p98 started with 4,992 songs (supervisor 2071154), and its watcher is running.
- Every version of the 48 converted short songs was checked. 43 are clean (13 to 59 seconds). 88bd, 15ee1, 21910, 13f14 and 8593, all under 10 seconds, have charts without notes when knee strikes are on. They are held. This corrects the 9:26 AM entry, which said that all 26 songs on C have full charts.
- bb75's limit for now: songs of 20 seconds or more join the main order. Songs of 10 to 19 seconds wait for Bead `aerobeat-web-assembly-moe7z`.

### 43 short songs approved for publishing, January 1, 10:06 AM ET

- bb75 approved publishing the 43 clean short songs under their own order range. Backend3 has the exact list: `~/.local/state/aerobeat/catalog-list/short-publish-43.jsonl` on Pico. Two of them get a play test afterwards.
- The new song order is prepared but not used: `proposed-main-20s.jsonl` (117,627 songs, SHA-256 e43bdc55) and `proposed-short-20s.jsonl` (5,069 songs) in the same folder. Orders 1 to 16,017 do not change. The swap needs bb75's final GO after block 13,512 to 16,017 has left the queue.

### 43 short songs ready for upload, January 1, 10:12 AM ET

- They are in `continuous-64/p0-short` on each Spark (21 on A, 22 on C), orders 950001 to 950043. This folder is for uploads only and is not a conversion phase. The installed reader accepts all 43.
- They upload after the songs already waiting, around late afternoon ET by Backend3's estimate. The 5 held songs stay in `short-test`.

### Spark A stopped on a dropped connection, relaunched as p99, January 1, 10:29 AM ET

- p98 ended at 10:23 AM on 2b536 ("socket hang up", the only error). The network test passed afterwards.
- The watcher did not relaunch. It allows fewer than 2 launches in an hour for a network error, and this morning's planned restarts for the short-song test counted. The Lead relaunched by hand with the same steps.
- p99 runs under supervisor 2088497. 2b536 is first in p100 for its one retry.

### Orders 13,512 to 16,017 queued for Spark C, January 1, 11:27 AM ET

- All 2,498 queue jobs are verified and match the digest file. 4bda and 6be3 have faulty ZIPs and are left out. The list is `catalog-6-c.json`.
- The job had stopped at 11:16 AM with "STOP pins-024 part2 create", after all groups were verified. Most likely `queue-range.sh` was changed while it ran. A second run finished normally. Do not change that script during a run.
- Next: Backend3 installs the upload reader. The job extends Spark C after tonight's resume.

### Song order swapped, January 1, 11:30 AM ET

- With bb75's final GO, `main.jsonl` now has 117,627 songs (SHA-256 e43bdc55). It gained 8,799 songs of 20 to 59 seconds, sorted in by popularity after order 16,017. Orders 1 to 16,017 did not change.
- `short-under-60s.jsonl` now holds 5,069 songs: those under 20 seconds and the 50 test songs.
- For a rollback, the old lists are in the same folder as `main.e2bafb23….jsonl` and `short-under-60s.bbfc7511.jsonl`. `queue-range.sh` and `extension.sh` must go back with them.
- The upload reader for orders 13,512 to 16,017 was installed at 11:29 AM.

### Spark A relaunched as p100, January 1, 12:50 PM ET

- p99 staged 126 and held none, then ended at 12:50:15 PM on 2ac28 (no section anchor before the final 30 seconds; now held). The watcher launched p100 by itself 20 seconds later: supervisor 2270737, 4,850 songs.
- 2b536 passed its one retry as the first song of p100.
- Pico's DSH restart at 12:32 PM did not touch the watcher, the next-batch timers or the conversion.

### Generator fix for songs without notes, January 1, 2:06 PM ET

- p100 staged 62 songs and ended at 1:58 PM on 3971 (no section anchor before the final 30 seconds; now held). The watcher launched p101 by itself. p101 was paused on purpose at 2:01 PM for the test below, after 3 songs.
- **Fix:** the generator prefers an attempt that has notes. If a difficulty has none at all, it refuses the song: "no notes for Easy in a 14 s song". Before, it crashed. Source: gambit-bsgen `fix/empty-difficulty` `274b2a4`. Reviewer GO and bb75 GO.
- **Test on Spark A** (`short-test/s4`): b361 (14 s) and 1241f (3 s) were both refused with that message, and the run carried on past the first refusal. Both stay out of the catalog.
- **Installed on A and C:** `~/aerobeat-worker/bsgen/scripts/generate.py`, SHA-256 `5436c0b0208e…`. Rollback on each Spark: `~/aerobeat-scratch/generator-before/generate-33e84c72.py`, copied back while that Spark is paused.
- **Watcher:** it now holds such a song and relaunches, for songs under 1 minute only. In a longer song it stops for the Lead.
- A resumed at 2:02:44 PM as p102: supervisor 2413862, 4,784 songs. Its first two songs converted normally. C uses the fix from tonight's resume.
- Still open: lowering the song limit from 20 to 10 seconds needs bb75's GO.

### Tonight: Sparks reserved for the DeepSeek go-live, January 1, 7:45 to 10:45 PM ET

- bb75 (2:12 PM ET): the Chip Coordinator has all four Sparks in this window and gives 15 minutes' notice. Park A at a song boundary with `pause-phase.sh`, keep C paused. Backend3 handles the claims.
- Resume A and C only after the Chip Coordinator says it is done. C also waits for Backend3's "uploads done". The quiet window of 1:30 to 2:45 AM ET still applies.
- 722f (17 s, 4 to 13 notes per difficulty) is published as planned, and a707 plays it. The generator's choice rule stays. Derrick decides on the 10-second limit.

### No length limit any more, January 1, 2:22 PM ET

- Derrick, relayed by bb75 at 2:15 PM: "I personally have no issue with very short songs being playable in AeroBeat, so if there's no technical limitation, then the floor should be whatever the bsgen converter supports".
- No fixed minimum was found. Every difficulty needs at least one note. The shortest converted song has 4.5 seconds. 1241f (3 seconds) was refused.
- Backend3 swapped the order at 2:20 PM: `main.jsonl` has 122,646 songs (SHA-256 `f1088e7a…`), 5,019 more, sorted in by popularity after order 16,017. Orders 1 to 16,017 did not change. `short-under-60s.jsonl` now holds only the 50 test songs.
- Rollback copies in the same folder: `main.e43bdc55….jsonl` and `short-under-60s.cd879605.jsonl`. `queue-range.sh` and `extension.sh` must go back with them, and `SHORTEST` in `refresh_order.py` to 20.
- **Do not queue orders from 16,018 on yet.** In songs of about 5 to 9 seconds a knee strike can clear all notes of a chart. bb75 decides on two changes first: mark knee strikes as unavailable in that case, and record a song without notes as refused without ending the run.

### Three fixes installed on Spark C, January 1, 3:53 PM ET (Spark A still to do)

- **Knee strikes:** if one would leave a chart without notes, the song gets "knee strikes unavailable" and keeps its notes. Service branch `fix/knee-empty-chart` `145a909`.
- **Songs without notes:** a refused song under 1 minute is held with reason `no_notes` and the run goes on. The tenth in a row ends the run. `no-notes.py` patches `gpu-split.mjs`.
- **0qayo:** generated Flow keeps one swing per hand at each moment. Authoring branch `fix/one-swing-on-f97b310` `8ca49be`: the deployed f97b310 plus only that change. On 41 converted songs it removed 8 of 110,989 Flow notes and changed nothing else.
- All have a fresh review and bb75's GO. Backend3's upload reader that accepts `no_notes` (SHA-256 `38639fdc…`) is live.
- **C:** `continuous-64/service` links to `../service-a74b30b-knee-swing`, tree `26c95223…`, launch pin `b94c6b7f…`, both in `watch-c.pins`. p81 is patched and stays paused. Resume with the pins file as usual.
- **A, in tonight's 7:45 PM pause:** pause with the old pins first. Save `gpu-split.mjs` and `pilot.mjs` to `~/aerobeat-scratch/before-knee-swing/`, link the folder, run `no-notes.py` on the ended phase, write the same pin and tree to `watch-a.pins`, then resume.
- **Rollback:** pause, link `../service-a74b30b-trim-flow`, copy both saved files back into the ended phase, put pin `c5f69e2a…` and tree `7eeab20e…` in the pins file, resume. Never roll back the reader or the scripts once a `no_notes` row exists.
- Do not use `tempo-switch.sh` or `switch-now.sh` any more: they do not know this folder.
- Then: convert 88bd, 15ee1, 21910, 13f14 (C) and 8593 (A) again with `short-test.sh … bsgen <ids>`, unpublished, and show bb75. The first song without knee strikes needs a707's end-to-end check before it goes to the catalog. Orders from 16,018 on stay out of the queue until A is done too.

### End-to-end check of 21910 passed (January 1, 7:47 PM ET)

- a707 played 21910, a 6-second song with knee strikes unavailable, in a local build (`e60e04305`, UI `b84fd12`) with recorded test data. Flow, Boxing and VR Mixed 360 ran to Results with Knee Strikes on, and Flow with Knee Strikes off. No knee cue, wait or missed knee. The song row says "Short song - some settings disabled."
- One harness check failed in all four runs: it expected only one package to be fetched. The game also fetches nearby settings ahead of time, so the check was wrong, not the song.
- The live site's code has the same "Short song" handling (checked 7:48 PM). No real catalog fetch was tested, because nothing was published.
- This clears songs with knee strikes unavailable for upload. Evidence on Pico: `/home/derrick/.dsh/projects/aerobeat/evidence/21910-local/`.
- The Chip Coordinator's Spark window moved to 9:15-10:45 PM; A is paused on the 9:00 PM notice. A p102 ended 7:17 PM on 4a36a (no queue job for its version, held); p103 has supervisor 2846993 and 4,529 songs.

### Spark A paused and the three fixes installed (January 1, 8:45 PM ET)

- The Chip Coordinator moved the window to 9:00-10:30 PM. A p103 stopped cleanly at 8:45 PM with 67 songs staged, none held or failed; 4,462 are left.
- A now has the same service folder, launch pin and pins file as C. The old `gpu-split.mjs` and `pilot.mjs` are in `~/aerobeat-scratch/before-knee-swing/` on A. For a rollback, follow the C section, with the ended phase p103.
- Resume only after the Chip Coordinator says done: `pause-phase.sh a p103 2846993 $P $T resume`. First redo 8593 with `short-test.sh`.
- After the first good songs on A, tell Backend3 that orders from 16,018 on may be queued.

### Spark guards stopped; A and C stay paused overnight (January 1, 10:28 PM ET)

- The Chip Coordinator finished at 10:11 PM. Its model had made the memory guards on A, C and D stop at 8:48 PM, so nothing can convert or upload. bb75 decided to leave them off until after the January 2 Daily.
- Steps to start them again and resume both Sparks: `2027-01-02-guard-relaunch.md`. Reviewed, waiting for bb75's GO.
- A: p103 stopped with 67 songs staged, 4,462 left. C: p81 stopped with 173 staged, 2,341 left. The fixes are installed on both; 8593 still has to be redone on A.
