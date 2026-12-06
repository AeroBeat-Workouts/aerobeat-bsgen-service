# Kai test-mode child-account foundation

## Decision and next acceptance check
C4 assigned Bead **aerobeat-web-assembly-fchaw** at 17:02 ET on December 5. The higher-priority 0.1.4 source slice is complete at service25edec3/AWSf890967/Stripe64852a9 and remains pending a separate paired production GO. Derrick selected k-ID Kai at18:08. Resume this foundation in **source/tests only**. No vendor signup, paid step, real person/provider operation or deployment is authorized.

Next check: integrate the completed eligibility/Kai boundary and pending domain into actual API/auth/athlete storage, then demonstrate pending/refused/expired/revoked deny bootstrap and a current verified parent grant permits only a private child account. Use actual local stores/API and the actual Kai adapter with offline transport until a Kai test account exists. Do not claim an actual provider-test lifecycle without that account.

Owner: Backend2 Task Lead session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Coordinator: session-43415b9f-d800-4133-977e-393b093a76a8. Integration: pico/session-4672642e-3b18-4eaa-b364-1df9269fb221.

## Scope
- Selected under13 account markets: US, CA, GB and the27 EU Member States. Other under13 users remain guests. Residence is explicitly confirmed; locale only suggests it. No worldwide16 fallback or country-based relaxation of applicable protections.
- Source-backed country/provincial eligibility. Keep eligibility separate from under18 privacy defaults and independent teen rights. Do not add IP/GPS/document surveillance.
- Seven-day pending enrollment with only opaque ID, parent contact, declared country, derived eligibility, expiry and notice/policy version. No child athlete/workout history before consent. Refusal/expiry remove contact and links.
- Use Kai's documented test protocol, not a client parentApproved checkbox. No raw ID/card/selfie data. Preserve current binding, scopes and state so a stale callback cannot revive a refused/revoked grant.
- One verified managing parent per child, using normal adult identity and a private relationship; no email-based account merge, paid-parent requirement or second account system. Social scopes remain OFF/unavailable.
- Preserve genuine current-user Cognito checks, stale-token rejection, unconsented-under13 erasure and the newly completed account-data APIs. Production changes and permission replacement require separate C4 GO.
- Parent dashboard/full rights/withdrawal enforcement across sharing is follow-on **4r10b**, not silently counted complete here. No UI work in this slice.

## Checkpoint — December5 18:47 ET
- Worker4fd8a512 completed eligibility620f039 (30 national rows plus Canadian provincial metadata). Canadian under13 can start limited pending VPC even when local capacity metadata is unresolved; that does not grant guardian rights. No teen behavior changes are being wired here.
- Workerbb95a76a completed Kai adaptere25fe80 in the Cognito repo, without changing its existing provider/index. Public documented challenge polling + fresh session retrieval; no invented webhook. Kai20/20 and existing Cognito11/11 pass. Verified provider approver email must equal the already authenticated parent's verified email; only a boolean match is returned. No account lookup/merge by email.
- Parent public pending domain and12 real-local-store cases pass in complete service **409/409** (`/tmp/fchaw-service-public-pending-check.log`, bash-1346 exit0). The guest start follows approved lifecycle lines129–133: collect only parent contact/eligibility before normal parent sign-in. Real email transport is injected; source tests record the direct notice and enforce one reminder, with truthful failure cleanup. Signed parent ownership PLUS fresh attested Kai approver matching is required; no contact-only authorization. Refusal/expiry erase pending contact. Current grant/private bootstrap, parent isolation, identity pinning, revocation and a real in-flight late-result check pass.
- Reused worker5b986aef completed actual protected AthleteStore creation: servicebbb8ef5/AWS889525a pushed, six durable-local +seven SDK-command cases; full service407 and vendor133 passed at that snapshot. Initial child/identity are marked atomically; ordinary/deleting/different links reject. No child email alias or backfill. Parent's409 run uses the actual new store method.
- Worker5ec70da8 is implementing only handler/accounts and focused API tests against the final public-pending/verified-parent contract; registered running at19:09. Parent owns domain, genuine local HTTP proof, docs and actual Lambda composition. No installed API/auth/provider claim yet.
- Before actual child-login provisioning, the approved plan requires Cognito username/alias/required-attribute compatibility. This is not known from the reviewed source; no fake child email or new auth system will be invented. Source verifies supplied genuine identities only. Configuration read/check remains a named integration boundary under the current offline-only direction.
- C4 at18:45 is asking Derrick about a Kai test account. Real provider row remains pending until an authorized configured key exists. Finish offline source work meanwhile. No signup or provider request performed.
- Native tracker keys owned by this session: fchaw-country-eligibility, fchaw-kai-adapter, fchaw-private-bootstrap, fchaw-local-composition, fchaw-provider-test-lifecycle. Existing original/014 rows are unchanged.

## Source owners and tasks
1. Country rules: bounded worker owns new eligibility module, focused tests and source-backed rule documentation in this service repo. No auth/API changes.
2. Kai boundary: bounded worker owns a real adapter/test contract in the existing Cognito repo, using official public documentation and injected offline HTTP tests. No account creation or production credentials. Report any unavailable protocol rather than invent it.
3. Parent: pending enrollment/relationship domain, actual stores, API/auth integration and existing-nightly expiry. Confirm provider details before coupling callback behavior. Prefer existing mechanisms; introduce only state required by the explicit lifecycle acceptance above.
4. Parent: actual populated local HTTP lifecycle and existing auth/privacy regressions; actual composed Lambda build. Record source/local and unavailable real-provider evidence separately.
5. Parent: API/data-retention documentation, owning READMEs, coherent commits/push, upstream verification and C4 milestone handoff.

## References
- Approved parent plan: `/home/derrick/.dsh/projects/aerobeat/aerobeat-web-assembly-lobby-plan/.plans/2026-12-04-under13-accounts-parental-consent.md`, especially build slices, limited pending data and country rules.
- Service: `/home/derrick/.dsh/projects/aerobeat/.under13-retention-service`, current review/under13-retention branch. Product checkpoint25edec3; plan checkpoint7c4505c. Existing node_modules symlink is not to be staged.
- AWS: `/home/derrick/.dsh/projects/aerobeat/.under13-erasure-vendor`, current review/under13-erasure-vendor, checkpointf890967.
- Cognito: `/home/derrick/.dsh/projects/aerobeat/.under13-erasure-cognito`, preserve approved aa5f21c current-user behavior.
- 0.1.4 contract: `docs/account-data.md`; preserve its pinned artifact rather than rebuilding it from later in-progress foundation sources for deployment.

## Acceptance and gates
Use the native acceptance tracker owned by this Task Lead. Add distinct source/local rows for market eligibility, Kai boundary, pending/private bootstrap and actual composition as scope starts. Nonvisual backend screenshots are N/A; actual functional results are required. Actual Kai test-account lifecycle remains an explicit unavailable boundary until an account is provided, not a fabricated pass. No new security framework, generic job system or extra proof gate. Keep existing auth/privacy gates. No lawyer-signoff gate.

ui_fidelity: not_applicable — backend only; Layouts/Integration own approved visual work.

Goal cap: Maximum safe integer; same active Backend2 goal. Update Beads/this plan at genuine milestones. Commit/push intentional completed work; keep the original recording permission hold and follow-up lvzgo separate.
