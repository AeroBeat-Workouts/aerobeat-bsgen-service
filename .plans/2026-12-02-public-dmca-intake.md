# Receive public copyright notices for operator review

Owner: DMCA Task Lead session-8f8f563e-547b-49b1-ab48-49ff357f5109; Bead aerobeat-web-assembly-mocm in game repo. Approved Coordinator native goal at22:02 December2, refined22:05. Parent plan: website .plans/2026-12-02-public-dmca-submission.md. Branch dmca-notice-id retains completed d35e2a5 notice-ID content and merges current main53880f6 (plan-only atop installed3af17e0). No publisher-owned files/worktrees are modified.

## Next executable check

Source is implemented and the final existing suite passes234/234; syntax/diff checks pass. Next, hand the scoped source commit to the publisher for Coordinator/Release-cleared integration/deployment. Then perform an unmocked synthetic public form submission, authenticated operator read and closure with retained audit. No public/installed acceptance is claimed yet. The public browser never receives admin credentials; existing ordinary reports remain separate.

## Minimal change

Required bounded fields: claimant.name200, email320, address2000, phone80; work8000, locations12000, signature200; exact boolean goodFaith and accuracyAuthority attestations. Total serialized JSON64KiB. Optional context playlistId256, playlistSource=aerobeat|beatsaver and up to100 songKeys256 each; hints are not removal authority. Preserve the form's exact statement text and contact data in the admin-only notice. Ignore client IDs/status/actions; server assigns received status and receipt ID.

Coordinator22:17 approved anonymous GET /v1/dmca/playlists/:id for already-released metadata only. Project ID/title plus songs' title/artist/provider/ID; no playback, operator, private or unreleased fields. Reuse playlists.archive() release filtering and shared social.bump() counter, global60/minute with120-second expiry; no new table, IP collection or authentication flow. Existing archive authorization remains unchanged. Website uses this locator with manual-location fallback and a separate existing BeatSaver resolver. New canonical URL keys playlistId and repeated songKey map to the one songKeys JSON list; no unshipped singular-JSON compatibility branch is kept.

Keep admin intake unchanged. Public claimants may identify material by human-readable location without knowing hashes, so empty unresolved items are allowed only through validated public intake. Admin-only PATCH /v1/admin/dmca/notices/:id resolves validated items while status is received. Existing plan/action must reject unresolved notices, and only the separate protected action call may remove anything. Reuse storage, statuses and operator GET/reject/action; no new queue/dashboard/CAPTCHA or public rehearsal flags.

## Validation and delivery

Added six cases to existing test/dmca.test.js using the actual handler/domain/local store. Final complete npm test result:234passing,0failing; node syntax and git diff checks pass. Durable output: evidence/public-dmca/api-tests.txt. Public intake adds no store/dashboard/authentication abstraction; locator reuses existing release filtering and rate counter. Parent combines this with actual browser form checks; installed acceptance requires publisher integration/deploy followed by a synthetic public form submission and authenticated operator read. Publish only through bsgen after Coordinator/Release clearance, preserving current release source and sender changes.

Coordinator22:10 approved cleanup by rejecting/closing the clearly synthetic public notice with its audit retained. Do not physically delete it or introduce a purge exception. No takedown is performed in this synthetic submission/review check. Update README with route, legal fields, pending-state meaning and operator resolution; commit/push explicit owned files. Backend source checks are not installed acceptance.
