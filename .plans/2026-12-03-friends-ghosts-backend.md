# Current-Friends numeric ghosts backend

Status: complete, including approved owner-list and actual account-cleanup follow-ups; Bead aerobeat-web-assembly-7s3p.1.
Approval: Coordinator43415 relayed Derrick approval17:48 ET December3; source proposal in sibling .ghosts-design-plan/.plans/2026-12-03-ghost-sharing-proposal.md.

## Approved local QA and AWS composition milestone (18:55 ET)
Status: local QA server and source AWS composition/bundle complete; browser QA remains parent-owned. AWS commit88a7813e96dd25e8d67595ea383aebb1413e064a pushed/remoteverified review/backend2-ghosts-aws; only Lambda composition and README changed. Actual node22 Lambda bundle pins all41 service inputs to87ddd2b; normal and pinned vendor suites107/107 each, unavailable AWS emulators explicitly skipped. Built Lambda OPTIONS204, no deployment. Backend normal npm run check374/374 after QA launcher addition (/tmp/backend2-ghosts-fixture-qa-check.log). Native backend acceptance7/7 local-built, including ghost-real-fixture-local-qa and ghost-aws-composition-bundle; no deployed/UI acceptance claimed. Local managed job bash-15 listens on http://127.0.0.1:19455 and stays owned/alive for browser QA. Actual fixture-backed HTTP smoke passed: Free own create/private PUT/complete/list/withdraw, paid current-Friend find/get/exact byte read, Free consumer403, mismatched identity empty, withdrawn new GET404, browser5285 CORS preflight204. Normal full checks passed after QA launcher addition. Start an actual loopback ghost API with local binary private files/social stores and the two approved existing fixtures only: FixtureFree#0259 and FixtureDev2#3277. Read-only live GET /me authorizes each incoming bearer and supplies its actual current tier; fixture setup uses the existing token helper only through a private Node memory pipe. Copy existing live Friends profile state, then use normal local request/accept endpoints. No live profile/tier/age/Friends writes or deployment. Keep the managed QA server alive for client port5285 and hand exact listen URL/job ID to parent. New QA launcher is not production authentication. In parallel ordinary worker72349197 owns only isolated .backend2-ghosts-aws Lambda composition, normal vendor checks and actual node22 bundle against backend87ddd2b, then explicit review branch push. No IAM/SDK profile edits or production calls.

## Approved actual account cleanup follow-up (18:36 ET)
Implement ghosts.forget(athlete) only for actual account removal, explicitly invoked alongside achievements cleanup in the existing under13 handler branch. Never couple it to forgetSocial: self/admin Friends-only resets retain private owner records. Forget writes withdrawal markers before deleting both private object keys, then removes full metadata and owner index; the residual opaque-ID timestamp contains no athlete data. Actual HTTP regression covers self/admin Friends resets retaining records, followed by synthetic under13 removal deleting published, pending and previously withdrawn recordings and metadata. No live accounts or AWS calls. Existing object PUT grants retain normal expiry; this domain introduces no revocation policy. Final normal npm run check374passing/0failing, including six actual HTTP ghost cases. Log: /tmp/backend2-ghosts-account-erasure-check.log. Account-erasure row passes; total backend acceptance5/5 local-built, still no installed/AWS claim. Explicit follow-up commit/push on same review branch.

## Approved owner-list follow-up (18:31 ET)
Concrete client requirement: after reload or downgrade the owner must recover IDs to withdraw existing shares. Add authenticated owner-only GET /v1/ghosts from the existing owner partition, across all athlete tiers and even Friends off. Return only ghostId, score, format, schemaVersion, compatibleIdentity, published and createdAt; no URLs. Pending uploads are identifiable as unpublished; withdrawn records are excluded. No new ledger/dashboard. Actual HTTP regression recreates the service/store, downgrades owner and turns Friends off, lists IDs and withdraws published and pending rows. Implemented with nine domain lines and one API route, no new store. Final normal npm run check373passing/0failing, including new actual HTTP reload/downgrade list/delete regression; log /tmp/backend2-ghosts-owner-list-check.log. Required backend acceptance now4/4 local-built including ghost-owner-list, still no installed proof. Explicit follow-up commit/push on same review/backend2-ghosts branch. Client confirmed camera inputKind and remaining DTO fit existing readers.

## Current action
Backend domain/API and local private upload/read boundary passed normal npm run check:372passing,0failing, including real loopback HTTP with synthetic camera/XR bytes. Next: parent integrates this review branch and composes production S3/Dynamo, then deployment6364 and real installed acceptance. No live customer data, AWS operations or new identities were used.

## Scope
Per-run explicit consent; supported completed numeric camera v2 JSONL gzip and XR v1 binary gzip only. Current approved Friends, valid age and enabled Friends; actual paid/admin tier to consume. Owner read/withdraw remains available after downgrade. Exact compatibility across package, variant, chart, mode, ruleset, recipe, mapHash, scoreIdentityHash, sorted modifiers, inputKind and gameSetup. No leaderboard, diagnostic captures, video/audio, new account/friend tier, signatures or anti-cheat.

## Tasks
1. Inspect real formats and send DTO to parent: done.
2. Domain, optional createApi routes and local private files seam: done.
3. Existing runner format tests and loopback private PUT/read authorization regressions: done.
4. README contract, check, explicit-file commit and push HEAD:refs/heads/review/backend2-ghosts: done in backend delivery commit.

Ordinary format coder77b6fb42-2548-4380-9a0a-260b955d008d verified running by list_agents; owns ghost-format.js and its fixtures/tests only. Parent owns domain/API/local composition/HTTP tests/docs/integration. No separate auditor or new proof framework.

## Evidence
Native acceptance owner session fd9f091f-71f8-4f43-a97a-a95ef6062c20; required rows: ghost-numeric-finalization, ghost-current-friends, ghost-withdraw. Screenshot N/A: nonvisual API boundary. Local-built proof only; installed/public acceptance explicitly not claimed. No additional visual gates apply.

## Design decisions
Use existing social store and graph; ghost-specific object namespace and consent records. Pending uploads never appear in find/read. Finalization reads actual bytes and copies validated data to a separate published key, so an unexpired upload PUT cannot replace the published recording. Withdrawal is a separate persistent marker; completing/retrying never restores withdrawn consent. Existing one-hour private URLs are honored: withdrawal prevents new authorization, not use of previously issued URLs before expiry or recall of downloaded data.

## Debugging record
Problem: normal npm run check initially failed outside the ghost slice.
Observed symptom: first missing fflate dependency; after npm ci,351passing/21failing including pipeline ENOENT copying test/fixtures/bsgen-two-diff.zip.
Expected: existing generation fixtures load before pipeline assertions.
Execution path: API tests -> pipeline -> fake compute -> test/helpers/fake-package.js copyFile -> missing ignored fixture -> generation500/cache404.
Root cause: isolated worktree lacks installed dependencies and ignored shared test fixture, not changed ghost routes. Evidence: new24ghost cases passed; failing traces point to unchanged helper fixture path. Alternative regression hypothesis contradicted by routes being optional and unrelated source unchanged.
Failed approach: running full suite without initializing worktree assets. No speculative code changes made.
Corrective action: npm ci --ignore-scripts; copied existing owned service fixture read-only into this worktree's ignored test/fixtures directory.
Verification: rerun normal npm run check. No fixture generation, other-worktree edits, or gate changes.
Remaining uncertainty: none in this bounded local slice. Final normal run passed372/372.

## Results
Final `npm run check`:372passing,0failing (including20format cases and4real loopback HTTP ghost cases); seam/taxonomy checks pass. Log: /tmp/backend2-ghosts-check-final.log. Format coder confirmed both fixture byte streams parse via real assembly readers and actual XR recorder output passes validation. Required backend acceptance3/3 local-built; screenshot N/A, nonvisual HTTP. No installed or AWS proof is claimed.

Production integration remains parent-owned: compose createGhosts with existing social/graph/blobs/private files and inject createApi({ghosts}); use actual current account tiers, size-locked PUT and one-hour private URLs. The validator mirrors supported numeric schemas while preserving opaque configuration/calibration; it is not media-content scanning, scoring verification or provenance. No extra frame-count or expanded XR size gate was introduced. XR keeps the existing reader's whole-buffer expansion behavior; normal compressed10MiB upload cap applies. Parent owns production storage lifecycle and other actual account-removal adapter wiring. The later approved cleanup follow-up explicitly wires the existing under13 handler only and does not claim deployment.

Delivery: explicit10-file backend commit pushed as HEAD:refs/heads/review/backend2-ghosts; no foreign dirty files staged, no other worktree changed. Owning Bead closure records the exact commit. Approved proposal remains in its owning integration tree rather than being modified here.
