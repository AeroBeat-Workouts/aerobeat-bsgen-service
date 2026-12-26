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

## Offline result — ready for Coordinator decision

Reviewed service 7ad2654, AWS f58824d and Cognito a296182 (base 1709821; only e4f234c and aa5f21c). Cognito checks that the user still exists and is enabled before an old token can recreate an account. Stripe 64852a9 is unchanged. Recording support, family enrollment, CSP and the other exclusions above remain outside this port.

Fresh reviewer b322e969-d281-485b-ac4a-0051804353ae: GO for source review only. The existing test runner passed 66/66 focused tests (22 service, 20 AWS, 11 Cognito, 13 Stripe). The separate loopback HTTP flow exported only the caller’s data, ignored a different target in the delete body, invalidated private links, preserved the second account and finished a pending deletion without cancelling twice. Synthetic billing and identity tests covered cancellation scope, failure recovery and stale tokens.

Local Node 22 Lambda bundle SHA256 87c267ad4655afc265a2e1eb31a5f46d30d69f4c8b904f1cf136fd9df79a365b: both routes returned 401 with no token and with a synthetic admin token (4/4). No live account operations. At 11:56 AM ET bb75 approved source integration only: service 6c8b2ad6, AWS f58824de and Cognito a2961823. This supersedes the earlier review-only limit. DO NOT DEPLOY main until aerobeat-web-ui-bfbg.24 is resolved. The linked follow-up covers recording parity and checking for other live-only dependencies.
