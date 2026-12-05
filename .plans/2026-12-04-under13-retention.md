# Remove leftover under-13 account metadata

Status: DEPLOYMENT APPROVED — narrow API code update in progress.
Derrick approved production deployment at18:30ET December4,2026, relayed by Coordinator43415 on resumed goal at20:37ET. Coordinator explicitly directs Backend2 to deploy A itself, read-first current SHA cRTg and rollback current cRTg ZIP; bsgen has not changed Lambda. Preserve the deployed old-token check. Earlier source-only hold below is historical and is superseded by this approval.
Owner: Backend2/session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Bead aerobeat-web-assembly-daks5, reclaimed for approved deployment. Next check: wait for successful m3yN update, then actual owned erasure with rights/multiple audits absent and both old-token401s; cleanup actors. No IAM or worker change.

## What changed

An erased under-13 account still left a music-rights timestamp and an age-change audit. Friends' installed16:42 check captured both before token replay and proved they did not change after either denied request. No name, email or birthday was in those two payloads, but the audit kept the under-13 band under the old athlete ID. The Coordinator confirmed neither row needs legal retention here.

The existing Friends age branch now deletes rights and all queried age-audit rows after account removal, and writes no new under-13 audit. Ordinary teen/adult audits stay. Phone-based SMS consent and opt-out proof retains its existing legal treatment. The product change is two direct existing-store deletion statements replacing one audit write. No new helper, route, store, tombstone, permission or framework.

## Source and completed checks

- Source commit10faff7eef65697a5aee916dbd5e441202adaddf, review/under13-retention; pushed and remote-verified. Parent plan checkpoint b1ddeb6 preceded product changes. Baseline installed service87ddd2b65948d28fefdfba4e8ec72ffc24388c6f. Canonical/frozen trees were not edited.
- Changed product/test/docs: src/domain/friends.js, test/friends.test.js, README.md. Child adf10c31 implemented; parent reviewed the exact diff.
- Child existing focused Friends selection15/15 and normal npm run check375/375. Parent independently reran normal check375/375; seams and error taxonomy passed. The real createApi.handle age/music-rights regression seeds multiple age audits, removes them and rights, leaves no new under-13 audit, preserves another athlete's profile/rights/adult→teen audit, and retains SMS consent/old+new opt-out proof while clearing owner/pending state. This is synthetic local proof, not installed retention acceptance.
- Parent combined vendor111/111 including all four signed-JWT authentication/erasure cases against this new service and reviewed Cognito aa5f21c. Unavailable AWS-emulator cases explicitly SKIP.
- Parent built actual next Node22 Lambda, syntax/import/OPTIONS204 passed. Meta:40 service10f source files plus one Cognitoaa5f input; no canonical source substitution. Vendor functional code remains c9d8d69.
- Initial source run lacked an ignored ZIP fixture; existing synthetic canonical fixture was reused. Initial parent build lacked ignored service dependencies after child cleanup; temporary frozen dependency link fixed that, then normal full check/build passed. No product fallback or new simulation was added. Temporary dependency links/fixture copies were removed; source tree was clean after checks.
- Parent check log /tmp/under13-retention-parent-check.log ends375 passing/0 failing. Build job bash-191 exited0 and was collected. Child log /tmp/under13-retention-adf10c31-check-with-fixture.log also ends375/0.

Native matrix owner is session e5a42381; row under13-retention-source. Current bounded scope has two local-built rows and one installed JWT row, all passing at their declared levels. This does NOT mean the retention fix is installed. Screenshots do not apply to this nonvisual API. Historical original nine-row delivery is in ../.backend2-integration/.plans/archive/2026-12-03-backend-queue.md, not reverified on this Lambda.

## Exact live and proposed packages

LIVE, unchanged: service87ddd2b + vendor c9d8d690781e757b95362b1b8ccd3d836df5c498 + Cognito aa5f21c190624b4ea1712026a459337d45a6557b. Lambda SHA cRTgyoTkOUl38sqXA6TysB5e1+7SFoGJ7hhdZMz/GQ4=, Active/Successful, revision d08d13ae-6718-4762-a97a-4e8068f6d485 on final16:56 readonly check. Actual installed Friends14/14 HTTP results proved original-JWT GET401+adult-agePUT401/no NEW writes and fresh/existing200. djok2 is closed. Completed auth plan: ../.under13-erasure-vendor/.plans/archive/2026-12-04-under13-jwt-erasure.md.

NEXT, NOT DEPLOYED: service10faff7 + same vendorc9d8d69/provideraa5f21c. Package /home/derrick/.dsh/projects/aerobeat/.under13-erasure-vendor/dist/under13-retention.zip, SHA256/base64 m3yN0pmjaqRMdFi7oSeDIykk8KjwqEiQSY+1MO+0e2o=. Built module/metafile in sibling dist/under13-retention/. This package contains only the observed metadata fix on the installed service baseline; it does not add the separate recordings source/runtime work.

Exact current cRTg package remains sibling dist/lambda.zip, independently hash-verified after the next build; do not overwrite or discard it before the release owner accepts the next rollout. The still older vulnerable aJIr package and original role policy remain in the auth plan's retained rollback locations. For a future retention-only rollout, rollback is the current cRTg package, not aJIr; no IAM change is needed.

## Next action — approval required

Coordinator43415 will bring the deployment decision to Derrick tonight. After explicit approval, confirm the API still matches cRTg, obtain its current revision, preserve the exact current package, and update only API function code with the next ZIP using that revision guard. Wait for Active/Successful and verify m3yN…. If the live SHA differs, stop and reconcile the release owner rather than replacing newer work.

Then repeat a controlled under-13 account erasure with rights and multiple age audits: those rows must be absent immediately after erasure and stay absent after original-token GET/age-PUT401; fresh/existing users must still work. Clean only those owned actors. If it fails, restore cRTg. Do not run broad deploy.sh, change workers/recording stack, repeat paid benchmarks or activate a client release. No extra cloud action was taken for this source follow-up.

Resume from the held deployment decision, not implementation or another audit. The source deliverable is complete and pushed; the open bug tracks the still-pending installed cleanup.
