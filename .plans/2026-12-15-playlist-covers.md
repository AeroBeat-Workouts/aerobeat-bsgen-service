# Restore public playlist covers

In progress · Backend2 · assembly o7xb7 · Maximum safe integer

Derrick requested repair via Coordinator December 15 at 5:03 PM ET. Next: test optional `cover` on all four routes and omission for removed cards. Assembly 467 owns mapping and integrated Library checks under 0ruxr.41.3. No UI change here.

## Diagnosis and scope

Problem: some Library cards are blank instead of showing the opening song's cover. Observed symptom: all 61 records lack art fields. Affected list: every `daily-YYYY-MM-DD` from December 2, 2026 through January 31, 2027 inclusive, with December 4 suffixed `b`, December 27–29 suffixed `-release` and January 9 suffixed `-reaping`. This includes the 14 archive entries through December 15. Missing field: 61. Bad URL: zero. Missing source art: zero.

Root cause: the records and publicPlaylist projection supply no URL. In assembly 6a341cc4, toMenuPlaylist sets cover to null. Open Library with no matching first map in the enriched Home cache and the previous fallback has nothing to display. That fallback works for matching cards, so 61 missing fields does not imply 61 visibly blank cards. Evidence: strong batch read, archive response, all 61 Published BeatSaver openers decoded twice checked against matching bytes and wildcard cross-origin headers. Bad source images and blocked cross-origin reads are not indicated. Unknown: actual rendered count; check integrated Library without depending on Home enrichment.

## Corrective action and verification

1. o7xb7 audit and pre-health complete. Evidence and rollback directory: /tmp/ab-covers.6BYrlPl4.
2. o7xb7 add optional opener URL in src/api/handler.js, document in README and exercise public routes in test/playlist-descriptions.test.js. Preserve removal handling. No generation, player data, chart or schedule changes.
3. o7xb7 keep previous Lambda ZIP and conditional reverse transaction. Install only projection with revision guard. Set missing covers conditional on unchanged identities and songs. Compare full readback and actual public responses. Check health again and obtain fresh independent review. Hand off to 467 and report count.

References: service playlist descriptions plan, assembly verification standard and release process. Session e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb acceptance keys covers-calendar and covers-public (nonvisual API, screenshots N/A). Library evidence belongs to assembly.
