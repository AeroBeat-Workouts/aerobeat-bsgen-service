# Claim a custom handle on save

Backend2 · aerobeat-web-ui-agyb.1 under #420 · deployment authorized · Maximum safe integer

## Dec 17, 7:07 PM ET — complete

ca2d confirmed the third flagged account on corrected Latest Game aad9a7d7. Adult birthday passed. A case-only conflict returned 409 with the visible notice. A different first choice saved with 200, rights returned 200 and Home opened. Both local and global sign-out succeeded. All three accounts remain flagged and separate from the Pro pool. No backend work remains for agyb.1.

## Dec 17, 6:50 PM ET — signed Latest passed

ca2d reported Game 432421fa: first save 200, case conflict 409 stayed on Handle, distinct second save 200. Both accounts signed out globally. A third free account was flagged, checked and signed out for the requested client retest. Only variable aliases went to ca2d and 467. Await post-fix sign-out.

## Dec 17, 6:35 PM ET — backend live; signed Latest check next

API 88e74939-4391-4153-bd9d-451ef22cb954 passed preflight and both postflight health rounds. Anonymous PUT returned 401. The atomic migration verified all 15 active identities and 18 numbered keys. Twelve sole owners and three shared or retired bases were confirmed before and after activation. No rollback needed. Notified bb75, 467 and ca2d.

QA a67ab95a-ffff-41b4-ad58-64ce929fa3f1 verified running then passed the built API with synthetic storage: simultaneous case variants 200/409, invalid names 400 and delayed preferences preserved rename. Parent reran it. Per bb75, provision two separate flagged free test accounts for ca2d through 467. Verify signed save, conflict and sign-out on Latest. Do not touch the Pro pool.

## Dec 17, 6:29 PM ET — reserved names and legacy support tested locally

Service 66efa9a and vendor 3cd4b4b pushed. Parent rerun: 24 service and nine store tests passed. Next: build only the approved handle changes over installed 84ed4331, verify existing numbered owners, seed conditional base reservations and run the guarded deployment. No live handle writes yet.

## Dec 17, 6:13 PM ET — rollout approved via bb75

Backend2 will reconcile existing base names and moderation reservations without changing numbered identities. Reserved-name coder 2d9fe314-99bb-435f-b747-e66d247afd5b verified running on validator and tests. Check health before and after the scoped API update. Restore the previous artifact on any regression. Notify 467, ca2d and bb75 after installed verification. Serialize the separate 55fdl Global backend deployment with a6479cff after this change.

Derrick at 4:14 PM ET: “give the athlete the option to set their own handle... Would there be any issues with that?” Coordinator bb75 assigned backend. No deployment. Report first; deployment needs separate clearance, legacy name reconciliation and health checks.

6:19 PM ET consistent scan: 15 active numbered identities across 13 base names. One group of three shares a base. 18 numbered reservations across 15 bases include two bases without active profiles. No base claims yet. Preserve all numbered identities. Vendor coder a087719a-dfa8-470e-b4a2-129efcfd42f3 verified running to keep shared and retired bases reserved without preventing rename or deletion.

## Dec 17, 4:40 PM ET — corrected local candidate passed

Service 56116f0 and vendor 032d6f7 guard profile replacements against the snapshot read. Stale toggles no longer restore released names. The corrected pins went to ca2d and bb75 received the outcome. Await UI integration and separate rollout clearance. No live changes.

61/61 focused tests passed, including 114 loopback requests and the delayed preference regression. Vendor 7/7 mocked checks passed. Fresh QA b88eae07-947b-4043-8995-f8ba8c105614 verified running and returned GO after 17/17 independent cases. Evidence: /tmp/agyb-http-1638.log. All seven earlier broad failures reproduced on the clean f04f157 baseline: five referral cases and two unsupported AEROPKG1 schema cases. They are not handle regressions.

## Earlier work

Dec 17, 4:32 PM ET: local service 2146022, contract 4b50984 and vendor 4fe6b55 pushed. UI ca2d has the candidate. The loopback test proved one winner and a clear 409 for simultaneous Sky_7 and sky_7, then another successful choice. Focused Friends and moderation tests passed 29/29 (114 HTTP requests; /tmp/agyb-http-1629.log). Vendor transaction tests passed 5/5 against a mock client. Earlier broad run: 420/427, five referral failures and two musical baker failures; compare with baseline. No installed claim.

Vendor coder 76200e07-4c0e-4478-8362-ca838979216a verified running, finished atomic Dynamo writes. Fresh QA 8016150f-543c-4f0f-a34a-cb70365ced6c verified running to exercise local saves and review the store contracts.

1. Complete locally: keep the existing signed-in PUT, age rules, filter, 30-day cooldown and numbered public identity. Claim the case-insensitive base name with the profile and numbered lookup atomically. Return 409 handle_taken to a losing save. Preserve existing identities.
2. Complete locally: exercise simultaneous saves, validation, rename and deletion on synthetic local accounts. Verify AWS transaction construction locally, not on live data. Document API and send candidate pins to UI ca2d.
3. In progress: QA rejected 2146022. Hold integration; ca2d notified. Correct stale writes, rerun affected checks and request a fresh review. No UI or release edits.

### Dec 17, 4:33 PM ET — debugging record

- Problem and expected behavior: a preference save must never restore a released name.
- Observed symptom and minimal reproduction: reviewer set A to Nova, advanced 32 days, then raced rename to Moon with enabled:false. Both succeeded. B claimed Nova and both profiles showed Nova.
- Root cause and execution path: both updates read Nova. saveHandle atomically releases Nova and saves Moon. The unconditional putProfile at friends.js:206 then writes the stale Nova snapshot over Moon.
- Evidence and alternatives: name#nova was unowned after the race. A key collision cannot explain the restored profile. File corruption is unlikely: writes serialize but reads happen outside that queue.
- Failed approach: guarding only handle writes missed other whole-profile writers.
- Verification test: race the same operations and compare both profile names with their owners. Check age, code rotation, moderation and notifications too.
- Corrective action: condition whole-profile replacements on the identity read by the caller. Reject stale saves without releasing current keys. Keep moderation reservations intact.
- Related components: Friends, notifications, local and Dynamo social stores. Remaining uncertainty: live contention is untested and out of scope.

References: assembly Friends design and UI account ceremony plans. Service owns domain, local store and handler. Vendor AWS owns DynamoDB writes. Screenshot N/A for backend. Acceptance owner session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb, row agyb-handle.
