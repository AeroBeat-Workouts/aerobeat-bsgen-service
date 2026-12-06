# Parent and child data rights — source/local

Status: in progress. Bead: **aerobeat-web-assembly-4r10b**.
Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb.
Coordinator: session-43415b9f-d800-4133-977e-393b093a76a8.

## Decision and next check
C4 assigned this slice December5 at19:53 ET: parent review/export/delete/withdraw,
finite proof retention and full resumable cleanup. Source and local only. The real
Kai test still waits for Derrick's authorized key. No signup, provider/cloud account,
IAM or production action. Continue the existing branches and ordinary auth system.

Next passing check: authenticated parent A can export its populated child's actual
inventory/files; parent B and an unverified/device-only parent cannot. Withdrawal
denies both child tokens before cleanup, and existing nightly retry finishes after
a forced store/identity failure without the deleted child's bearer.

## Baseline and references
- Source checkpoints: servicee5f24db, AWSf9f6606, Cognitoe25fe80, Stripe64852a9.
  Service423/423, pinned AWS134/134, genuine local signed HTTP and actual Lambda
  build passed. The original014 artifact is frozen; never rebuild it from this HEAD.
- Existing service `docs/child-consent.md`, `docs/account-data.md`, actual
  `src/domain/child-consent.js`, `account-data.js`, `account-removal.js`.
- Approved master: lobby-plan `.plans/2026-12-04-under13-accounts-parental-consent.md`,
  sections3–5 and implementation slice4r10b. Use its proposed12-month inactivity
  notice plus30-day opportunity, seven-day pending limit, and actual one-hour
  private file grants rather than build an archive system.

## Smallest implementation
1. Reuse the existing consent relationship and current verified normal parent login.
   Parent rights require the pinned parent ID, not email lookup or child bearer.
   Allow lawful review/deletion after consent withdrawal; do not require fresh
   child gameplay authorization merely to finish a rights request.
2. Delegate narrowly scoped account-data family inventory/removal hooks and the
   actual Kai erasure contract, while Parent owns consent lifecycle/API/composition.
   Preserve ordinary014 behavior when no child relationship exists.
3. Use existing consent/child rows as retry state and existing nightly processing.
   Stop access first, then run the actual comprehensive account-data removal and
   identity finalizer. Cover child self-delete, parent deletion and a late first
   bootstrap after withdrawal. Never erase the only retry/ownership reference
   before downstream cleanup succeeds. No generic queue/event framework.
4. Minimize proof while deletion is pending; remove contact/hosted links promptly.
   Keep only proof needed for active consent or outstanding cleanup, then delete
   it on completion rather than invent an indefinite legal archive. Document
   the finite inactivity disposal and real failure/backup/provider limitations.
5. Test actual populated local stores and private files via real HTTP and existing
   factories; repeat relevant suites and actual Lambda build, not cloud mocks
   presented as installed evidence. Fix observed suffix/key aliasing in enrollment
   IDs with ordinary input validation; public pending IDs cannot target private rows.
6. Update READMEs/contracts, exact results, Bead and pushed branches. Report source
   completion and actual remaining provider/login integration boundaries to C4.

## Scope and existing gates
No social/room/voice/ghost sharing is enabled: existing child guards remain OFF.
No new parent-per-contact list, raw identity dossier, child email, or auth system.
Registration58h7y still owns actual no-child-email Cognito compatibility and private
age-transition metadata/integration; do not imply blanket rights over independent
teens. Existing SMS/financial/copyright lawful retention remains disclosed, not
silently purged. No new lawyer-signoff or hypothetical hardening gate.

## Acceptance ownership
Native acceptance tracker belongs to the owner session. Add required functional
rows `4r10b-parent-review-export`, `4r10b-delete-withdraw`,
`4r10b-proof-retention`, `4r10b-local-composition`; screenshot N/A for nonvisual API.
Keep all existing original/fchaw/014 rows and actual provider pending status.

ui_fidelity: not_applicable — backend APIs only; Integration owns parent screens.
Goal cap: Maximum safe integer; same active Backend2 goal.

## Work state
- Plan/checkpoint complete; source implementation starting.
- Delegate IDs and source results will be recorded at real milestones.
