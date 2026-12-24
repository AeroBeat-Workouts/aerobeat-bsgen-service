# Hold songs whose notes run past the audio (no note cutting)

**Status:** sent to fcb for review Dec 24. Nothing live has changed.

## Problem

The converter cut notes that ended 0.25 to 5 seconds past the audio. It did this after the
package was validated and hashed, so the later hash check failed (`flow_content_hash_mismatch`
or `prototype_content_hash_mismatch`). It also broke Derrick's rule that notes are never cut.
Backend3 diagnosed this and reproduced it with a synthetic song.

## Change

- `trimPastAudio` is deleted. New generation and reconversion both use the read-only `chartSanity`.
- The check runs before annotation and before the converted package is stored.
- Any note ending after the audio holds the song. One microsecond is allowed for rounding (agreed by fcb).
- Validation is not relaxed and nothing is rehashed.
- Messages show three decimals, because an overrun can now be a few milliseconds.

## Versions

- Git: `aerobeat-bsgen-service`, branch `fix/hold-past-audio`, based on `a74b30b`.
- The deployed `service-a74b30b` folder is not identical to Git `a74b30b` (it lacks the Flow chain
  filter, among others). `ops/spark-prebake/hold-past-audio.patch` is therefore made against the
  deployed folder (tree `b8b0c8a5…`) and gives tree
  `296a0d1aedf3266a1e6bf03c7bc6bd64fa915e4aee9381875e01d84732d46e43`.
- `chart-sanity.js`: `20140d6d3f770cb3790286a9228ae252e069899af4a1d2197509913e7bfe796d`
- `generate.js` (deployed): `e13b248bff697682efc86ff9eee0c8a56c91f03626009e6beafde8b11e378443`

## Test results (offline, Spark C)

- Deployed folder with the fix: 16 of 16. Git version with the fix: 16 of 16.
- Phase code (`hold-continue.offline.mjs`, `gpu-split.offline.mjs`) with the fixed service: 6 of 6.
- Negative control: both end-to-end hold tests fail on the deployed folder without the fix.
- `pipeline.test.js`: 9 tests fail with "Lane rulebook cannot fit…". The same 9 fail on unmodified `a74b30b`.
- Not tested: a real late song on the GPU.

## Effect on existing songs (Backend3 counts)

33 of 4,160 checked songs on A and D end 2.54 to 239.82 ms past the audio. They were accepted with
every note intact, and new songs like them would now be held. No trimmed song was found in storage.
Spark C's GPU songs are not counted yet.

## Rollout, after fcb approves

1. Spark C at its next phase end: new service folder with the tree above, same phase code (pin `8003871c…`).
2. Spark A only after C holds a real late song and stages the next one.
3. Rollback: point `service` back at the previous folder and start a new phase.
