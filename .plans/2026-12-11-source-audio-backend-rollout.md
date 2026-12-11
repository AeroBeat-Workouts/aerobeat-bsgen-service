# Deploy the source-audio backend

Status: ACTIVE. C4 assigned this bounded rollout on December11 at06:10ET and reported that Derrick's pre-authorized backend work needs no further approval. The completed local candidate is service0410278 / AWS707531d. This plan extends the previous local-only scope to deployment and safe worker compatibility/drain; it does not authorize model/Spark/bulk, media deletion, IAM or credential changes.

## Decision and next check

Use the existing paired builder, current installed-code rollback, worker source archive and revision-guarded Lambda code update. Do not use broad ops/deploy.sh: it can overwrite paired recording configuration. Preserve all live configuration, roles, private upload/YouTube contracts and frozen dependency pins. No new release framework or validation mechanism.

Next: read the actual installed Lambda SHA/revision/configuration and current worker source/leases, capture current rollback bytes privately, then run the existing clean-source paired Node22 build. If current live code differs from the known installed lineage, reconcile before overwriting unrelated work. Publish compatible worker code before the API can launch old code. Drain idle old workers safely; do not kill leased work or generate model work to prove a worker boots.

## Owners and tasks

Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb owns build/deploy/live API checks. Assigned Coordinator is session-43415b9f-d800-4133-977e-393b093a76a8. Integration467 session-4672642e-3b18-4eaa-b364-1df9269fb221 owns subsequent real paired browser/playback E2E. Main Bead m3i4e remains open for broader work. Helper3tj1y owns read-only actual worker inventory/compatibility; parent alone owns live mutations.

1. IN PROGRESS: approved rollout checkpoint, current live code/config and worker inventory.
2. PENDING: clean-source exact candidate build and revision-guarded code-only deploy with actual current rollback.
3. PENDING: worker source compatibility and safe old-worker drain verification.
4. PENDING: actual live ordinary/selected source delivery and private/eligibility guards; no model or enqueue.
5. PENDING: notify467 when live-ready, docs/Beads/native evidence, scoped commits/push/readback and C4 handoff.

## Acceptance and boundaries

- Build actual Node22 Lambda using scripts/build-paired-014.mjs; existing import/auth/preflight smoke must pass. Verify source inputs contain source delivery and omit obsolete final publisher. Assert approved product bytes, allowing only this rollout's documentation successors.
- Download/hash-check the ACTUAL pre-deploy installed ZIP and current worker source archive for rollback. Keep signed URLs, tokens, configuration and private source snapshots out of shared documents and Git.
- Deploy code only under the current RevisionId. Wait for Active/Successful; actual CodeSha256 must match candidate. Compare all configuration, environment and launch-template identity unchanged.
- Verify current worker source resolves the same paired service/AWS/frozen converter, source-only BeatSaver publication and EC2 exclusion of background priority0. Inventory active leases and worker IDs; safe drain cannot interrupt athletes. No actual compute boot/model/Spark run required or authorized.
- Real installed API: existing ready public ordinary/selected package has serverDelivered=false, true Published40/archive64/audio64/full entry and original raw edits/aligned analysis. True changed delivery SHA, native/chart/producer identity preserved. Both /audio forms reject before any old URL/rendition. Existing protected/private/guest/invalid selection guards remain. Only public existing ready artifacts may be lazily upgraded; do not launch new jobs.
- Backend live-ready is not browser/Quest playback acceptance. Notify467 with exact live tuple/endpoint and tested ready song/recipe.467 performs paired E2E independently.
- Nonvisual backend; screenshots not applicable. Native rows owned here: source-audio-rollout-built, source-audio-rollout-installed, source-audio-worker-compatible, source-audio-live-guards. Preserve historical required rows and their evidence levels; do not re-attest stale installed results.

## Existing context

Previous local implementation/results: .plans/2026-12-10-beatsaver-source-audio-contract.md. Runtime48e468e / AWS1d800a5; documentation heads0410278 /707531d. Local101focused+71AWS+7built checks passed; fullJS549pass/5inherited referral failures4kyqg. Optional future-format cover concernl5jtu is nonblocking (current exporters fix cover.jpg). Current worker packaging and selected-profile rollout tools already exist under paired AWS .tmp/selected-profile-release; reuse rather than invent replacements. Timer53 hourly is active until wrap-up. Native goal reopen requested from C4.
