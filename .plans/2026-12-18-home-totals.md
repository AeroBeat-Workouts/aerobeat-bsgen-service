# Home lifetime workout totals · fg2h #277 / 04rom

Backend2, approved by bb75 at 10:44 AM ET. Session session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb, tracker home-lifetime-api.

1. Verify the activity producer and Home contract. Integration-BgUMmZ_L.js sends durationSec for song plays; the fallback api-content-CoaytvMz.js also sends seconds. The inspected client keeps estimated calories locally. Do not infer calories from time or migrate local values.
2. Sum the signed athlete’s available song activity only. Do not add playlist summaries, captures or explicit non-workout contexts. Return nullable minutes and estimated calories independently on zoned Home progress. Document units, preserve measured zero and keep identity available if history fails. Test through local HTTP.
3. Prepare only this handler change against installed 92d3150b. Review the candidate, then install with revision guard, pre/post checks and exact prior ZIP rollback. Report field names and units to 1916 and revision to bb75. No client changes here.

Installed December 18 at 10:51 AM ET: source e7bd895, revision dbd249ca-5f34-4e0a-8d78-81c2b16aa17e, ZIP 2533f22d9e96e1568b33b8fea9b688f1d3e4894698bfdf595606cf7340fbafa2. Only index.mjs changed. Source and bundled handler passed 8/8 local HTTP tests with the December 17 clock (2in6q). Fresh foreground QA compared ZIPs, confirmed pagination and reran all eight. A 2020 event counted, missing estimates stayed null, measured zero survived, and another account stayed empty. Configuration unchanged. Four public 200, protected stats 403, guest me 401 before and twice after. Evidence in `/tmp/home-totals-e5-QYGu2jHx`. For rollback verify this exact served revision and hash, then restore `/tmp/home-goal-e5-muWCUbt3/candidate.zip` (271bf0ab) using that revision guard and repeat health. Never rerun install scripts.

1916 confirmed the two progress fields in README and owns adding kcal to existing song posts and verifying signed Latest. Reported to bb75. No signed installed claim.
