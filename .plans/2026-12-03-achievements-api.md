# Account achievements API

Status: ready for integration; local service checks348/348 and actual HTTP award tests4/4 passed. Focused QA GO after fixing demonstrated admin social-reset awards loss. No deployment or installed acceptance. Owner Backend Lead2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb; parent8tdai in assembly ledger, product parentn6g0. Deploy remains6364; client53427342 and host467. Queue plan:2026-12-03-backend-queue.md. Current base5b25bae. Scope approved via Coordinator43415 and existing achievements design plan.

## Behavior

GET/v1/me/achievements returns account collection, completedWorkouts, earnedThemeIds and canEquipRewards. FirstSteps1, Aero5; recurring winterDec18–26/NewYearDec28–Jan2 UTC. Free earns, paid/admin equips, retained after downgrade. Aqua unchanged. No reliable historical server ownership evidence found; report gap, no fabricated backfill.

Existing POST/v1/activity completed playlist receives explicit workout context and retry-stable completionId. First authenticated server timestamp wins in immutable account-scoped social items, conditional insert local/Dynamo. No separate grant route/anti-cheat/receipt service. Count only completed:true partial:false context:workout. Test/preview/recorded replay/start/abandon/song/legacy missing ID/context cannot grant. A fresh actual exercise run, including repeating Library workout, gets fresh ID. Collection UI never submits completion. Host467 owns actual run ID wiring and all private/local playlist completion paths. Awards are derived from durable completion timestamps; no cross-account selection parameter.

## Files and documentation

Service domain/achievements.js, activity normalization, handler readback/post-completion/account-deletion hook, local generic first-write-wins store, HTTP regression and README. Vendor isolated .backend2-vendor adds generic conditional putIfAbsent and Lambda composition plus adapter tests. Friends-only deletion retains achievements; account deletion clears separate achievements partition.

## Validation and evidence

- npm ci --ignore-scripts exit0, existing packages/no vulnerabilities.
- Final npm run check exit0:348 passing,0 failing. Focused QA found admin Friends-only moderation reset originally cleared awards through generic cleanup; removed that coupling and made cleanup explicit only for under13 account removal. Actual HTTP regression now proves self/admin Friends resets preserve awards and actual under13 removal clears them. test/achievements-http.test.js uses actual Node loopback HTTP, real local file stores, synthetic identities. Covers1/5, retry, account isolation, Pro/downgrade, durable recreation, negativecontexts, malformed IDs, concurrent conditional insertion, recurring UTC boundaries and deletion. No minimum duration/score added.
- Initial suite326/347 failed21 solely because ignored existing test/fixtures/bsgen-two-diff.zip absent in isolated checkout. Restored exact canonical retained permitted fixture after creating ignored directory; no fixture semantics/test gates changed. An attempted cp before mkdir failed; resolved. First foreground full suite exceeded20sec and was terminated; final background normal suite passed.
- Vendor npm test exit0:107 passing,0 failing; AWS emulators unreachable and explicitly skipped. Focused2 tests verify conditional request input/idempotency/provider failures using SDK commands without network; these are not deployed Dynamo acceptance. Initial unrelatedwatchdog test needed existing expected .tmp directory, created locally then reran.
- Actual Lambda bundle built/imported using same esbuild node22 ESM/banner settings as ops/deploy, with resolver pairing isolated service source. No init/AWS requests/deployment invoked. This is local-built artifact proof, not installed.
- Logs /tmp/backend2-achievements-check.log and /tmp/backend2-vendor-check.log; artifact .backend2-vendor/.tmp/achievements-lambda/index.mjs. Screenshots N/A nonvisual API. Native acceptance row achievements-api belongs this Lead, installed acceptance remains feature Leads/Coordinator.

## Next

Focused QA and actual regression complete. Commit/push exact service+vendor files. Hand paired commits and exact DTO to6364 for separately coordinated deploy. Integration467 currently holds host pickup to later C4 cutline; do not change live fixture/profile/API deployment during its current freeze/captures. After deploy, real authenticated end-to-end completion/readback needs explicit synthetic test scope and host-wired run context; source pass is not acceptance.
