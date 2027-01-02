# Start the Spark memory guards again (January 2, 2027)

**Status:** reviewed, not run. Backend3 and a fresh reviewer found nothing blocking on January 1. Needs bb75's GO, after the Daily.

## Why

Each Spark has a small guard (`host_supervisor.py`). It stops our work if memory use grows by 48 GiB. On January 1 at 8:48 PM ET the Chip Coordinator loaded a large model on A, C and D. The growth was 49 to 53 GiB, so all three guards stopped and left a STOP file. Our work was already paused on A and C. Conversion and uploads refuse to start without a running guard.

## Steps (Lead: A and C. Backend3: D)

1. Confirm that the other team's model is unloaded, and that A, C and D are claimed for AeroBeat.
2. `ops/spark-prebake/guard-start.sh <a|c|d> check` changes nothing. It prints the last log lines and must end with `ready`.
3. `guard-start.sh <a|c|d> start` renames STOP, starts the same guard file as before and waits for its first reading. If that fails, STOP is put back and the script can run again. While a guard runs, a second `start` is refused ("STOP is missing").
4. Backend3: upload scripts that read `/proc/<guard pid>/fd/1` still name the old pids (A 4080770, C 1992558, D 2463859). Backend3 moves them into one shared file first.
5. A: redo 8593 with `short-test.sh`, then `pause-phase.sh a p103 2846993 $P $T resume`. C: `pause-phase.sh c p81 1851204 $P $T resume`. Both use the pins files.

## Good to know

- The new guard measures from the memory in use when it starts. Starting it while another model is loaded would hide that model, so the step needs an empty GPU and 105 GiB available.
- **This will happen again** each time another team loads a large model on these Sparks. Then: pause, let them work, run these steps.
- Rollback: `kill <new guard pid>`. The guard puts STOP back itself. Pause our work first. `start` works again afterwards.

## Checks so far

- `test-guard-start.sh`: all passed on Pico, with fake memory and a temporary home.
- `check` on the real A, C and D at 10:18 PM ET, January 1: all three ready. No phase folder had a STOP from the guard.

## January 2 result

- 4a82's Daily passed at 5:31 AM ET; Pico's `daily-done` marker was updated at 5:34:48 AM ET.
- 5:41 AM ET: A and C `check` printed `ready`; both guards started with first readings. New guard PIDs: A `3446804`, C `4075536`. Sent to Backend3 for the shared PID file and D start.
- No worker was changed or launched. The installed worker fetches BeatSaver archive URLs even for songs already in the connected library. Under current music-source restrictions, Pico will not run those downloads. C is also held for Backend3's upload clearance.
- 5:55 AM ET (restart Lead, pico Task Lead under bb75): checks passed on A and C. Both guards live, watchers stopped, p103 ended intake-stop, no p104, pins `b94c6b7f…`/`26c95223…` on both, GPUs empty.
- 8593 redone on A in `short-test/s5`, staged only: 1/1 staged, knee strikes unavailable on all 9 charts, no 429/503.
- On hold: Backend3, who owns the A and C claims, refused external song downloads on his claims until bb75 confirms the source. C also stays paused for an active D batch (needs C ≥109 GiB) until Backend3 sends "uploads done". Orders from 16,018 on stay held. Next, on bb75's GO: `pause-phase.sh a p103 2846993 $P $T resume`.
- 5:57 AM ET: on bb75's GO (BeatSaver catalog conversion under apr-f7c7baddd6c7, with the download limits), `pause-phase.sh a p103 … resume` launched A **p104**: supervisor `3508094`, 4,462 songs, first `1255d`, watcher `aero-chain-a` active. No new holds (190 in total).
- First songs clean: `1255d` and `1359a` staged with knee strikes available, no 429/503, guard reading normal. C p81 stays paused until Backend3's "uploads done". Orders from 16,018 on stay held until C also has clean first songs.
- 6:22 AM ET: bb75 gave the 16,018+ download job to this Lead. It is the existing `aero-next-batch` timer (`next_batch.py`, every 15 minutes). It waits now at the C 13,512–16,017 extend step for Backend3's reader install. Dry-run: next batch Spark C, orders 16,018–18,524, 2,500 songs, 7 left out as active. bb75: let it start automatically, watch each step, and stop it on a 429/503, a guard trip, or near the Daily. Report when that batch is downloaded and hash-checked.
- 6:30 AM ET: A p104 ended as worker-failure after 25 staged. 22c9b failed on "socket hang up" (ECONNRESET), not a 429/503. The watcher relaunched A as **p105** (supervisor `3521914`, 4,436 songs), with 22c9b marked for its one network retry. 1 failure this hour; the stop limit is 3.
- 6:45–7:24 AM ET, Latest live-catalog plays on Chip slot 2 (bb75 request; build 056fe26, QA Pro, muted, no 429/503). 10dcc PASS 10/10. 722f PASS 10/10. 21910: hint OK, but preparation stuck at "download error" after Workout (open finding). 32632 reaches Results; the notes match the package tempo map within 2 ms around 55/111/183 s. Whether that map matches the audio is not checked by ear. Evidence: chip `~/aerobeat-kits/qa2625/out-lead-*`. Slot released to 81cf at 7:24 AM ET.
