# Playlist title-only metadata rename

Status: isolated source and parent local HTTP proof complete, 2026-12-03 08:19 ET. No main, deployment or production-data changes.

Parent reviewed sourcec24c61b, cherry-picked as204d430 beside birthday/fixed slices, and reran full check242/242 plus real NodeHTTP39/39. The existing local HTTP runner now tests admin/anonymous/nonadmin PATCH, all three reviewed statuses, preservation of every non-title field/prior log/calendar, normalized no-op, extra-field rejection and missing404. Synthetic identity and actual handler/domain/file stores only; no deployed proof claimed. Evidence: evidence/api-013/metadata-combined-check.txt and metadata-local-http.txt. Native row playlist-title-only-admin-local-api in publisher session6364dc40 records required local-built proof; installed remains held.

All fourteen unrenamed approvals scheduled independently with fresh checks and exact reason `Derrick approved 2026-12-03 08:09 ET with renames`; guard244/244. Six remain untouched until this supported route is deployed after explicit release clearance: Jan16 Groove Mosaic, Jan20 Color Burst, Jan21 Electric Reunion, Jan23 Variety Mix, Jan25 Open Horizons, Jan31 Radiant Signals. Then apply exact title-only PATCH, verify preserved evidence/content, freshcheck and schedule. No raw-store workaround.
Owner: isolated metadata coder; parent bsgen/API Lead owns integration and real HTTP proof.
Bead: aerobeat-web-assembly-mw7f (parent claimed; keep open for installed proof).
Base: a997b81, combined birthday/fixed-difficulty work.

## Goal and contract

Add `PATCH /v1/admin/playlists/:id` with exactly `{title: string}` using existing admin authorization and `x-aerobeat-actor` audit convention. No PATCH conflict exists in the framework-free handler. Accept only approved, derrick_pending and scheduled playlists. Trim titles; require 1–200 JavaScript string code units. Reject arrays, missing/nonstring titles and all extra fields. Return the full admin playlist with status 200, or existing 400/401/403/404 taxonomy. Identical normalized title returns the unchanged playlist without writing or logging.

Change only title and append one existing playlist log entry containing oldTitle/newTitle, actor, timestamp and unchanged from/to status. Preserve all other fields and prior log entries, including songs/maps/order, date/calendar, checks, review evidence and theme data. Do not replace drafts, reset statuses, add stores, edit song titles/artists, or modify six held production renames.

## Tasks

1. Complete: inspect README, clean detached checkout, approved combined plan/status and parent-claimed Bead.
2. Complete: implemented domain `renameTitle` and exact PATCH handler route. Five new actual handler/domain tests cover admin-only writes, approved/pending/scheduled preservation, title/body validation, missing ID, no-op and draft rejection.
3. Complete: `npm ci --ignore-scripts` succeeded (zero vulnerabilities); `npm run check` passed seams, published taxonomy and all 242 tests. README updated and explicit-file diff checked. Push target is only `HEAD:refs/heads/review/api-013-metadata`.

## Local result — 2026-12-03 08:15 ET

All 242 cases passed, including five added metadata regressions. Output: `/tmp/api-013-metadata-check.log`. An initial run failed because the new test used the wrong error-response shape; corrected to existing flat `body.code` and reran the full check successfully. Only README, this plan, domain, handler and playlist tests changed. No installed or real HTTP metadata proof claimed; parent owns the next real HTTP integration check and later authorized deployed proof. Keep Bead open and keep all six production renames held. No counterfactual test was run.

## Evidence and handoff

Backend screenshots: not applicable (nonvisual API). Existing handler/domain and file-store tests are this coder's boundary; parent will expand the combined real local HTTP test. Installed acceptance remains pending until release clearance after 0.1.2. No AWS, fixtures, private credentials, deploy, web or frontend edits. Relevant gates retained: admin authentication, existing review/status controls and full suite. No new gate or framework.

References: `.plans/2026-12-02-birthday-fixed-difficulty.md`; Coordinator's Dec 3 08:10 approval recorded in Bead notes and direct assignment.
