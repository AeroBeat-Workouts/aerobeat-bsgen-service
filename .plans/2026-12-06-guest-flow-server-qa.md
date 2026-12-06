# Guest Flow server independent QA

Status: READY; waiting for parent's early coherent product pin. No product tests run yet.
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
