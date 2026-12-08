# Deploy bounded nightly backfill and internal alerts

Status: ACTIVE. C4 GO December7,20:48; previous cache/guest repairs are complete. Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb owns deployment; report only to C4 session-43415b9f-d800-4133-977e-393b093a76a8. Deployment Bead aerobeat-web-assembly-yco6f; source implementation2yuve/bsgen6364. ui_fidelity: not_applicable (private API/worker operations).

## Approved scope
Selectively apply servicecef69262 to the current paired service, retaining the completed37f60a6 runtime ancestry and later documentation. Exclude7e83/main/Kai. Integrate the nightly vendor snapshot5cfd9017, including its5314968 prerequisite, without unrelated canonical changes. Bundle the patched service into BOTH existing API and private SES receipt receiver. Preserve recordings/account behavior.

Roll the existing EC2 worker template/runtime to MIN_PRIORITY0, retaining priority-one athlete ordering and ten-minute idle termination. Preserve actual generator/converter pins. Set API nightly timeout240s. The ONLY new setting is boolean notify.opsNightly.email.enabled=true, fixed support recipient. Never enable global email/SMS/DMCA flags or flush the legacy queue. No new provider, sender endpoint, worker service or database.

## Execution
1. DONE: actual API2YE2/c790 and SESZUm+/31f7 ZIPs downloaded/SHA-verified; launch template63/userdata and worker-code SHAec4e6645 rollback retained privately. Global email/SMS false, DMCA true, ops false; postal configured. No active workers. Existing flags remain unchanged.
2. DONE: service9200f22 selectively integrates cef69262; AWSe2f9e44 selectively integrates the four nightly commits through5cfd9017. Required service check+notify20+recording11 and AWS206 pass. Actual API691-input Node22 build passed; same paired-source SES build passed. Cognito/Stripe pins unchanged.
3. DONE initial deployment: unchanged guard all8PASS20:59. API LDNF5jVRLkjJcyz2IZpXR0hPNNE/tSF//XvUiv6o1Fg= revision386d273b-72b3-4cf3-8d4b-7c2974647995; private SES704oMzo6jaRNx84eeK6bI85C7OaKQmB9yHEuampNIGE= revision3e341ccb-5fdd-4265-80a7-813a6a2fc44f. Template64/MIN0, API240s and matching worker fingerprints set; unrelated configuration unchanged. Staged worker archivec246a09f includes exact converterc3aa161.
4. IN PROGRESS: installed dry returned200/zero submissions, but exposed missing optional songinfo-cache eligibility bug for all8daily songs. Fresh provider15c6 is available/non-NSFW; cached info isnull. Bsgen owns a bounded readonly fallback source fix; intake/redeploy/dry rerun next. Existing anonymous4daily200 plus auth/recordings401/OPTIONS204 remain good. One priority-zero package proof is pending; do not fake a cache miss or invoke a broader writing batch.

   Real alert DONE: only new ops flag enabled via admin PUT; all other API settings compared unchanged. Exactlyone email, SMS0, selecting only fresh notification4a9d67de-0b5c-4be1-97ea-52b875cccda6. Private SES Delivery02:12:52.314Z matched accepted messageId010001a2536cd677-87eb51ac-f2cd-4b5e-bbb8-73c478414e3e-000000. This proves recipient mail-server acceptance, not inbox placement. No old queue was read/delivered, especially existing-enabled DMCA mail. Do not resend this proof.
5. PENDING: post-deploy guard, normal daily/guest/auth/recordings smoke, idle shutdown observation, source/Bead/native evidence/push and final C4 report. Roll back on regression.

## Acceptance ownership
The sole nightly native acceptance matrix is owned by bsgen session6364dc40-67fe-4170-9abf-f676429d7b6c. Backend2 supplies installed evidence for nightly-default-readiness-installed, nightly-priorityzero-package-installed and nightly-internal-ops-alert-installed. No duplicate nightly matrix is created. Backend2's historical API/recording/Kai rows retain their own build references.

## Worker source mismatch diagnosis (21:04)
Observed: the downloaded production worker archive hashes its actual converter source as c18e8ddb608e, while API/catalog identity is105a65b55f8c. Both the archive and current canonical converter have c18, so this is source drift, not an archive-copy or hash-method error. Execution is worker boot→download source→converterSourceHash→use configured cache label; the old worker logs rather than rejects this drift. No earlier correction was attempted.

Expected: this approved rollout must actually match API model/converter identity. Changing the API label would invalidate the restored daily cache, so it is not the suitable fix. Read-only historical Git hashing found exact converter commit c3aa161040359be9fac77dee34a5ceaf3e83f4f2 (package0.1.0,19 source files, full hash105a65b55f8c086fad06461ba129998e441a2af7f7570794fe85491a9afd7b77). The alternate earlier34f56e6 has identical source; choose laterc3aa161 with current licensing. Unknown: extent of past mislabeled packages; no cache deletion/audit is included here.

Correction: stage that exact historical converter tree alongside the two selected paired source trees, leaving all canonical checkouts untouched. Verify actual staged source hash equals the unchanged API pin, then publish through the existing worker-code object. Installed priority-zero generation and package readback are the next verification. Actual queue preflight has zero queued/leased jobs at every priority, so the one proof cannot accidentally drain an old batch.

## Inputs
Owning runbook: aerobeat-vendor-aws/ops/NIGHTLY-BACKFILL-RUNBOOK.md. Final servicecef69262317da049f2fff84f747857a91b0af9aa; vendor5cfd901739eea99b52df59ba3b4c7c4249543a3c. Current known API2YE2/c790, builtservice37f60a6; fresh actual configuration/revision is required before every mutation. Immediate prior ZIPs and private config snapshots stay uncommitted under AWS .tmp/nightly-release. No secret values in plans, messages or Beads.
