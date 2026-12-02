# Repeatable age corrections

Status: backend deployed and live-verified (2026-12-02 13:35 ET). Frontend browser acceptance belongs to the friends Lead.

Parent verification: reviewed d7a422a, deployed via vendor-aws, and ran disposable Cognito-account production regression `ops/e2e-age-corrections.py`: 15/15 passed, test data cleaned up (vendor commit 954f6db). Repeated adult updates preserve handle/code; adult→teen locks search/score/notifications; becoming adult does not opt in; band changes logged without DOB; under13 removes account. Source suite 202/202. Initial deployment guard observed one 29-second chart lookup timeout for 11d65; independent retry passed 92/92. No claim that age change caused or repaired that transient lookup failure. Friends Lead informed live contract is ready.
Owner: delegated backend coder under bsgen/API Lead. No deployment or browser work.
Bead: `aerobeat-web-assembly-qcko`, claimed by `bsgen-api-age-coder` in the integration ledger. Service and gambit-bsgen have no Beads database; no parallel ledger was initialized.

## Decision and next check

Derrick explicitly approved repeated PUT /v1/me/age through the Coordinator. Preserve profile identity and preferences; reapply teen safety and remove under-13 accounts. Store no submitted birth month/year. Use the existing social items for band-change logs and existing SMS opt-out behavior, not a new audit system.

Next check: service regression suite at the API/domain boundary. Parent owns deployment and disposable-account live E2E.

## Tasks

1. Inspect age, profile, notification and deletion paths — complete.
2. Implement repeated age updates, teen notification locks and band-change social log — complete.
3. Add same-band, adult→teen, teen→adult and adult→under13 regression cases; update README — complete.
4. Run `node scripts/run-tests.js`, commit explicit owned files, push main, hand off live E2E — complete.

## Results

Final source tree: `node scripts/run-tests.js` passed 202/202; `node scripts/check-seams.js` passed seams and published error taxonomy; `git diff --check` passed. Changed README, API age/deletion route, friends and notification domains, three regression test files and this plan. No vendor or frontend changes, so focused vendor tests were not needed. Source-only evidence; no deployment, browser work or installed acceptance is claimed.

## Scope and gates

No frontend changes, DOB retention, new security architecture, deployment, or unrelated refactoring. Nonvisual API change: screenshots N/A. Source tests do not constitute live acceptance. Vendor tests required only if vendor source changes.

## Regression diagnosis (first suite run)

- Observed failure: `friend-activity.test.js:190`, “age can't be re-answered”: `200 !== 400`. All newly added age/notification cases passed.
- Expected behavior: the approved contract now permits repeat answers, including after self-service Friends deletion, without re-enabling Friends.
- Execution path: delete Friends → keep age-only disabled profile → PUT age → setAge preserves existing profile → HTTP 200 → obsolete assertion expects 400.
- Root cause: the old test still encodes the removed one-shot restriction. Inspection of the assertion and returned status confirms this; an HTTP/error-mapping defect is unlikely because 200 is the intended result.
- Previous fixes: none; this is the first run. Unknown: final suite result after updating the contract assertion and extra graph cleanup assertions.
- Minimal reproduction: self-service delete an adult's Friends data, then repeat adult PUT age.
- Proposed verification/fix: expect 200 and assert Friends stays disabled with no new handle/code. Rerun the unchanged full suite plus those corrected assertions. This tests preservation, not just the status.

Problem: obsolete one-shot test expectation. Observed symptom: 200 !== 400. Root cause/evidence: line 190 still forbids approved repeat updates. Failed approaches: none. Corrective action: update expectation and assert deleted identity stays absent. Verification: full service suite. Components: friend-activity test, friends.setAge. Remaining uncertainty: pending suite rerun.

## Live E2E handoff

After deploying the service, use a disposable adult account. Save its handle/code and privacy/notification preferences. Repeat the adult answer and verify identity/preferences unchanged; answer teen and verify search/score locks, SMS off/unavailable and only friend-request email allowed; answer adult again and verify no automatic opt-ins. Finally answer under13 and verify removal, including Cognito sign-in and social profile/keys/graph. Use only derived band metadata in retained evidence, never submitted DOB.
