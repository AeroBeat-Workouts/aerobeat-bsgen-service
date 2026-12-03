# Controlled celebration playlist exceptions

Status: isolated source implementation and full checks complete; parent HTTP/installed proof pending. Coordinator approval: Dec 3, 2026 08:23 ET, supplied in assignment.
Owner: isolated celebration coder; parent API Lead integrates and runs real local HTTP proof.
Bead: aerobeat-web-assembly-e1jg (parent claimed; keep open for installed proof). The worktree-local Beads database does not contain this assembly Bead; parent retains ledger ownership.
Base: 0c9ad01. Main and deployment are frozen.

## Goal and current decision

Add only an existing-admin-path operation, PUT /v1/admin/playlists/:id/celebration with exactly {enabled: boolean, reason: string}. A trimmed nonempty reason (maximum 2000 code units) records operator approval in the existing playlist log, along with actor, time, unchanged status and old/new flag. Actual Derrick approval stays an operator workflow; no invented token or approval service.

Allow only known active curation statuses: draft, changes_requested, submitted, approved, derrick_pending and scheduled. Preserve checks, evidence, calendar and status. An unchanged flag is a no-op. Draft create/replacement rejects any supplied celebration field and preserves the stored controlled boolean; new drafts default false. No public or me route sets it.

A stored celebration === true relaxes only minimum duration and the existing repeated-artist/composer check. Keep the length row's maximum limit and label both rows with an approved celebration exception. False retains normal rubric. Do not change BPM/NPS, other checks, review transitions, or automatically rerun review.

## Tasks and next acceptance check

1. Complete: README, status, current title metadata plan, handler and domain inspected; clean detached base confirmed.
2. Complete: small domain method, exact handler route, draft protection and two-rule exception.
3. Complete: seven actual handler/domain regression cases added for authorization, body/status validation, audit/preservation, payload rejection, regular failures, exception-only passes and unchanged other gates. Final full npm run check passed 249/249, seams and published taxonomy included. npm ci --ignore-scripts succeeded, zero vulnerabilities.
4. Complete: README updated and scoped diff reviewed. Explicit owned files committed for push only to HEAD:refs/heads/review/api-013-celebration.

## Result and handoff — 2026-12-03

Final log: /tmp/api-013-celebration-check-final.log. Actual handler regression performs a failing normal check, approved synthetic enable, passing exception-labelled check, disable and normal failure again. Saved historical reports stay readable and review status never changes. Domain cases preserve every other report row and retain max length, min/max count, chart ready/difficulty, sanity, audio, explicit content, reuse and all BPM failures. Existing theme, copyright and review suites also passed unchanged. No installed or real HTTP acceptance is claimed and no counterfactual was run.

Touched files: this plan, README.md, src/api/handler.js, src/domain/playlists.js, src/domain/playlist-check.js, test/playlists.test.js and test/playlist-check.test.js. No unrelated changes or remaining known source blockers. Next: parent reviews/cherry-picks the review branch and exercises its existing real HTTP runner with synthetic playlists; installed Bead stays open.

## Boundaries and evidence

No AWS, production data, deployed flags, source peers, frontend, release or main edits. Backend screenshots are not applicable. This coder supplies handler/domain/file-store source proof; parent owns actual local HTTP proof and later authorized installed verification. Keep installed Bead open. Reuse existing checks/log/store, no new framework. Documentation is part of task 4. No counterfactual required.
