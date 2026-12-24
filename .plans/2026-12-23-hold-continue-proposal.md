# Keep a phase running after a notes-past-audio failure

December 23, 2026. Revision 2, for review. Not live.

Revision 1 (7a7e621c) is withdrawn. Backend3 found that D's `gpu-ready.py` stops on a
held row, and reviewer 90f3a98c asked for an explicit flag instead of matching text.

`ops/spark-prebake/hold-continue.patch` applies to the current A/C phase code plus a
separate copy of `service-a74b30b`. Its chart-sanity.js is Backend3's reviewed 920853a.

- The service returns `timingOnly: true` when every problem is notes past the audio.
- `gpu-split.mjs` returns a held row for that flag only. Every other failure still throws.
- `pilot.mjs` writes `first-ok` on the first staged song, even after earlier holds.
- Held rows stay in `pilot-0.jsonl` in order, so `next-suffix.py` never retries them.
  Their IDs are also added to `stock-holds.json` at the next relaunch.

Tested offline on Spark C: 4/4 through the real pipeline and converter, with fake audio,
analysis and model output (`hold-continue.offline.mjs`). An overrun plus an empty
difficulty still ends the phase. The existing `gpu-split.offline.mjs` also passes.
Not tested: a real failing song through the GPU path.

**D must change first.** `gpu-ready-held.patch` is a proposed two-line change for Backend3
to review and apply to its own reader. In a small fixture the current reader stops on a
held row; the changed one skips it and selects the next staged song.

Rollout after approval, one Spark at a time and only between phases: create the new
service folder beside `service-a74b30b`, point `continuous-64/service` at it, and patch
the new phase only. The code check value changes, so record the new one. Roll back by
restoring the link and starting the next phase from the old code.

## Check against C's live code, 11:04 PM ET

The patch (9fbeda55) applied with zero fuzz to an exact copy of C p23 and
`service-a74b30b`. Only the four intended files changed. On that tree the new tests
passed 4/4 and `gpu-split.offline.mjs` passed 1/1. The live folders were not changed.

| Combined SHA-256 | Current | Patched |
|---|---|---|
| Service files | `b8b0c8a5e2a4d1465232c4ce50a871ab82c812cdc0ff01dc5e7a40cd8f7b30d2` | `68ee300688b951b6dcdad347ec5f8e2d549b64f3a54a81d6b6ac607ffcdf2eb8` |
| Phase code | `da7bf13984f4c691efbd66cf1002809783052c27b6352c97e3f200c2cb333c67` | `8003871ca9021b57b52ccaf72e0deed74635513883f1c94cc477857526c6d977` |

Still needed: 90f3a98c's GO naming the C canary, and the D reader change in place and
confirmed. bb75 authorized this Lead to apply it after Backend3 declined. It is not applied.

## Independent review, 11:26 PM ET: GO for the Spark C canary, with conditions

A fresh Opus 5.6 reviewer checked 9fbeda55 against live C p23. No blocking findings. These
steps replace the rollout and rollback above. "Exact copy" means
`~/aerobeat-scratch/hold-continue/exact` on Spark C.

**Before launch:** one real D selection must run cleanly with the new `gpu-ready.py`.

**Switch C** after its phase logs "done":
1. Point `continuous-64/service` at `../service-a74b30b-hold-9fbeda55` (already in place,
   service hash 68ee3006, not linked until the switch).
2. Create the next phase with `next-suffix.py`. Copy in `gpu-split.mjs` (e069e15d) and
   `pilot.mjs` (21bd8dbb) from the exact copy, then check their hashes.
3. Run the offline check, then launch as usual.

**Read every held row.** Roll back if "audio ends at" is only a few seconds, or if anything
other than notes past the audio is held. Also stop after three holds in a row.

**Roll back:**
1. `touch STOP` in the canary phase and wait for "done".
2. Point the link back to `../service-a74b30b`.
3. Create the next phase. `next-suffix.py` copies the patched files, so restore
   `gpu-split.mjs` (27b757f9) and `pilot.mjs` (c8791566) from p23 and check them.
4. Keep the new `gpu-ready.py`. The old one fails on any held row and would stop selection
   for A, C and D.

**Fix before Spark A:** if the audio length can't be read and lead silence was added, a
healthy song is wrongly held. The reviewer reproduced this offline. Set `timingOnly` only
when the source length is a finite number above zero.

Phase-code hash formula, run inside the phase directory:
`sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum`. It was taken before the test
file was added to the exact copy.

**11:34 PM ET:** the first D selection with the new reader was clean: gpu1798086659 chose
37 songs (A 13, C 12, D 12) and began publishing with an empty error file. C may switch at
its next natural phase end.

`hold-length.patch` is the unreadable-length fix, applied on top of 9fbeda55. It is for
fcb's review and is needed before A switches. It is not in C's canary folder.

## Canary service folder now includes the length fix (11:53 PM ET)

fcb approved `hold-length.patch` for the Spark C canary. The folder to link is
`service-a74b30b-hold-length` (tree `8e98383f9637edb681a1d0eb74e4fc96145a6fce4b6ae256d2af930bd78aea51`).
It replaces `service-a74b30b-hold-9fbeda55`, which is now unused.
Only two files differ from the live service folder:

- `src/domain/chart-sanity.js`: `4ab51057be8bc36e4f7701bdba6f290f93faef08b622022e31e6ea4b126655ad`
- `src/pipeline/generate.js`: `f58e957d2031797287f441a3535d16d0fe7d9431df7a6a1b98bacb53c6cb88ba`

It is staged but not linked. Linking back to `../service-a74b30b` restores both files.

## Canary proven on Spark C (Dec 24, about 3:40 AM ET)

- C p26 held a real late song, 2645a: notes end at 270.8 s, audio ends at 262.3 s, reason `notes_past_audio`.
  With tempo changes applied the notes end near 257 to 258 s, so this is probably the known tempo issue.
- The phase kept running and staged the next song, 3d6a1, at 3:39:57 AM ET.
- 2645a left nothing in the spool or archive. D's reader (`27f36152…`) ran cleanly on p26: it listed all
  58 staged songs, including 3d6a1, and skipped 2645a.
- Do not restore the old `gpu-ready.py` now: it would stop upload selection on the held row.
- Next on C, at the next natural phase end: the no-cut folder `service-a74b30b-nocut`.
