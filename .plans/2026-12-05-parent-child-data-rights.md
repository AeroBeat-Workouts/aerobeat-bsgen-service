# Parent and child data rights — source/local

Status: approved source/local slice complete. Broader Bead **aerobeat-web-assembly-4r10b** remains open for its actual-provider dependency and later release/integration; no installed child-rights claim.
Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb.
Coordinator: session-43415b9f-d800-4133-977e-393b093a76a8.

## Decision and next check
C4 assigned this slice December5 at19:53 ET: parent review/export/delete/withdraw,
finite proof retention and full resumable cleanup. This slice stays source/local.
A Kai TEST key is now authorized for the later neutral manager/claim-flow work;
this slice makes no provider call. No signup, provider/cloud account, IAM or
production action. Continue the existing branches and ordinary auth system.

Resumed22:18 ET after Backend2 completed the paired production API release. Form
owns its remaining browser checks. Current production1wSV stays untouched here.
The authorized Kai TEST key is now available for the later manager/claim-flow slice;
this parent-rights work still performs only source/local tests, never provider calls.

Completed: parent A can review/export/delete its populated child while B, a device
identity and unverified users cannot. Withdrawal denies both child tokens before
cleanup. Existing nightly processing finishes failed cleanup and orphan/late-bootstrap
cases. Tests cover the365-day inactivity notice plus30-day disposal, seven-day pending
expiry and removal of completed personal proof. No new proof framework was added.
The preserved dirty baseline was checkpointed at
refs/checkpoints/parent-rights-before-resume-20261205 (3431f522) and passed434/434.
The focused source pass d53c361 then passed449/449. Actual signed HTTP/private files,
full AWS regressions and the actual Node22 Lambda build passed as recorded below.
Next owned work is the separate Kai claim plan, not another parent-rights code pass.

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

## Completed source/local results
- All six owned child tasks4r10b.1–.6 are closed. Source d53c361 plus plan9ddfd8d
  passed449/449; source log /tmp/parent-rights-coder-final.log.
- Final independent QA pinned service9ddfd8d/AWSb3438cf/Cognito3283a911/Stripe64852a9.
  The actual signed-HTTP test passed: four usable private grants/76 bytes, populated
  export, A/B isolation, both JWT/device tokens denied inside the first blob deletion,
  actual local data and identity removal, and provider503→202→nightly completion
  without the deleted child's bearer. Log /tmp/4r10b-final-http.log.
- AWS136/136 passed; unreachable emulators were explicitly skipped, not called live
  AWS proof. Log /tmp/4r10b-final-aws.log. Actual Nodev22.22.3 build/import/syntax
  passed681 inputs, OPTIONS204, four self/admin-data401 checks and no-key Kai502.
  Artifact SHA256 d818bc6fd4ba3f3cfac58201cf80b836a5b17f9d1b602ff21eef0df835d56e2d;
  log /tmp/4r10b-final-build.log. It was not deployed.
- Subsequent authorized Kai claim migration preserves all449 original cases and
  expands source coverage to477/477 at3b52bcf. Its final source/local composition
  also passes136 AWS cases and the same populated HTTP flow; details live in the
  separate Kai plan. C4 explicitly replaced supplier-email comparison with official
  server claim plus genuine verified-parent enrollment ownership. Pinned parent-ID
  rights, immediate withdrawal and full resumable cleanup remain unchanged.
- The umbrella is not force-closed across its open actual-provider dependency.
  Live child sharing remains disabled. Registration58h7y owns client screens and
  actual no-child-email provisioning. Keep this source completion record available
  for C4's eventual combined release; production1wSV remains unchanged.
