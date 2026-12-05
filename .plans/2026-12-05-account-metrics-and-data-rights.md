# Account body measurements and data rights — 0.1.4 backend

## Current decision and next check
C4 assigned this work on December 5 at 17:09 ET. It takes priority over the child-consent foundation (fchaw). Implement and test source only. Production installation requires C4's separate GO and coordination with the Integration client. The existing recording rollout remains on its independent permission hold.

Owner: Backend2 Task Lead session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Coordinator: session-43415b9f-d800-4133-977e-393b093a76a8. Integration: pico/session-4672642e-3b18-4eaa-b364-1df9269fb221. Assigned Bead: to be recorded after creation.

Next passing check: the real service API accepts validated body measurements for the authenticated account, returns them on a subsequent profile read, exports them with owned account data, and deletes that account's application data and authentication identities without touching another account.

## Approved outcome
1. Extend existing PUT /v1/me/prefs and GET /v1/me for a small versioned bodyMetrics object. Persist height, reach and shoulder width with explicit units. Input mode remains device-local. Reject unknown metric fields, non-finite/non-positive measurements and unsupported versions; do not store raw camera data, tracking frames or device identifiers.
2. Add a genuine authenticated account export and account-delete API. Reuse existing account/under13 erasure domains and actual owning stores. DELETE /v1/friends/me remains Friends-only and must never be relabeled full-account deletion.
3. Preserve genuine Cognito live-user/stale-token checks, authentication identity binding, under13 erasure and other accounts' data. Guests have no server profile; unconsented under13 play remains device-only.
4. Coordinate the exact API contract with Integration before client hookup. Do not claim remote persistence, export or deletion from a local-only fixture.

Proposed endpoints for Integration: GET /v1/me/data for JSON export; DELETE /v1/me for authenticated self-deletion. Confirm final response shapes in this plan after implementation. Existing GET /v1/me remains the profile read.

## Source ownership and checkpoint
Service worktree: /home/derrick/.dsh/projects/aerobeat/.under13-retention-service, current branch review/under13-retention. Started clean at fade9b8. Vendor worktree: /home/derrick/.dsh/projects/aerobeat/.under13-erasure-vendor, current branch review/under13-erasure-vendor, started clean. Keep existing branches and protect foreign files. The separate recording candidate ZIP is immutable and is not rebuilt or installed for this work.

## Execution
- Record the assigned Bead and checkpoint this plan before product changes.
- Delegate body-metric validation/tests and account privacy storage/domain implementation as separate ordinary worker lanes. Parent owns API/composition integration and final review.
- Check actual store interfaces and enumerate owned application data and the existing narrow legal-retention exceptions. Reuse erasure functions; do not create an unrelated policy engine or archive service.
- Add focused source/local API tests: cross-device profile roundtrip, invalid metrics, unauthenticated denial, export isolation, populated full deletion, other-account preservation, stale/deleted credential denial, and actual failures/retry behavior relevant to the existing stores.
- Run relevant existing authentication/retention regressions and the affected service checks. Distinguish local/source evidence from a real provider or installed result.
- Update affected service/vendor READMEs and this contract. Commit/push explicit owned files, verify upstream, hand off exact source pins and remaining deployment requirements to C4 and Integration.

## Acceptance and limits
Use this session's native acceptance tracker for live row status, evidence and percentages. Existing production A/B rows remain required and are not silently downgraded by this added source assignment. New source checks must not count as installed production acceptance.

ui_fidelity: not_applicable — backend-only; Integration owns the native UI.

No production API calls, accounts, provider signup, paid action, IAM change or deployment are authorized by this plan. The follow-on fchaw selected-market/Kai TEST-only foundation resumes after this 0.1.4 work. Its parent export/delete/withdraw follow-on is 4r10b; this task does not claim that whole child-account scope is finished.
