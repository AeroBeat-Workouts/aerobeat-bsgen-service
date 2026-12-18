# Home lifetime workout totals · fg2h #277 / 04rom

Backend2, approved by bb75 at 10:44 AM ET. Session session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb, tracker home-lifetime-api.

1. Verify the activity producer and Home contract. Integration-BgUMmZ_L.js sends durationSec for song plays; the fallback api-content-CoaytvMz.js also sends seconds. The inspected client keeps estimated calories locally. Do not infer calories from time or migrate local values.
2. Sum the signed athlete’s available song activity only. Do not add playlist summaries, captures or explicit non-workout contexts. Return nullable minutes and estimated calories independently on zoned Home progress. Document units, preserve measured zero and keep identity available if history fails. Test through local HTTP.
3. Prepare only this handler change against installed 92d3150b. Review the candidate, then install with revision guard, pre/post checks and exact prior ZIP rollback. Report field names and units to 1916 and revision to bb75. No client changes here.
