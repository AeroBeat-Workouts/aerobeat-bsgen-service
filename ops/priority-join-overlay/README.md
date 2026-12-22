# Priority join overlay (xyquq.5)

Patches an installed API bundle so a player's join raises the priority of queued or leased background work. It changes only `joinLive` and `enqueueFor`.

Run: `overlay.py <in index.mjs> <out index.mjs>`

| | sha256 |
|---|---|
| Input and rollback | 8e325cd55171c61fa61f189a28f4b9f8b61402fa880bd511254c6c43ba5adda2 (ZIP 69d5a19d...) |
| Output | 7e93438ee281f5c8404fe38160d05c44173fc9c575249f5510a354862c0916c2 |

`bundle-join.test.mjs` is the record of the check that was run. It is service e88e8af's `test/selected-api-cache.test.mjs` pointed at the bundle, with a fake DynamoDB table. It expects the bundle as `out-qa.mjs`, with extra exports, two folders above the test, so it does not run from here as is.

Do not rebuild from service source for this fix: source has selected-variant preset 1.2.4 and the live bundle has 1.2.3, which changes chart keys.
