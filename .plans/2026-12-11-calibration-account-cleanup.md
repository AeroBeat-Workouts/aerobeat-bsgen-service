# Remove obsolete account calibration data

Owner: Backend2, session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Coordinator: pico/session-43415b9f-d800-4133-977e-393b093a76a8. Bead: aerobeat-web-assembly-2nwc5.

## Approval and boundary

C4 relayed Derrick's approval for unused backend athlete calibration removal, with read/backup first. At16:42ET on December11,2026, C4 explicitly activated this backend-only cleanup independently of the client/Daily hold. This supersedes the earlier wait-until-Daily sequencing in the SDK/Flow plans. Root467 still owns SDK e9f5500 intake and installed Webcam/Auto proof after its current P0 Quest/IWER checks.

Do not deploy code or change the held backend f3/ZIP741/2048MB. Remove only unused account calibration attributes or dedicated records proven by source/storage inspection. Preserve identity, age/consent/rights, scores, ordinary preferences, recording/Ghost calibration payloads and every unrelated value. Do not broaden this into account deletion, endpoint retirement or schema migration.

**Pause all cleanup16:53–17:05ET for the Pico DSH restart.** Reminder61 fires16:52. Start no live operation that could extend into the window. Prefer finishing read-only inventory/backup before the window and deleting only after17:05. Check time before live calls. No background deletion process may span the restart.

## Current state

Separate Bead created; claim/checkpoint next. Source `src/domain/body-metrics.js` defines the account preference `bodyMetrics` with per-mode webcam/XR profiles; handler stores it under athlete `prefs`. Storage shape and exact table/key are being verified read-only. No athlete data has been accessed or changed yet.

One ordinary worker8fc is identifying source/storage fields and narrow existing update machinery only. It has no AWS/data/file-write scope. Parent owns live inventory, private backup, cleanup and reporting.

## Execution

1. Claim the Bead and commit this checkpoint before consequential operations. Confirm exact source fields, live table/key/storage encoding and existing account update behavior. No speculative field removal.
2. Read only the needed account records/attributes. Keep identifiers and raw values private. Report exact attribute names, counts and a PII-free structural sample to C4 before deletion.
3. Back up the exact keys and values to be removed privately in S3 bucket `aerobeat-backup`. Retain a private local copy only as needed. Verify successful upload and content identity before deletion. No secrets/identifiers/biometric values in Git, shared plans or reports.
4. After restart17:05, remove only approved attributes using narrow conditional updates. For serialized documents, compare-and-swap the original value and preserve all other parsed fields. Skip/re-inventory concurrent changes rather than overwrite them. Do not delete whole account rows.
5. Verify before/after counts and unrelated data preservation. Report any skipped/remaining records honestly. Update Bead/plan and commit/push durable source or operational documentation. Source/script checks and real data-operation evidence remain separate.

## Evidence

The native Backend2 acceptance tracker is authoritative; add cleanup inventory/backup and applied-result functional rows once exact storage scope is known. Do not duplicate a live matrix here. No new UI, visual design or screenshot gate is required for this nonvisual data operation. No live result, backup or deletion is claimed yet.
