# Controlled playlist revisions

Status: isolated implementation and agreed tests complete; review branch delivery ready. Parent review and installed proof remain. Parent Bead: aerobeat-web-assembly-hyh0 (already claimed in assembly ledger).

## Decision and next check
Implemented the Dec 3 09:42 approved narrow replacement behavior in this isolated service/vendor pair. Agreed local checks pass. Next owner action: parent reviews these review branches and owns authorized deployment/installed association proof; actual replacement still requires Derrick approval.

## Scope
- PUT /v1/admin/playlists/:candidate/revision accepts exactly {revises: originalId, reason}. Validate distinct IDs, future scheduled original owning the same calendar date, and non-scheduled candidate. Preserve content, checks and audit.
- Draft bodies cannot set controlled association. Existing association survives draft edits.
- Checks revalidate the association. No arbitrary exclusion list.
- Linked scheduling requires candidate's own normal curator/reviewer checks, E2E approval and derrick_pending status, with approval reason. Atomically schedule candidate, archive original with replacedBy, and repoint calendar. Original stays admin retrievable. No original approval reuse.
- Extend existing PlaylistStore with atomicReplace({candidate,original,scheduled,archived,date}). Local file mutation uses one rename under serialized writes. AWS uses one conditional DynamoDB transaction, narrow updates, existing meta rows. No sequential fallback.
- Normal scheduling/date-move/review rules remain unchanged. No deployment, production mutation, accounts or notices. Only review/api-013-revisions branches may be pushed.

## Tasks
1. Parent implements service domain/handler/local seam and regression tests.
2. Vendor coder 58a3f5b2-6c8e-4ad5-9dee-9cb76e130336 (verified running) owns AWS transaction, command tests, IAM inspection and matching Lambda build.
3. Run service npm ci --ignore-scripts and npm run check; vendor npm test, matching Lambda esbuild and Node syntax check. Include actual loopback HTTP. Existing 293 source + 57 HTTP + 132 social checks must remain.
4. Update READMEs and results, commit explicit files and push both review branches. Parent reviews and owns installed association after deployment; real replacement still requires Derrick approval.

## Evidence scope
Nonvisual API change: screenshots N/A. Local-built HTTP and AWS command tests are not installed acceptance. AWS emulator availability and skipped checks must be stated. No new proof framework or speculative audit chain.

## Results
- Service implementation complete. QA child f4d2c035-4a03-49c9-804e-7981d05cccdb (verified running at launch, now finished) owns the nine-case regression file. Its full npm run check passed 302/302: original 293 plus nine revision cases. Existing social HTTP retained 132 checks over 104 real requests. Existing curation HTTP retained 57/57. New revision journey made 18 real loopback requests through the actual handler/domain/file store. No demonstrated in-scope defects remained.
- npm ci --ignore-scripts passed with zero vulnerabilities. Initial isolated dependency-resolution failure was resolved by read-only adjacent links within this isolated pair; no dependency source was changed. Seams, vendor-import guard and 22-code cross-repo taxonomy passed.
- Local tests exercise candidate/original/calendar CAS races through another actual store instance, real file write failure with byte-identical state, recovery, original-only exclusion, other-repeat rejection, candidate-own checks and review, exact DTO/auth and retained admin original.
- AWS transaction command tests passed 21/21; full vendor npm test passed 51/51. They include actual SDK serialization to one native TransactWriteItems request using a mock request handler, not network. AWS emulators were unavailable; 14 emulator-only contract cases were not registered. Existing UpdateItem permission already covers the three transaction updates; IAM unchanged.
- Matching Lambda build passed using the real sibling dependencies: `npx esbuild src/lambda.js --bundle --platform=node --target=node22 --format=esm --outfile=dist/lambda/index.mjs --banner:js="import{createRequire as __cr}from'module';const require=__cr(import.meta.url);" --log-level=warning`, followed by `node --check dist/lambda/index.mjs`. Ignored build output is 5,565,044 bytes. Vendor commits 1dabec6 and 22a273f are pushed only to review/api-013-revisions; vendor worktree clean. Service changes are committed/pushed on that same named review branch as the final delivery step; the final handoff records its exact hash.
- Evidence: QA native jobs bash-25 (302/302 plus social132/104 and revision18) and bash-27 (HTTP57/57); parent baseline logs /tmp/api-013-revisions-service-check.log (293 before nine new tests) and /tmp/api-013-revisions-http57.log. No counterfactual or emulator/live DynamoDB run is claimed.
- No installed proof is claimed. Parent Bead remains open for parent review/deployment/installed acceptance. The real Dec 29 candidate remains unapproved and untouched. No production writes, AWS deployment, accounts, notices, or main commits occurred. Vendor coder accidentally created an unused branch in assembly during Bead inspection, then immediately restored main and removed that unused branch without file edits; parent was notified. No outstanding blocker remains within this isolated slice.

## Parent post-swap regression follow-up
Problem: a retained revision link was treated as an active replacement request after scheduling.
Observed symptom: parent found POST /v1/admin/playlists/:candidate/check returns400 after a successful swap, rather than a normal report.
Execution path: handler calls recentSongsForCheck; its unconditional revises branch calls revisionOriginal; that rejects scheduled candidates (and the original is now archived).
Root cause: the reuse exclusion did not distinguish active candidate association from historical linkage. Existing HTTP coverage stopped before rechecking the scheduled replacement.
Evidence: playlists.js recentSongsForCheck line111 and revisionOriginal lines101–103; prior HTTP case ended after replacement retention checks. No evidence points to metadata/provider/network failures; they cannot cause this early status rejection.
Failed approaches: none attempted for this follow-up. Initial implementation assumed every retained revises remained active.
Corrective action: validate/exclude only for draft, changes_requested, submitted, approved and derrick_pending. Scheduled/archived/rejected/removed links use ordinary scheduledSongsNear. No generalized skip or vendor change.
Verification test: extend actual post-swap HTTP journey to check the scheduled replacement successfully, then add another scheduled repeat and require its normal failed reuse report. Cover historical statuses and retain strict validation for all five active statuses. Run full service and existing actual HTTP57. Vendor51 need not rerun. Rebuild matching Lambda because service source changes are bundled.
Verification results: full npm run check303/303 passed (293 baseline plus10 revision cases), including new post-swap actual HTTP20 requests and retained social132/104requests. Retained actual curation HTTP57/57 passed. Logs: /tmp/api-013-revisions-postswap-check.log and /tmp/api-013-revisions-postswap-http57.log. Matching Lambda esbuild and node --check passed with the updated service; ignored artifact SHA25662f6adbc6de80579deaa17bb48c0b4a78d6505a046fc094c208947edc80adb19. Vendor source/tip22a273f unchanged; vendor51 not rerun. No remaining uncertainty within this bounded fix. Parent Bead remains open; no production calls performed. Follow-up is pushed to the same service review branch; final handoff supplies the exact tip.

## Acceptance record
Native acceptance_tracker in the owning delegated session tracks required nonvisual keys controlled-association-http, atomic-replacement and aws-single-transaction. Screenshots N/A. These are local-built functional rows, not installed acceptance.

## Changed files
Service: README.md, this plan, src/api/handler.js, src/domain/playlists.js, src/local/settings-picks.js, test/playlist-revisions.test.js.
Vendor: README.md, src/index.js, test/playlist-revisions.test.js. No unrelated files are intended for commit.
