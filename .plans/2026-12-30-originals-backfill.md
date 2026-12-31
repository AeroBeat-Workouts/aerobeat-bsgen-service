# Make every mapper's BeatSaver chart playable (originals backfill)

December 30, 2026. **Agreed by f979 and Backend3; waiting for bb75. The backfill has not started.** The two reported songs, af9 and aa3, were published separately at 9:24 PM ET.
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
3. **New songs.** Build the original during normal conversion, while the ZIP is already there. This is a code change: it needs a test, a fresh reviewer, bb75's GO, and a switch at a phase end. A failed original must never fail the AeroBeat song.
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
- Not between 1:30 AM ET and the end of the Daily.

## Effect on the Feb 24-26 finish

- Steps 1 and 2: none expected. They use spare CPU, and publishing originals uses its own storage area and index. On Dec 29 it ran beside normal uploads without slowing them.
- Step 3: about 2 seconds on top of about 70 per song, so up to 3%. If it runs in line, that is up to 2 days later. Running it beside the next song should avoid most of that. To be measured before the switch.

## Safety

- Write only if absent. Back up the index and swap it only if nobody else changed it. Read every chart back.
- One writer. Stop at the first failure or any refusal (429, 503, access denied); no retries.
- AeroBeat charts are never touched. Rollback: restore the saved index.
- First batch is 20 songs, played once on a real build before the rest.

## Decisions for bb75

1. GO for step 1, with the 90 GiB limit on A?
2. May songs with timing or tempo holds be published if a fresh screening with the corrected converter passes them? On Dec 29, 2,046 of 5,796 screened songs (35%) ended with nothing publishable. Keeping every hold means we cannot reach 100%.
3. OK to download the missing ZIPs from BeatSaver (210 known, up to 47 more after a lookup)?
4. GO to write and review step 3?
5. Songs with no Standard chart (80 so far) have nothing the game can show as an original today. Accept them as exceptions, or make supporting them separate work?
