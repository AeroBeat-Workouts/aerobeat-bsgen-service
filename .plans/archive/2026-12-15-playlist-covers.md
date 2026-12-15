# Restore public playlist covers

Backend complete · Backend2 · assembly o7xb7 · Maximum safe integer

All 61 playlists now have verified opener art. Derrick requested repair via Coordinator December 15 at 5:03 PM ET. Coordinator confirmed the shared API and cover-only update. Assembly 467 received the optional `playlist.cover` contract and owns the remaining Library mapping and rendered check without a Home cache match under 0ruxr.41.3.

## Diagnosis and scope

Problem: some Library cards are blank instead of showing the opening song's cover. Observed symptom: all 61 records lack art fields. Affected list: every `daily-YYYY-MM-DD` from December 2, 2026 through January 31, 2027 inclusive, with December 4 suffixed `b`, December 27–29 suffixed `-release` and January 9 suffixed `-reaping`. This includes the 14 archive entries through December 15. Missing field: 61. Bad URL: zero. Missing source art: zero.

Root cause: the records and publicPlaylist projection supply no URL. In assembly 6a341cc4, toMenuPlaylist sets cover to null. Open Library with no matching first map in the enriched Home cache and the previous fallback has nothing to display. That fallback works for matching cards, so 61 missing fields does not imply 61 visibly blank cards. Evidence: strong batch read, archive response, all 61 Published BeatSaver openers decoded twice checked against matching bytes and wildcard cross-origin headers. Bad source images and blocked cross-origin reads are not indicated. Unknown: actual rendered count; check integrated Library without depending on Home enrichment.

## Corrective action and verification

1. o7xb7 audit and pre-health complete. Evidence and rollback directory: /tmp/ab-covers.6BYrlPl4.
2. Checkpoint dfcd767, implementation b8209e2. Updated src/api/handler.js, src/domain/playlists.js and README. The route regression in test/playlist-descriptions.test.js failed before the change. Both focused suites including discovery-popular then passed 6/6. Removed cards still omit art.
3. Installed only the projection at 5:21 PM ET (aerobeat-api revision a3bc3a90-da47-4baf-9fd7-3cc1f2928d10). Applied one conditional transaction. Strong reads matched all 61 originals plus cover only. No generation, schedule, chart or player changes. Daily, archive (14), Popular (14) and all 14 public details matched prior ordered responses except cover. Before, after code and after data: public routes and guest For You 200, restricted stats 403 as expected. Lambda Active/Successful with unchanged configuration.
4. Retained rollback.zip (previous revision 64b8bba8-524c-42dd-94ba-ea832f3bdace) and restore.json in the evidence directory. The reverse transaction requires exact added URLs and unchanged identity, song and status fields. Neither rollback ran. Do not overwrite a later deployment or repeat the write.
5. Source trace f607bddf-b905-48f2-aae4-20872df9fc1c identified the client cache dependency. Fresh independent review 59ddce06-eb21-4006-afff-757840df9e88 checked saved pre/post responses, images, cross-origin headers, ZIPs and transaction guards. Both backend checks passed with no actionable findings. No rendered UI claim.

References: service playlist descriptions plan, assembly verification standard and release process. Session e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb acceptance keys covers-calendar and covers-public (nonvisual API, screenshots N/A). Library evidence belongs to assembly.
