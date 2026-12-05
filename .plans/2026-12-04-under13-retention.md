# Remove leftover under-13 account metadata

Status: COMPLETE — deployed and verified on the actual API.
Owner: Backend2/session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb; Coordinator43415. Bead aerobeat-web-assembly-daks5.

## Result

An erased under-13 account no longer leaves music-rights or age-change audit records. Ordinary sign-in still works, and both requests using the erased user's original token are rejected. All owned test identities and rows were cleaned up. Phone-based SMS consent/opt-out proof keeps its existing legal treatment.

Derrick approved production deployment at18:30ET December4,2026;43415 relayed it on resume at20:37 and explicitly directed Backend2 to deploy A. This superseded the16:41 source-only hold. The approved API-only update completed20:38:40ET. No policy, environment, worker, recording runtime or client changed for A.

## Exact installed version and rollback

- Service product10faff7eef65697a5aee916dbd5e441202adaddf on installed baseline87ddd2b65948d28fefdfba4e8ec72ffc24388c6f; source branch review/under13-retention.
- Vendor productc9d8d690781e757b95362b1b8ccd3d836df5c498 and Cognito provider aa5f21c190624b4ea1712026a459337d45a6557b. The uncached live-user gate stays enabled.
- ACTUAL LIVE API SHA256/base64 m3yN0pmjaqRMdFi7oSeDIykk8KjwqEiQSY+1MO+0e2o=; Active/Successful after Lambda waiter. Revision69a2b61b-4536-4854-9cf9-5708f58287d9; LastModified2026-12-05T01:38:40Z. API function aerobeat-api, profile aerobeat, us-east-1.
- Exact installed package: /home/derrick/.dsh/projects/aerobeat/.under13-erasure-vendor/dist/under13-retention.zip. This ZIP must also be retained as the pre-recordings rollback for the separately approved B integration.
- A rollback: sibling vendor dist/lambda.zip, exact SHA cRTgyoTkOUl38sqXA6TysB5e1+7SFoGJ7hhdZMz/GQ4=. Both ZIP hashes were verified immediately before mutation; the live code was independently re-read as cRTg before obtaining its current revision and updating ONLY function code with the revision guard.
- Do NOT use the still older aJIr ZIP for this rollback: it restores the old-token bug. Its historical location and original IAM policy are in ../.under13-erasure-vendor/.plans/archive/2026-12-04-under13-jwt-erasure.md.

## Actual installed check

Friendsce35 used the existing owned API runner at20:42:30–20:42:57ET; jobs438/441 exited0 and were collected. Actual result:
/home/derrick/.dsh/projects/aerobeat/aerobeat-web-assembly-friends-ui/.tmp/friends-under13-retention-20261204-2042/result.json; adjacent controller.log has the responses. Runner/README/plan commit0265d71e0eefd31b3bf7cc3a92d78e34c0df82f8 is pushed and clean.

-16/16 expected HTTP responses:14×200 and two401s. Fresh/existing users retained stable athlete IDs.
- Before erasure, the owned account had music rights and TWO distinct adult→teen / teen→adult audit rows. Under-13 erasure returned200 with band under13 and removed true; Cognito user was absent.
- Immediately after erasure and after EACH original-token replay, every social row was absent, as were ATH/identity/email/activity. Original GET/v1/me and adult-age PUT/v1/me/age both returned401 with exact body {code:unauthenticated,message:not signed in,retryable:false}.
- Cleanup proved all3 owned identities and22 exact rows/partitions absent; notification email/SMS flags stayedOFF and errors were empty.
- Parent independently parsed and asserted all16 statuses, both exact401 bodies, populated preconditions, all three empty snapshots, stable IDs and exact cleanup. Screenshots do not apply to this nonvisual API.

Native evidence owner e5a42381, row production-retention-installed. The new approved A+B matrix records A installed separately from the still-in-progress recording integration; previous source/JWT results are historical, not proof on future builds.

## Source checks and history

The product change replaces a post-removal under13 audit with existing-store deletes for rights and all queried age audits. Changed files: src/domain/friends.js, test/friends.test.js, README.md. Child15 focused /375 full tests, parent independent375 full, combined vendor111 tests including4 signed-JWT cases, and the actual Node22 bundle syntax/import/OPTIONS204 all passed before the hold. Multiple audits/rights disappear; ordinary teen/adult audits, other athletes and SMS legal consent/opt-out remain correct. Source10f and final source-plan65f were pushed/remote-verified before deployment approval; approval checkpointd321c37 was committed/pushed before the cloud update.

Initial local setup lacked an ignored synthetic ZIP fixture/dependencies. Reusing the existing canonical synthetic fixture and temporary frozen dependency link made the normal checks/build pass; the owned temporary copies/links were removed. No test or safety gate was weakened.

A is complete; do not repeat its installed run without an affected code change. Continue the distinct approved recording integration from ../.recordings-production-vendor/.plans/2026-12-04-recordings-production.md. Keep the exact current m3yN package for its rollback, and preserve both authentication and retention safeguards.
