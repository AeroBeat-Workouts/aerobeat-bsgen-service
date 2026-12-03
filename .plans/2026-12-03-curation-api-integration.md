# Curation API integration — second 0.1.3 server batch

Status: reviewed source and local HTTP complete, 2026-12-03 09:17 ET. NOT deployed. No new deployment before Pico's planned 09:30 DSH restart; checkpoint by 09:25.

## Current release boundary

Production remains service39d501b/vendor86c2080 (runtime734a6bc), with birthday, Fixed activity, title metadata and public DMCA. Copyright website0aec7ab is live. All20 approved playlists are scheduled, including six supported title renames. Installed birthday/Fixed proof73 assertions/37 HTTP passed with disposable genuine Cognito/server-tier accounts, all cleaned. This batch does not include later report/moderation or shared-song audio work.

## Completed integration

- Celebration e28f5a4 integrated as e0703a3: admin-controlled flag with approval reason; only repeated artist and minimum minutes are waived. Other checks and review status remain.
- Scheduled move9060280 and checkpointcd9e487 integrated as b933081/22b2bb0: future scheduled only, valid empty target, source ownership and absolute84-day provider/map reuse checks. Content and review evidence stay intact. Existing three-write operation is non-atomic; serialize operators and inspect on500, do not blindly retry/rollback.
- NPS9dcbe54 integrated as6a28027: exact canonical README rule4, Expert/Hard fallback, first lowest or second-lowest, upstep<=1.6 NPS absolute, each song<=6.0 NPS, hardest not last. Existing song count and other checks remain. Vendor metadata companionbc1f5c8 is still isolated and must be included in the eventual deployment; it is not yet in canonical vendor main.
- Parent resolved only overlapping route/type/README insertions; preserved all independent changes. Combined npm run check266/266 plus seams/taxonomy passed. Expanded actual local Node HTTP57/57 passed, including date movement/preservation/refusals and celebration/NPS behavior. Seeded identity, file-store and metadata fixtures only. Missing chart fixtures deliberately remain failed, so this is NOT generated-chart or installed acceptance.

Evidence: evidence/api-013/curation-combined-check.txt and curation-local-http.txt. Runner: scripts/e2e-api-013-local.mjs. Existing native acceptance in session6364dc40 tracks the first installed batch; next installed feature rows will be recorded against the actual next deployment, not substituted with local fixtures.

## Next after restart

1. Integrate vendorbc1f5c8 into an isolated matching vendor tree and verify the actual Lambda build with this service tree.
2. Review the separate reports/moderation5a584986 and default-OFF shared-audio de19728/clientdada4ba0/vendor7c84025 handoffs. Keep audio ingestion/delivery OFF until Derrick's legal clearance. Do not silently include unreviewed code in a deployment.
3. Publish only a fully reviewed/tested, explicitly coordinated server batch. Run actual admin celebration/check/date-move checks on owned fixtures, then hand the supported contract to the Curator. Jan28 Move Mix remains scheduled; Alien Signal remains separate and needs the normal reviewer/Derrick workflow. Do not create a calendar hole prematurely.
4. Three Alien Signal source maps4b4/80b/2eece are generated and authenticated package delivery was verified. SparkB native claim153a7787740a4928af1adf25a1667d16 released09:13, no worker/timeout remains. No restart/refill is authorized.

Beads: e1jg celebration,3ud2 move,0nli NPS. Keep open until the corresponding installed proof. The original mw7f song-title/artist follow-up is distinct from the completed playlist-title route and remains unimplemented.
