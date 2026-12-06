# Guest Flow server independent QA

Status: FINAL PASS on `dce3d561af7b12771ec96ce1d617a48fe1e39f9e`. Native 4/4 REQUIRED LOCAL-BUILT rows verified (100%). Approved source/local HTTP A–E only; not installed/deployment acceptance.

## Current final result

Independent `npm run check`:418/418 pass, exit0. Affected existing HTTP runner subset plus the SAME previously failing signed-history case and both cache boundaries:20/20 pass, exit0. Signed-in paid/free own history now persists despite obsolete caps0/1, with normalized/via metadata and other-owner isolation. Guest uncached/cached Flow and legacy paths preserve normal priority, no caps, no guest identity/PickStore IO or quota/usage reads/charges. Fresh-safe cached-false catalog-present and warm-nonempty-other cases both pass; private/Premium/unsafe/DMCA/under13 rules remain intact.

Current evidence and exact reproduction commands: `.plans/results/2026-12-06-guest-flow-access-audit/qa/dce3d56/result.md`; raw `check.log`, `focused.log`, and exact owned test-case patches beside it. All old invalid/failure/baseline logs remain unchanged. Both demonstrated regressions are resolved; no unresolved likely in-scope defect or extra refactor gate. Own scratch snapshots cleaned; foreign parent plan/.tmp and ledger untouched. All jobs collected. Stop now; parent owns ledger closure and paired runtime source handoff.

## Historical1083212 signed-in history failure (resolved by dce3d56)

At parent's direction, used the SAME existing For You HTTP harness/local PickStore on exact approved base58acc and fix1083212, adding only one QA-owned history case. Paid account starts with empty library; public pick succeeds202 on both. Base GET library then contains picked beatsaver:1; fix1083212 GET library and durable PickStore remain empty. The exact same case passes base and fails fix. This is a demonstrated loss of existing personal history, not a new Save feature.

Commands: existing `node scripts/run-tests.js` in each owned focused snapshot. Fixed9/10 pass exit1; baseline8/10 pass exit1 because two new guest-contract assertions intentionally do not hold before the patch, while the signed-in history case passes. Logs and exact case patch: `.plans/results/2026-12-06-guest-flow-access-audit/qa/library-history/`. Parent notified promptly; no product edits. Restore signed-in history without anonymous pick/usage IO, song caps or paid queue priority. The new product assertion that every signed-in PickStore stays empty is outside approved B preservation. Await parent fix pin without polling.

Previous full417 and focused18 passes below remain valid for their named cases, but their overall GO is superseded by this observed regression.

## Historical initial1083212 decision (superseded by signed-in history finding)

Independent normal `npm run check`:417/417 pass, exit0. Focused existing HTTP runner with both catalog-present and warm-nonempty-other cache boundaries:18/18 pass, exit0. Fresh-safe knownfalse metadata works without persistence across cold pick/request/poll/package/cache/library; unsafe and private/Premium denials remain intact. All four native rows now carry actual fix-pin evidence; prior edde results are historical only.

Final commands, scope, gaps and disposition: `.plans/results/2026-12-06-guest-flow-access-audit/qa/1083212/result.md`; raw `check.log`, `cache-boundaries.log`, exact owned fixture change `cache-boundaries.patch` beside it. Original invalid and failing edde logs/patch preserved. Own scratch source/focused stages removed after evidence retention. Foreign `.tmp`, coder and parent files untouched; ledger read-only. No unresolved likely in-scope defect. Stop verification; parent owns final ledger/paired-runtime handoff.

## Historical edde4b2 QA (superseded by fixed-pin result above)

Exact product pin: `edde4b2d62d46908a6b221b142be2388a90e2076`. Own source snapshot is under `results/2026-12-06-guest-flow-access-audit/qa/edde4b2/source` relative to this plan directory. Shared main/coder changes untouched. Existing `.tmp/selected-baker-014-stage/service/node_modules` and its existing ignored synthetic fixture are linked read-only; no shared dependency change.

- Initial `npm run check` exited1:386 passing/31 failing because Git archive omitted ignored `test/fixtures/bsgen-two-diff.zip`. Original `qa/edde4b2/check.log` retained. This attempt is setup-invalid, not a product failure.
- Reused that existing fixture and changed ONLY the owned snapshot's existing `worker-usage.test.js` HTTP lifecycle fixture to catalog `beatsaver:abc`, `isKnownPublicSong:false`, fresh `{available:true,nsfw:false}`. Exact patch: `qa/edde4b2/fresh-safe-repro.patch`. No production source change.
- `npm run check` exited1:416 passing/1 failing(417). Actual HTTP GET library returned200 with empty songs; POST pick returned403 `forbidden_tier` instead of202. Raw `qa/edde4b2/fresh-safe-repro.log` preserves both responses and assertion. All other existing checks passed, including released archive/legacy For You/private-store isolation and existing safety suites. No pass is inferred for downstream premium assertions inside the aborted lifecycle case.
- Native current build is edde4b2: **1/4 verified(25%)**, two failed, one pending. The native rows remain the sole live acceptance matrix. Screenshots N/A. Parent notified immediately; this pin is not accepted for A–E.
- Root cause is observed source ordering: handler185–186 rejects a negative cached eligibility result before fresh metadata; library942 never uses fresh metadata when the cached callback exists. Simpler repair: one eligibility decision that distinguishes missing cache from actual unsafe content and reuses fresh metadata, while preserving tombstones/unsafe denial. Duplicated eligibility logic is concrete avoidable complexity, not a separate refactor gate.

Next: parent supplies fix pin. Run affected existing HTTP/library/lifecycle checks on its own pinned snapshot; preserve this failure and only promote rows with actual evidence. No installed/browser/deployment claim. The source snapshots and original-source helper are retained locally, not staged as duplicate product trees; only scoped logs/patch and this plan are committed.

## Preparation history
Owner: delegated QA, Bead wq8lg; parent 1kg6d. Child ledger read-only.
Authority: approved A–E in `.plans/2026-12-06-guest-flow-server.md`.

## Current checkpoint

Read README, approved plan, package scripts and existing API/loopback HTTP runners. Current main at preparation: `b519bab7719201897262eb4224aa221d6b58b8b7`; approved source base `58acc28605e21717026d7190bac927d44b20be05`. Foreign `.tmp/` is untouched. Product pin has not been supplied. Preparation ends now without polling or a test/release verdict.

Native acceptance owns exactly four REQUIRED LOCAL-BUILT functional keys: `guest-public-catalog`, `guest-public-library`, `guest-free-flow-lifecycle`, `premium-recipe-private-safety`. All pending; 0/4 verified. Current native build is checkpoint-only until the actual product pin arrives. This document is not a second acceptance matrix. Screenshots N/A: nonvisual server API. No installed, guest Search→Select→Preview, deployment or release claim.

## Prepared execution (once parent supplies GO/pin)

1. Read handoff and inspect `git status --short --branch`, `git rev-parse HEAD`, and `git diff 58acc28605e21717026d7190bac927d44b20be05..<PIN> -- src test scripts README.md`. Confirm source under test is the supplied pin, preserving coder work. Set native currentBuild to actual pin.
2. Run existing normal command `npm run check` from canonical service repo, recording raw stdout/stderr and native exit code under `.plans/results/2026-12-06-guest-flow-access-audit/qa/`. `package.json` invokes seam checks then `node scripts/run-tests.js`; that existing runner discovers all `test/*.test.js`. Do not invent unsupported per-file filtering or a parallel mock application. Existing loopback tests compose real `createApi` with local synthetic stores. `api.test.js` direct-handler tests alone are not HTTP proof.
3. Examine the coder's existing-runner HTTP regression cases and actual output for no-token released archive/legacy For You/isServed, public-catalog library without private picks/music reads, uncached plus cached non-daily ordinary Flow pick→request→poll→package, free accounts and legacy path. Check normal queue priority, absence of anonymous pick/usage identity IO and subscription daily/cold caps, queue/cache reuse and preserved resource/takedown safeguards. Missing HTTP coverage is a concrete gap, not a pass; ask parent for direction rather than writing tests before an observed failure.
4. Check explicit Boxing/modifier/future-mode rejection without treating default both-mode bundles as Premium. Reuse existing music, DMCA, playlist, accounts, admission/queue, worker/usage and safety regressions through the normal runner. Inspect affected source for private upload/share protection, terminated/under13 behavior, provider streaming unchanged, and shared-song audio/dedup remaining OFF. Record source-only assertions separately from executed HTTP evidence.
5. Preserve original failures/invalid attempts and exact error codes. Report observed in-scope failures promptly; no source/test edits without actual failure or parent direction. After a fix rerun only affected checks using supported existing commands. Flag only concrete avoidable complexity, with simpler option and tradeoff; speculative cleanup is nonblocking.
6. Update native four rows with real pin/results only when sufficient. Write compact result and gaps here; commit/push only this QA plan and own QA evidence, excluding foreign staged files, coder source and parent plans. Report commands, exits, native counts, tested pin and high-level decision to parent.

## Boundaries

No cloud/live API, provider downloads, model/generation, account/billing actions, browser, GPU, deployment, ZIP/environment/policy actions. Synthetic local fixtures only. No dependency rewiring or `.tmp` edits. No child/peer spawning, lease gates, polling or unrelated R7/014/0okon work. No tests executed against a pre-product checkpoint merely to create an apparent pass. Documentation is this owned QA plan and scoped evidence; parent owns ledger updates and final source handoff.
