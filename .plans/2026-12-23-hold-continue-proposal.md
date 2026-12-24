# Keep a phase running after a notes-past-audio failure

December 23, 2026. For fcb's review. Not live.

`ops/spark-prebake/hold-continue.patch` applies to the current A/C phase code plus a
separate copy of `service-a74b30b`. Its chart-sanity.js is Backend3's reviewed 920853a.

- The service marks a failure "timing only" when every problem is notes past the audio.
- `gpu-split.mjs` returns a held row for that marker. Every other failure still throws.
- `pilot.mjs` writes `first-ok` on the first staged song, even after earlier holds.
- Held rows stay in `pilot-0.jsonl` in order, so `next-suffix.py` never retries them.
  Their IDs are also added to `stock-holds.json` at the next relaunch.

Tested offline on Spark C: 3/3 with a stubbed pipeline (`hold-continue.offline.mjs`).
Not tested: a real failing song through the GPU path.

Rollout after approval, one Spark at a time and only between phases: create the new
service folder beside `service-a74b30b`, point `continuous-64/service` at it, and patch
the new phase only. The code check value changes, so record the new one. Roll back by
restoring the link and starting the next phase from the old code.
