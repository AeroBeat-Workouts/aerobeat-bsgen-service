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
