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
