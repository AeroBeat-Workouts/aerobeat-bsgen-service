# Preserve account data rights on main

Dec 26 · aerobeat-web-ui-bfbg.22 · a647 for bb75 · Maximum safe integer. Source: UI profile gaps at 7e7a20d. Coordinator authorized offline preparation only. No merge, deployment, real accounts, billing calls or production changes. Search remains parked.

## Diagnosis and decision

Problem: main cannot reproduce the installed account routes. In service ba717eb, inspect `createApi` for GET /v1/me/data and DELETE /v1/me: neither dispatch nor the data/removal modules exist. AWS c09f254 lacks the matching composition. This is a future deployment regression, not an observed live outage. Stripe main 64852a9 already supports cancelAccount; a missing Stripe method is not the cause. No prior repair attempted here.

Read-only Lambda check: Active/Successful ff060302-21b1-46e2-8166-7b518e3ad123, exact ZIP SHA256 0c899c387f1a52ce9d87fa37bc15b70c4dacb70974a19c466726f920a8d1256e. The verified bundle checks the signed-in principal, dispatches export or removal, calls billingProvider.cancelAccount before minimizing the identity, and retries pending identity removal nightly. This matches the account flow in service 25edec3 and AWS f890967, not the whole retention branch. Installed additionally has recording hooks like 71e6e8e, not the tip’s family hooks. Neither main includes the recording subsystem. This pair alone cannot replace the installed system. No live request or charge tested.

## Steps

1. Compare installed code and main (above). Exclude profile metrics/preferences, age policy, child/parent consent and Kai, IAM/deploy changes and E2E retirements.
2. Port only account rights and necessary storage, identity and billing wiring onto isolated review/bfbg22-account-data branches. AWS coder f6e8a576-fab8-44d2-9370-727a79e94d2b verified running: adapters, composition and focused offline tests. Parent owns service and integration.
3. Exercise anonymous denial, self-only export, deletion, Stripe scope and retry using synthetic stores and HTTP. Review the paired local build independently. Document evidence and exclusions here.
4. Push only review branches and report hashes and verdict to bb75 for GO. No main changes.
