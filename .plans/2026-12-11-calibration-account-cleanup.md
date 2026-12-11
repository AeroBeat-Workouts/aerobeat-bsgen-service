# Remove obsolete account calibration data

Owner: Backend2, session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Coordinator: pico/session-43415b9f-d800-4133-977e-393b093a76a8. Bead: aerobeat-web-assembly-2nwc5.

## Outcome

The live cleanup removed the only obsolete account calibration attribute. Canonical athlete accounts stayed13→13; `prefs.bodyMetrics` attributes changed1→0. The removed attribute contained one webcam and one XR profile. There were no conflicts, malformed values, NULL markers or deleting accounts. Other preferences on the affected row matched the fresh pre-update read exactly. Fresh independent review576 returned GO with all21 checks passing: exact backup coverage/hash, all13 projected rows preserved except the one target, and zero remaining targets/conflicts.

The exact removed key/value was privately backed up and downloaded byte-for-byte before removal. No identifiers or numeric measurements are included here. No account, identity alias, consent/rights, score, recording/Ghost data, whole preferences map or backend code/config was deleted or changed by this operation.

This is verified point-in-time absence, not a permanent write ban. Existing backend APIs were not changed. An old client could later save calibration again; do not claim otherwise.

## Approval and pause

C4 relayed Derrick's approval for unused backend calibration removal with names/counts first and private backup before deletion. At16:42ET on December11,2026, C4 activated this backend-only work independently of the Daily/client hold. C4 resumed it at17:12 after the restart. Cleanup stayed paused16:53–17:05, with no athlete data accessed before17:18. Plan checkpointe1aa267 was committed/pushed before live data operations; Bead was claimed/synced.

Root467 independently owns SDK e9f5500 intake and real Webcam/Auto proof after current P0 Quest/IWER. Held backend f3/ZIP741/2048MB and live client were not modified. There was no deployment, endpoint retirement, schema change, bucket creation or model/GPU operation.

## Exact scope and actual execution

- Source `src/domain/body-metrics.js` and API handler define the account preference. Production AWS store uses table `aerobeat-athletes`, HASH key `athleteId`, no sort key, `kind=athlete` canonical rows and a native nested preferences map. Identity/email aliases are separate rows. Only `prefs.bodyMetrics` was targeted; ordinary `captureOptOut` and `regionOptOut` remain.
- Read-only worker8fc identified storage/conditions and the whole-preferences writer race. Parent verified source and actual table key. The ordinary preference API's null clear was deliberately not used because it retains an attribute and replaces the entire map.
- Consistent paginated live scan at17:18 found13 canonical athletes and1 calibration map containing both profiles. Zero unexpected preference/target types or deleting candidates. Names/counts and PII-free structural sample went to C4 in message8f96f236 before mutation. Raw values stayed in0700 scratch/0600 files.
- C4 corrected the destination from the shorthand `aerobeat-backup` (404) to the existing bucket `aerobeat-backup-843645575621`, prefix `aerobeat/account-cleanup-20261211/`. No bucket was created. Actual pre-restart metadata check confirmed all four public-access blocks, AES256 default encryption and enabled versioning.
- Exact one-record backup uploaded at17:22:25ET: key `aerobeat/account-cleanup-20261211/body-metrics-20261211T2219Z.json`, version `5p_o5O.8nE_AhWPL3HSCBEnOJw5aJIxH`,2255bytes, SHA256 `efc56d6cf705922fa182812f6cfe47a6d833dfd8fb1b9e52f610b195852f264a`. Download of that exact S3 version matched every byte before removal.
- Native conditional update at17:24 used only `REMOVE prefs.bodyMetrics`, requiring an existing canonical nondeleting athlete and the exact backed-up value. It did not set timestamps or overwrite the row/map. One attempt removed one attribute, with zero conflicts. Fresh target GetItem otherwise matched the pre-update projection. Consistent full canonical scan finished17:24:13 with13 accounts and0 calibration attributes/profiles.

## Evidence and next step

Private operational script: `/tmp/aerobeat-calibration-cleanup-20261211.mjs`. Private artifacts: `/tmp/aerobeat-calibration-cleanup-20261211/` contains inventory summary, exact private before/backup/readback/observations/after data, backup receipt and applied result. Do not copy raw identifiers or measurements to Git, shared Beads or reports. The S3 version is the durable restore source.

The native acceptance tracker in owning Backend2 session is authoritative: `account-calibration-backup` and `account-calibration-cleanup-installed`. It retains every historical row and separate SDK source/built/installed evidence. This nonvisual operation has no screenshot/UI-fidelity requirement. Actual live data evidence is separate from script syntax checks.

Review: `/tmp/aerobeat-calibration-cleanup-20261211/REVIEW.md`, GO/21 checks/exit0. It independently compared all actual private snapshots and backup/readback bytes; it made no cloud calls or mutations. Snapshots cover athleteId/kind/prefs/deleting, not a broader data audit. The narrow write itself supports preservation of unprojected fields. Both required cleanup rows pass in the native tracker.

Cleanup is complete. Close/sync2nwc5 and commit/push this final operational record, then report exact results to C4. Continue the separate lane-rule bug `aerobeat-web-assembly-w4hsi`; no more calibration writes or checks are needed. Existing writers were deliberately not fenced or changed.
