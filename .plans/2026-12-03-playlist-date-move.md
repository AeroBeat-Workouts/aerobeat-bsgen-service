# Scheduled playlist date move

Status: isolated source implementation, full checks and review-branch push complete. Parent HTTP and installed proof pending. Coordinator approval: 2026-12-03 08:23 ET.
Owner: isolated coder; parent API Lead owns real HTTP proof and integration.
Bead: aerobeat-web-assembly-3ud2 (parent claimed; leave open for installed proof).
Base: 0c9ad01. Main, deployment, production records and web are frozen.

## Current decision and next check

Implement the smallest exact admin POST /v1/admin/playlists/:id/move with {date, reason}. Next check: actual handler/domain regressions plus npm run check. Parent performs real local HTTP and later authorized installed checks. No screenshots apply to this nonvisual API slice.

## Contract

Only a future scheduled playlist may move. Destination is a real Gregorian YYYY-MM-DD date, not before the service's current release day. Require a nonblank string reason and no extra fields. Destination must be empty or owned by this playlist. Source mapping must match the playlist id. Check every other scheduled playlist for matching provider/mapId within an absolute distance of less than 84 days from the destination; BeatSaver ids are lowercase. Reuse the existing mechanical-check policy. Exactly 84 days is allowed. Same valid date returns the full playlist without writes or audit.

Preserve id, title, songs/order, themes, approvals, checks, evidence and scheduled status. Change date, move calendar mapping, append the existing log shape with oldDate/newDate/by/at/reason and scheduled → scheduled. All invalid/status/occupied/spacing rejections occur before writes. Use existing store primitives only; no replacement playlist, review reset, new database or transaction framework. Document non-atomic multi-write and concurrent-writer limitations honestly. Store failures must surface, never return false success.

## Tasks

1. Complete: read README, title metadata plan, verification/release rules, clean detached base and parent-claimed Bead.
2. Complete: domain moveDate, exact handler route, shared scheduledSongsNear/reuseSongKey policy with existing mechanical-check behavior unchanged.
3. Complete: eight handler/domain regressions for authorization, preservation/calendar/audit, forward/backward 83/84-day boundaries, self/non-scheduled/provider exclusion, occupied destination, source mismatch/missing mapping, invalid bodies/Gregorian dates/reasons/status, released dates, no-op and injected write failures. npm ci --ignore-scripts passed (zero vulnerabilities). Full npm run check passed seams/taxonomy and 250/250 cases on 2026-12-03 08:30 ET. Output: /tmp/api-013-date-move-check.log.
4. Complete: README and result updated. Implementation commit 9060280493cf3b115e5e78fbaefd630d2a09affb pushed only to refs/heads/review/api-013-date-move; remote hash matched and worktree was clean. This final plan checkpoint is a documentation-only follow-up on the same review branch. Parent may cherry-pick the implementation commit alone for code and all test/docs changes, or both commits for the completed checkpoint.

## Results and limitations

The supported route preserves the original reviewed playlist, changes date/calendar and appends one scheduled → scheduled audit entry. Invalid requests perform zero writes. Successful same-date requests perform zero writes and append no audit, even with a preexisting spacing conflict. The moving playlist is excluded from spacing checks. Backend screenshots and visual fidelity are not applicable; these are actual handler/domain/local-file-store checks, not installed proof. No counterfactual run was needed.

The existing store seam has no transactions or compare-and-set. Three sequential writes set destination, persist playlist/date/audit, then clear source. An injected failure at each stage returns 500, stops further writes and does not clear the source; later-stage failures can leave duplicate mappings or a partially updated playlist. No blind rollback overwrites potential peer work. Concurrent writes can race preflight; serialize curator edits and inspect state after failures. Parent owns the next genuine HTTP check; installed proof requires later release clearance. This is the approved narrow seam limitation, not a new transaction framework.

Changed files: README.md, this plan, src/domain/playlists.js, src/api/handler.js, test/playlists.test.js. Bead remains open for installed proof. No production move has been performed.

## Scope and gates

Existing admin authentication, actor convention and review controls remain. No visual changes, new gates or frameworks. No AWS, deployment, main changes or production writes. Actual Jan 28 Move Mix → Feb 1 remains held until supported route deployment and reviewed spacing. Bead stays open for installed acceptance. References: existing title-only metadata plan and assembly verification/release process plans.
