# Correct one playlist song’s display metadata

Backend2 · assembly mw7f / #1720 (supersedes #260) · endpoint installed. December 17 at 12:21 PM ET, Derrick approved one correction via bb75: “That song label is fine, its good enough.” At 12:38 PM ET Backend2 set only the artist on daily-2026-12-23 slot 2 BeatSaver 1744 to Trans-Siberian Orchestra via the installed endpoint after checkpoint 2c6fe23. GET, PATCH and fresh GET all returned 200. The full playlist matched except that artist and one audit entry. Health returned 200/200/200/expected 403/200. Do not repeat.

December 17, 10:59 AM ET: installed API revision a58980da-10e8-4c65-b74f-e59eab58b77a. Rebased only the two approved additions onto 2693df2a. Fresh independent QA confirmed all five archive entries and unchanged admin checks; local proof passed 401/403/400/200/200, actor, persistence and no-op. Installed synthetic unauthenticated PATCH returned 401. No real edit attempted. Health before and after: 200/200/200/403/200, configuration unchanged. Guest readiness still returned true for the exact Spider Dance version. Daily showed December 17, archive December 2–17 only. Integration confirmed the separate role-only account checks, four themes and sign-out.

December 17, 10:12 AM ET: bb75 relayed Derrick’s endpoint approval. Rebase the two additions onto the installed API after the separate nightly email rollout. Recheck health, authorization and preservation of installed features. Do not correct Sarajevo without artist confirmation.

Related account cqku2 / #1828: bb75 confirmed recreation at 10:38 AM ET. Matched one confirmed native identity to both account aliases. Granted only the admin role by conditional update and verified by consistent readback. Tier unchanged by direction. The role enables developer mode, not tier-restricted admin requests. Integration owns theme sign-in checks.

**December 17 release preparation.** Coordinator reports Derrick’s 9:46 AM ET decision: endpoint only. No production song edits. Check health before and after, and compare the deployed revision with the Home baseline before any rollout. Do not deploy main. Preserve the separate production authority boundary. Collect proposed corrections for Derrick. Update the README after rollout.

Backend2 verified two read-only children running and collected both: 0b2feba6-806e-4721-b4d4-c31ff1c8ba54 traced the Home bundle and identified two insertions from db02ab4; 68aee210-0978-40bc-be77-0c2191633675 checked daily visibility for zgv8s. The archive excludes future dates. Daily reads today’s calendar key only, but assumes it points to the correct date. Verify the mapping before chart publication. Release reported the 0.1.2 client pin, not backend compatibility. Keep chart publication separate from the endpoint. For cqku2, change only the admin test account role after authority is confirmed; verify by readback and retain no identifying details.

## Endpoint-only candidate

After checkpoint 61a7236, applied only the two db02ab4 additions to the retained Home ZIP (SHA-256 12152794a812be0836f914b20f1f3e4d00ee66d47bb1bacf4e57870d4f3729d1). Only index.mjs changed among five entries. The resulting entry SHA-256 is 0b5a9bce6a000371d9d0513b15b32a4a81a8f402993fd83b32871f69176285a8. The bundle’s actor variable is by2. Candidate and proof: /tmp/mw7f-release-NftgfKBX. A separate test copy exports the bundled API and initializes the local store. The first harness attempt skipped that initializer and stopped before requests. With the initializer, the real bundled handler returned 401, 403, 400, 200 and 200; actor, persistence and no-op checks passed. Not installed. Verify the current backend separately; the Live assembly tag 78466004 and client pin 37891297 do not identify the deployed Lambda.

The December 15 snapshot had one leading blank credit among 61 playlists: December 23, Ghost of Christmas, BeatSaver 1744. Sent the proposed credit for confirmation. No data edits.

## Scope and results

1. Checkpoint db89cb7 on main at 726f065 before implementation. Reuse playlist title permissions, status rules and audit convention. PATCH /v1/admin/playlists/:id/songs/:provider/:mapId accepts title, artist or both, trimmed 1–200. Require a single matching song. Preserve identity, order, calendar, review and evidence. No write for identical values.
2. Parent implements domain, handler and README. Worker tests the route using existing playlist harness. Verify local built HTTP with synthetic data, including denied and invalid edits, persistence and no-op. Independent review before handoff. Nonvisual acceptance: session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb keys song-edit-preserve and song-edit-reject.
3. Push scoped work, update assembly Bead, report results and stand by. No historical data corrections.

The handler, playlist domain and README now cover this admin edit. Node 22.22.3 passed 39/39 scoped tests in the bundled playlists and playlist-revisions suites (esbuild, test registration mapped to node:test). Build mw7f-26b687e8-6fb4317c: `node --test /tmp/mw7f-J2VaPI8G/*.mjs`, log `/tmp/mw7f-J2VaPI8G/check.log`. Of 25 loopback requests, five exercised the song route. The artist change survived reopening the store without changing the schedule or review evidence. Denied and invalid requests preserved the record. Repeating the edit added no audit entry.

Fresh reviewer 63bbcca8 independently reran 39/39 and checked the HTTP flow, tests, implementation and README. No changes requested. The audit actor remains a caller-supplied label, separate from admin authorization. Synthetic identities and local storage only. No screenshots (API only), counterfactual, full-suite or installed claim.
