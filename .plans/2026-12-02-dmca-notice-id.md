# Identify the copyright notice in athlete messages

Status: source complete and tested; ready for0.1.3 integration, not deployed. Owner: DMCA Task Lead. Bead aerobeat-web-assembly-vbch. Parent execution plan: `aerobeat-web-assembly/.plans/2026-12-02-dmca-notice-reader.md` on dmca-notice-reader, approved by Coordinator for0.1.3 after frozen0.1.2 c827141. This isolated backend branch dmca-notice-id starts at3af17e0. No deployment.

## Exact Observed Failure

The new-notice body in `src/domain/dmca.js:180` contains claimant and counter-notice instructions but no legal notice ID. The holder body at255 also omits the ID. This is direct source evidence, separate from the proven frontend truncation defect. The approved reader outcome explicitly requires claimant, notice ID and counter-notice steps.

## Expected Behavior

The full removal message identifies the existing notice. Uploader preview, inbox and held email use the same body. Shared recipients see the same notice ID and claimant, without gaining an uploader's strike or counter-notice authority.

## Execution Path

Admin receives notice → stored n.id → plan(n) builds uploader preview → action(id) loads n → uploaderMessage builds text → notifyInbox and notify.transactional save the same text. Holders use a separate inline body. No new API route is needed.

## Most Likely Root Cause

uploaderMessage receives title/claimant/strike counts, not n.id. Its callers discard the available ID. The holder template also never interpolates n.id.

## Alternative Hypotheses

1. Frontend clipping is a separate demonstrated bug but cannot display an ID absent from source.
2. Transport loss is contradicted by identical message text before persistence.
3. A missing lookup is unnecessary: action and preview already have the notice record.

## Why Previous Fixes Failed

None attempted for this omitted field. The completed release0.1.2 explicitly deferred the full-reader outcome.

## Unknowns

The new frontend's real wrapped/page output is pending its worker and remote built-browser QA. No deployed ID-content result is claimed here. Existing inbox bodies will not be rewritten by this patch.

## Minimal Reproduction

Create a synthetic upload notice, preview, action, then read uploader/holder inboxes and the held uploader email. The existing messages omit the supplied notice ID.

## Proposed Verification

Extend the existing upload lifecycle test to require n-up in preview, uploader inbox/email and holder body, claimant in both inboxes, and the existing counter-help anchor. Run the unchanged full backend suite and syntax check. Before the patch the ID assertions fail; source inspection already distinguishes omission from frontend clipping.

## Recommended Fix

Pass existing n.id to the existing uploader string builder, append a Notice ID sentence, and identify notice/claimant plus existing help in the holder string. Keep endpoints, permissions, strike counts, notification lifecycle, and email-hold behavior unchanged. Update the existing README's message description. Parent owns the UI integration and remote flat/VR checks; Coordinator owns publication.

## Debugging Record

Problem: notice ID missing from removal notification.
Observed symptom: uploaderMessage and holder template contain no id.
Root cause: existing record id is not passed/rendered into the strings.
Evidence: dmca.js171,178–180,250–255 on3af17e0.
Failed approaches: none.
Corrective action: interpolate existing ID in existing messages and preview.
Verification test: upload lifecycle covers preview, inbox, held email and shared recipient.
Related files/components: src/domain/dmca.js; test/dmca.test.js; README.md.
Remaining uncertainty: remote new-reader proof belongs to the parent plan; no deployment authorized.

## Results

Implemented the existing notice ID in uploader and shared-recipient bodies, with the same holder preview and delivery template. Uploader inbox/held email share the same text. Added focused assertions for both previews, both recipient types, held emails, counter-help anchor, no exposed claimant contact and no holder strike count. `node --check` passed for both JS files. Full `npm test`: **228 passing,0 failing**; log `.dmca-run/reader-api-test.log` in the project root. Fresh worktree setup initially lacked fflate/node_modules and the ignored synthetic `test/fixtures/bsgen-two-diff.zip`; installed normal dependencies and copied that existing canonical fixture into the new owned test directory, then all checks passed. No production state, schema, access controls or deployment changed. Parent's built-reader QA remains separate.
