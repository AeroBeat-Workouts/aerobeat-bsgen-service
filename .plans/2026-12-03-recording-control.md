# Private recording control slice

Status: approved bounded execution, Bead aerobeat-web-assembly-ejzjm (leave open for parent verification).
Owner: delegated coder in isolated .backend2-recordings, base 5b25bae. Parent Backend Lead2 owns integration; no deployment authorized.

## Current action

Ready for parent source integration: bounded control/local media slice passes actual Node HTTP and normal repository gates. No installed/product completion claim. Next executable step: parent implements transactional production store and revocable private media composition, wires existing account removal and cleanup jobs, then tests the deployed API/client before pose-worker acceptance. Screenshots N/A for nonvisual service work.

Approved design: ../.form-recording-host/.plans/2026-12-03-form-recording-design.md (read in full). Existing queue plan: .plans/2026-12-03-backend-queue.md. Frozen DTOs and explicit gaps: docs/workout-recordings.md.

## Milestones

1. Complete: read contract, claim Bead, freeze current client-compatible DTOs except required deviceId on start/end. Parent received this integration change before QA.
2. Complete: domain, optional authenticated handler dependency, local atomic store and private media adapter. Reuses existing BlobStore. Keeps old slot until actual silent ordered video is inspected and stored. No fabricated feedback.
3. Complete: actual loopback tests, normal npm test/check, focused product QA. Final npm run check366/366 pass, including eight actual HTTP recording tests, seven media tests and seven store tests. Dependencies reused via temporary node_modules symlink; no shared source changed.
4. Complete source/docs handoff: README and frozen DTO/limit documentation included with explicit owned commit for review/backend2-recordings. Parent retains Bead closure and all deployment authority; production adapters/worker are the next slice.

## Delegation

- Coder19c4b11a-07f7-40b9-9471-757b5d04d6b5 verified running in list_agents; owned atomic local store + seven filesystem tests. Delivered; resumed to own actual HTTP tests only.
- Coder58197bd5-e374-45b2-a37f-a559c9775686 verified running; owned local media adapter + seven real ffmpeg/ffprobe/revocation tests. Delivered; focused QA/diagnosis pass complete. No active child jobs or product edits remain.
- Parent owns domain, handler, docs and integration. Children never commit/push or close Bead.

## Validation record

Initial npm check: seams/taxonomy pass;21 existing cases failed because the isolated checkout omitted ignored synthetic test/fixtures/bsgen-two-diff.zip. Exact observed chain: api.test.js compute.run -> unchanged writeFakePackage/copyFile -> ENOENT -> generation_failed500; subsequent cached GET404. Base5b25bae has the same helper and ignored fixture requirement. This was not recording-route execution. Restored the existing synthetic fixture by copying from aerobeat-bsgen-service; no unrelated code or fixture committed. Initial absent fflate resolved by reusing existing installed dependencies. No speculative product fix was attempted.

After restoring fixture: normal npm run check passed363/363 (five actual HTTP recording cases, seven media cases, seven store cases plus existing suites). A test-authoring failure expected nested rather than existing flat error.code; corrected only the assertion. Focused QA found a real missing-side completion deadlock; implemented configurable ten-minute finalization grace. Final normal npm run check passed365/365,0 failures, including both actual HTTP regressions: disappearance after configurable grace and immediate explicit failed-side removal. Test log: /tmp/aerobeat-recordings-grace-check.log. Syntax and git diff --check pass. Seven media cases include revoked pending PUT and failed physical deletion. Final frozen eight-case HTTP suite adds actual createFriends/local athlete-store under13 correction through PUT /v1/me/age: two saved workouts plus one pending upload are removed, playback/PUT capabilities revoked, blobs physically removed and tombstones scrubbed. Full normal check366/366 pass, log /tmp/aerobeat-recordings-account-check.log. Complete production account-removal composition remains an explicit adapter/integration gap.

Parent independently reran npm test on the runtime source:365 passing,0 failing (365cases), log /tmp/backend2-recordings-final-test.log. Account cleanup regression arrived before source commit d569fa84c87f9b8753a9cfaed862d74ee66e502b; parent then reran npm run check on that exact committed snapshot:366 passing,0 failing (366cases), log /tmp/backend2-recordings-committed-check.log. This last check includes the normal npm test runner plus seams/taxonomy and all eight HTTP cases. The temporary dependency symlink is removed before handoff; the existing ignored synthetic ZIP fixture is retained for reruns. No package/lock/dependency source changed.

Native acceptance scope is bounded control/local runtime, row keys control, retention, media; screenshots N/A. This excludes production adapters/pose/installed acceptance rather than falsely counting them as delivered.

## Approved pause follow-up,18:10 ET

Parent confirmed FeatureLeadaea's simplest manual-pause contract within approved scope. Existing device heartbeat accepts optional paused:boolean; only the device that won player control may supply it, including a camera page that won start. Before scheduled startAtMs or after end,409 without mutation. Noncontroller pause409; nonboolean400. At/after start, paused:true sets paused, false sets recording. Actual state changes increment version; equal-value retry does not. Camera heartbeat polls omit paused and observe state/version. No new route or limits.

Implemented in the domain and frozen DTO document. Actual Node HTTP regression covers countdown rejection, noncontroller camera/losing player rejection, exact-start pause, camera observation, idempotent retry, resume and terminal no-resurrection. npm run check367/367 pass (nine HTTP cases plus existing suites), log /tmp/backend2-recordings-pause-check.log. Existing source/local-runtime-only caveats remain; no deployed proof.

## Capacity/DTO correction,18:16 ET

Feature Lead confirms128MiB covers roughly3–7minutes, not a typical30-minute two-camera workout estimated0.9–1.8GB. Kept it explicitly as configurable LOCAL TEST default only. Production must choose playable caps and suitably bounded/streaming media; no production-playable or feature-ready claim. Parent owns Dynamo/S3 and real pose worker separately; this follow-up does not expand review or deployment.

All successful recording JSON controls/reads now expose limits; session responses use their frozen caps, list root uses current creation caps and nested objects their frozen caps. Fixed join/create response to retain old session caps. Command/feedback expose recordingId===sessionId; feedback id is the same. markers.atMs is server epoch milliseconds, not elapsed/performance.now()/seconds. GET list/feedback/playback exact schemas and time/size units are explicit in docs/workout-recordings.md. No binary video in list/feedback.

Actual HTTP suite now asserts effective limits on EVERY successful recording JSON response, checks identifier aliases and nested slot caps, and sends epoch markers. Normal npm run check367/367 pass, log /tmp/backend2-recordings-contract-check.log. No larger media-capacity acceptance is inferred from these small synthetic videos.

## Explicit scope limits

This is source/local-runtime proof, not installed acceptance. No AWS/IAM/deploy/notifications/paid AI/customer video or live identities touched. Local store serializes one process; production requires equivalent atomic snapshot transaction. Local media URLs are five-minute bearer capabilities and revoked before cleanup. A production S3 adapter needs actual immediate revocation semantics, not ordinary long-lived presigned URLs. Pose worker and operational scheduled cleanup remain integration seams; no fake ready status or metrics.
