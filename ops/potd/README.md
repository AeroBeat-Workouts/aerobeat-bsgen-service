# Playlist of the Day publication check

Do not publish a playlist if any song fails to load or can be skipped. Check all four songs, in order, at all five difficulties in Flow, Boxing and Mixed, with turns off, 90 or 360 and knees both off and on. That is 90 four-song workouts per date (360 song checks).

## Before publication

Use an approved calendar and catalog export, not a live database scan. The export directory contains `calendar.json` (same dated playlist IDs and slot order as `coverage.json`), `byMap.json` (catalog rows by lowercase map ID) and `excluded.json` (`held` and `excluded` ID arrays). Use Node 22, installed service and sibling vendor AWS dependencies, ffmpeg and an identity already authorized for exact exported selected-package reads. No production mutation or conversion is part of this command.

```sh
node --test ops/potd/gate.test.mjs
node ops/potd/check-candidate.mjs "$export_dir" 2026-12-17 2026-12-18 > results.jsonl
```

Omit dates for the whole calendar. For unpublished repairs only, set `POTD_OVERLAY` to a directory containing `<mapId>/out/base.json` plus `<chartKey>.json` and `<chartKey>.gz` pairs. The December candidate uses exported 1.2.5 selectors and local 1.2.6 additions. Local rows must match their pinned base and cannot replace an existing selector. They never trigger storage reads. A changed catalog or version needs a new check.

Use the target game's authoring revision. A producer-only check with a newer validator cannot clear an older consumer. For example, schema 5 knee plans pass paired authoring `23ec274` but are rejected by `54e0e17` and the game script `integration-bATylsIt.js`.

Require exit zero and four passing slot rows per requested date. Keep the input identities with the JSON lines. Hold missing, ambiguous, held, unreadable or invalid slots. A transport failure is not a pass. Report the date, slot, map, settings and reason to the publisher. Do not substitute a base package, skip a song or request a conversion.

The check reads 18 compressed bundles per song, verifies their hashes, five authored packages, mode charts, annotation bindings when applicable and common source identity. Plain Flow and Boxing with turns and knees off have no annotations by design. The BeatSaver archive and audio are hash-checked in memory, and ffmpeg decodes the full track. No audio or cover is stored.

## Athlete verification

On an assigned Spark, use a separate working directory with Node 22, Playwright and Chromium, the project IWER bundle, and the files in this directory. Example for one guest journey on slot zero of four, with a fresh evidence directory and the exact script filename served by Latest:

```sh
AEROBEAT_IWER="$PWD/iwer.min.js" PLAYWRIGHT_BROWSERS_PATH="$PWD/browsers" \
  taskset -c 0-3 nice -n 19 node run-iwer.mjs 2026-12-14 "$script" 0 4 guest-run 1 1280x800
```

Set `POTD_RC` to the assigned published candidate (`0.1.4`, `0.1.5`, `0.1.7`, `0.1.9` or `0.1.10`). Supply the script served by that candidate, for example `integration-dvRaTBLC.js` for 0.1.10. Leave `POTD_RC` unset for Latest. Keep each build’s results separate.

For a Results capture investigation, set `POTD_XR_MEDIA` to the absolute path of the assembly’s `scripts/feature-proof-media.mjs`. The runner saves the latest rendered left-eye still near each page capture and records sample timing or errors in `journey.json`. The samples are not frame-locked and do not prove headset presentation. For IWER playback, a reviewed eye still that clearly shows the correct Results counts alongside complete four-song events even when the page is black. Keep both captures. This does not establish a performance pass.

Inspect `results-entry.png` and `results.png` before importing a completed workout. The second capture follows 12 more game frames and another Results check. A blank frame alone cannot establish whether Results stayed black. If there is no readable completion screen, hold the evidence and investigate rather than replaying automatically.

This uses software rendering and real menu controls with emulated controllers. It is not headset evidence. Guest runs allow GET only. Pro runs also allow hosted sign-in and token exchange during login, and token revocation during sign-out, never conversion requests. Stop on HTTP 429 or 503. Use `POTD_PRO=1` only on Latest in the assigned window. Hold the test login lock until the remote process exits. Pass credentials privately over stdin to the runner environment, not the browser process. Verify hosted logout and a fresh guest state before reporting release. For a single-song trial set `POTD_TRIAL_QUERY` to the artist (lowercase letters and spaces only), `POTD_TRIAL_SLOT` to the song position (1–4), and the journey limit to 1. The scheduled map ID must appear in the live search response. The runner matches one visible BeatSaver tile by song, artist and chart author, then checks the package GET and Preview ID before Play. It never falls back to the first matching title. A trial writes `trial.jsonl`, not daily coverage. Only when both runs are assigned, set `POTD_AFTER_TRIAL_DIR` to a new directory. After the trial passes through Results, the same browser context reloads Latest, rechecks the build and paid session, and attempts the daily workout. The request log stays in the trial directory for both runs. Keep the `ops/potd` directory structure when copying the offline tests: coverage checks resolve evidence from the repository root. Do not bypass a locked workout. Use `1600x900` for the high-contention comparison. Neither size changes the game's timeout. Check the per-journey timeline and request log when startup fails: the final visible phase may not be where the time was spent.

For an assigned Flow trial followed by Boxing and Mixed Easy, use shard `0 30`, limit `1`, `POTD_AFTER_TRIAL_DIR` for Boxing, a separate `POTD_MIXED_DIR`, and `POTD_MIXED_START_BY` as an ISO timestamp with timezone. Leave enough time for the full workout and logout. Both workouts have turns and knees off. Mixed is not checked if its start deadline has passed. Each reload rechecks the build and paid session; no second login is attempted.

The live runner blocks every pick POST without supplying a response. Only one ordinary activity pick at the start of the current song can be nonfatal. All package lookups for that map must already have finished with HTTP 200. The coverage row then includes `note: "activity pick POST blocked"`. Lookahead and selected-variant picks remain fatal. A miss or a skip cannot earn credit.

### Assigned live athlete check

`python3 ops/potd/launch-live.py DATE NEW_OUTPUT [WORKOUTS [DIFFICULTY]]` on Pico runs a comma-separated list of `Flow-off`, `Boxing-off`, `Mixed-off` and `Mixed-90`. The difficulty defaults to `Easy`. It waits until the Latest page has been unchanged for 30 minutes. Set `POTD_MIN_AGE` to a number of seconds to change that; `0` skips the wait. It starts only when Cookie’s load is below 20. If the one-minute load reaches 20 during a run, the current workout ends as failed, no more start, and the account is signed out. By default it runs Boxing Easy off/off, Mixed Easy off/off and Mixed Easy 90 with knees on production Latest, from the staged Cookie kit. Use `login` as the workout list to sign in and out without playing. Use it only when a live login is assigned. Set `POTD_ACCOUNT` to the assigned pool account (1–4, default 1). It never tries another account. Set `POTD_HOST=chip` to run on Chip (default `cookie`) from the kit in `/mnt/dsh-volume/potd-4a82-live`. Chip runs draw with its own graphics chip, hold `/mnt/dsh-volume/aerobeat-chip-browser.lock`, use at most 3 GB, and stop at load 5.6 (70% of 8 threads). `POTD_HOST=spark-b` runs in `/home/derrick/aerobeat-scratch/expert26` with software drawing, at most 8 GB and two hours, and no load limit; use it only while Spark B is assigned. Use `setup` as the workout list for a guest check with no sign-in. To stop a run early, create a file named `STOP` in its output folder: the workout ends as failed and the account is signed out. It holds that account's lock on Pico, queues for Cookie browser slot 2, repeats the guest check on the build being served, then sends the account over SSH stdin.

Unlike `run-iwer.mjs`, this runner lets the test account send `/v1/picks` for the four scheduled songs and `/v1/activity` for that playlist. These create real play history. All other game writes are blocked. A 202 pick (a conversion was queued), a conversion job poll, or HTTP 429 or 503 stops the run. It always attempts sign-out and reports whether that was verified. `live.jsonl` holds the outcomes and write statuses, without account data. This is an emulated headset, not Quest evidence.

### Local advance checks (not publication evidence)

Run `node ops/potd/run-offline.mjs 2026-12-24 integration-DDtoUlSy.js dec24-check` from an isolated kit with Playwright, IWER, the `ops/potd` files, the matching Latest game tree in `game/`, and the scheduled array in `calendar.json`. Use a new output directory. Append `setup` for onboarding only. For rendered Results set `POTD_XR_MEDIA` to the absolute path of the assembly's `feature-proof-media.mjs`.

Stage only approved scheduled maps. Each `inputs/<mapId>/` needs the original `source.zip` plus matching catalog rows (`.json`) and compressed packages (`.gz`) named `flow-off-false`, `boxing-off-false`, `mixed-off-false` and `mixed-90-true`. To run and stage only some workouts, append a list such as `Flow-off` or `Boxing-off,Mixed-90`. A difficulty (default `Easy`) can follow the list. The runner checks the schedule, selected profile and package and archive hashes. Never copy credentials. Remove temporary inputs after the checks.

The browser intercepts requests locally, including picks and activity. There is no login. Home may request an unstaged default package before selection. `offline.jsonl` records those requests separately from the workout, which requires all four selected deliveries and natural completions through Results. Never import offline results into live coverage.

### Timing diagnostics

For a slow import, set `POTD_WORKER_TIMING=1`. In `workers.jsonl`, message zero marks worker creation. Later numbers mark replies delivered to the main thread. Compare the package reply with the first and last content replies. These are delivery times, not worker CPU times. No message payloads are read. Leave timing off for normal runs.

For unexpected pauses, set `POTD_AUDIO_TIMING=1`. `audio.jsonl` records native media event times and the ended and paused flags. Waiting is inferred from seeking or waiting until playing, not a native property. The final journey frame includes the game's pause reason when available. The runner never resumes a paused song.

Copy each completed single-workout directory to the reporting host. Run `node ops/potd/coverage.mjs --import "$copied_dir"` to append its four results with paths pointing to the copied `journey.json`. The command keeps each workout's actual build. It does not change the current build pin. Record an observed failed slot as `complete: false`, `result: "fail"`; do not infer results for unplayed slots. Keep prior rows when updating the build pin.

A candidate pass does not prove publication or playback. Use `node ops/potd/shards.mjs 7` for seven assigned slots, adjusting the count to the actual fleet. Keep each four-song workout intact. Count only completed, evidenced playthroughs on the current build. A visible Home tile, a song start or a successful package check does not count. `node ops/potd/coverage.mjs` reports the current denominator and green percentage separately from the prepublication check.
