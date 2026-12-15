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

A candidate pass does not prove publication or playback. Use `node ops/potd/shards.mjs 7` for seven assigned slots, adjusting the count to the actual fleet. Keep each four-song workout intact. Count only completed, evidenced playthroughs on the current build. A visible Home tile, a song start or a successful package check does not count. `node ops/potd/coverage.mjs` reports the current denominator and green percentage separately from the prepublication check.
