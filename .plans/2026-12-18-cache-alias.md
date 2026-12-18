# BeatSaver catalog alias backfill — t6ntf

December 18, 2026 · Backend2 · approved scope complete

The one eligible historical chart now uses the lowercase catalog index. Its original map ID, chart key and package are unchanged. This finishes the metadata step of the December 10 source audio contract. No generation, deployment, asset replacement or deletion.

1. Compare the catalog export with current reads for both spellings. Reject collisions, tombstones and unexpected identities. Coordinator bb75 authorized only A7. Leave the 11 held 32B4B rows alone. The historical 5E entry already shares the canonical index with 19 others.
2. Record the rollback below before the conditional update. Verify every other field is unchanged and check both spellings on the index. Run health checks before and after.
3. Independent review, record the installed result, then close the Bead.

At 9:51 AM ET the update returned the full original row with only `mapRef` changed. A consistent read matched that result. Uppercase/lowercase index counts moved from 1/0 to 0/1. Daily, archive, Popular and For You each returned JSON and HTTP 200 before and after. Guest stats returned the expected 403 both times. Independent reviewer 8d900dcd repeated the health and index checks, including unchanged 32B4B and 5E counts.

## Exact rollback list (one row)

In `aerobeat-catalog` (us-east-1), conditionally set `mapRef` from `beatsaver#a7` back to `beatsaver#A7` only for chart key `93e99165179cf9c1e61eda0ec2b70453ca9ff418cbd0e9ccf4f756738ab6f539`. Require the current lowercase reference, provider `beatsaver`, original `mapId` `A7`, no baseChartKey and input digest `240d3a11387607b9b147fe5c65ea61b895e253c98114151afdf4d3f101d44310`. Stop on drift. Repeat health and index checks. No deletes.

## Separate readiness finding

Reviewer found the versioned readiness check compares stored IDs literally. Confirmed in installed API artifact 0826a013. A7 has no source version hash, so it cannot qualify for versioned readiness with either spelling. Do not infer a version. Assembly xlx7z tracks this comparison for otherwise eligible rows. This is not evidence that A7 is playable or has covers.
