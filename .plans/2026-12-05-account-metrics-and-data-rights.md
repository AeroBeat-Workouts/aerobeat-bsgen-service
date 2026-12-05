# Account measurements and data rights — 0.1.4 backend

## Decision and next check
C4 assigned this slice on December 5 at 17:09 ET, ahead of the child-consent foundation (fchaw). Source and local tests are approved. Production still requires C4's separate GO, paired with the Integration client. The recording rollout remains on its independent permission hold.

**Next:** finish Lambda composition and exercise the actual source tuple locally. Two completed source lanes and the local HTTP profile/routing check are green. C4 additionally approved subscription cancellation and recoverable identity removal at 17:35. The Stripe seam is now complete at 64852a9 with 13/13 offline tests; the deletion-marker implementation is underway.

Owner: Backend2 Task Lead `session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb`. Coordinator: `session-43415b9f-d800-4133-977e-393b093a76a8`. Integration: `pico/session-4672642e-3b18-4eaa-b364-1df9269fb221`. Native calibration: `session-c19cd218-3f85-4a64-bfcb-ac617b1fc6bc`.

Bead: **aerobeat-web-assembly-tyvh3**, in progress. fchaw remains assigned but queued after this slice. Its follow-on parent/child data-rights Bead is 4r10b; this self-account work does not complete that whole scope.

## Approved behavior
1. Existing `PUT /v1/me/prefs` and `GET /v1/me` save and read strict versioned portable calibration measurements. Input mode, device identity, raw tracking frames and room/camera placement stay local. Guests and unconsented under13 players have no durable server measurements.
2. Genuine `GET /v1/me/data` and `DELETE /v1/me` operate on the currently authenticated account, not a client-selected target. Existing `DELETE /v1/friends/me` remains Friends-only.
3. Use actual stores and existing cleanup domains. Preserve other users, shared chart caches and the precise existing legal-retention exceptions. Keep genuine current-user checks and deleted-token rejection.
4. Cancellation stops only this account's AeroBeat subscriptions, without a refund, final invoice or new charge. Required financial records remain. No live provider call is authorized for this source assignment.
5. A failed final identity removal must remain finishable. After application cleanup, retain a minimal deletion marker in the existing athlete row, deny further use/writes, and let the existing nightly task retry. Do not add infrastructure or a job framework. This fixes the concrete failure where Cognito deletion succeeds but athlete deletion fails, leaving personal preferences with no usable credential to retry.

## Final native measurement contract
C19 supplied the actual coordinate contract on December 5 at 17:21. It replaces the provisional flat metre schema entirely; that old shape is rejected.

`bodyMetrics` is `null` to clear everything, or `{schemaVersion:1,profiles:{webcam?:W,xr?:X}}`, at least one profile, at most 8192 UTF-8 JSON bytes. Every nested object has closed keys.

- `W = {version:1,units:'projected_world',shoulderWidthWorldUnits,shoulderToWristWorldUnits:{left,right},padding:{left,right,top,bottom}}`. Width and present arm values are finite positive numbers. Either arm may be null, not both. Padding is finite and nonnegative.
- `X = {version:1,units:'metres',armSpanM,shoulderHeightM,eyeToShoulderM,spanMeasurement}`. Measurements are finite positive numbers; `spanMeasurement` is `both`, `left-derived` or `right-derived`.
- Webcam values are committed projected scene dimensions, not metres or anatomical range of motion. XR values preserve existing native coordinate geometry, including the existing shoulder projection policy; they are not independently measured anatomy. Native code owns capture and safe local reanchoring.
- A prefs update merges supplied source profiles with fresh stored profiles. A webcam update does not erase XR. Null clears both. The response returns the merged `prefs.bodyMetrics`.
- Non-null server saves require a known teen/adult profile under the current exclusion policy. This does not create a consent exception or weaken under13 erasure.

## Source, ownership and checkpoints
Use current branches only:
- Service `/home/derrick/.dsh/projects/aerobeat/.under13-retention-service`, `review/under13-retention`, started at fade9b8.
- AWS `/home/derrick/.dsh/projects/aerobeat/.under13-erasure-vendor`, `review/under13-erasure-vendor`.
- Existing Stripe adapter `/home/derrick/.dsh/projects/aerobeat/aerobeat-vendor-stripe`, its current branch, only the approved cancellation seam.

Ordinary child `77a12f78-b8b2-4fdb-943a-3dcaf8ea1f97` finished the metric validator and now owns the Stripe seam. Child `5b986aef-a5de-4956-b5aa-e6cd3af8e2d7` finished account-data storage/domain work and now owns the minimal identity-removal helper/store methods. Native child-list checks verified both runs. Parent owns API, authentication guards, Lambda/nightly composition and final validation.

Completed source:
- Final strict metric validator/tests: abe016c. Provisional 1108ce8 is superseded, not a compatibility path.
- Real account-data helper/stores/docs: service 6dcf594 and 2f06da5; AWS 85106e2, pushed. Nine populated durable-local cases preserve a second account and cover cleanup failures. Service check 384/384; pinned AWS adapter check 119/119. Emulator suite was explicitly unavailable, not passed.
- Parent local HTTP profile/routing test passed on December 5 at 17:31, along with the final metric tests: `node --test test/body-metrics.test.js test/account-profile-api.test.js`, 2 files passed. It uses actual local athlete storage and synthetic identity/privacy delegates. It proves profile persistence/routing, not full provider erasure or installed behavior.

The dependency symlink and existing ignored synthetic ZIP fixture are test prerequisites, not files to stage. Protect other owners' dirty work.

## Remaining execution
- Finish and test the approved cancellation and minimal identity-removal helpers. Add authentication guards for marked rows. Keep the existing under13 cleanup order unchanged.
- Compose the real account-data helper and finalizer into Lambda. Reuse the existing nightly invocation for pending final identity removals.
- Exercise actual local HTTP with populated cleanup stores, plus a pinned local Node22 Lambda build/import. Run affected authentication/retention and service/vendor checks.
- Update READMEs and the account-data contract, including exact export/delete response shapes, billing behavior and retained limits. Commit/push explicit owned files and verify upstream.
- Hand C4 and Integration the exact source/build tuple and next installed check. Do not install, create accounts or call production/providers without the separate GO.

## Acceptance and limits
Live acceptance belongs to this session's native tracker. Original production rows remain required: `production-retention-installed`, `production-recordings-api`, `production-recordings-runtime`, `production-recordings-form`. Added source/local rows: `014-source-metrics`, `014-source-account-data`, `014-source-delete-recovery`, `014-source-billing-cancel`, `014-local-runtime-composition`. Source checks never count as installed production evidence.

ui_fidelity: not_applicable — backend only; Integration owns the UI.

The data export is JSON plus short-lived links to actual owned private files, not an inline audio archive. Existing private PUT grants can outlive deletion for their existing one-hour lifetime; there is no individual revocation or new second-purge infrastructure in this slice. Previously downloaded data cannot be recalled. Existing copyright, SMS consent and financially applied referral retention must be described narrowly, not used to retain ordinary profiles or measurements.

The separate frozen recording ZIP is not rebuilt or installed for this work. If 0.1.4 is installed first, never later overwrite it with that older recording API ZIP: combine the changed product source under a fresh reviewed rollout tuple and preserve the new profile/privacy behavior. The existing revision guards and separate GO remain mandatory.
