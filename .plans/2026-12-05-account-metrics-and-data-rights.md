# Account measurements and data rights — 0.1.4 backend

## Decision and next check
**Source/local work is complete and ready for paired integration.** C4 assigned this slice at 17:09 ET on December 5 and approved bounded subscription cancellation and deletion recovery at 17:35. All approved source, local HTTP and actual Node22 build checks pass. Nothing was installed and no live provider/account operation was performed.

**Next:** C4 and Integration select the paired release and give the separate production GO. Until then, Backend2 resumes its already-assigned fchaw foundation in Kai test mode only. C4 confirmed Derrick selected Kai at 18:08; account signup or any paid step returns to C4 first. The recording release remains on its separate permission hold.

Owner: Backend2 Task Lead `session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb`. Coordinator: `session-43415b9f-d800-4133-977e-393b093a76a8`. Integration: `pico/session-4672642e-3b18-4eaa-b364-1df9269fb221`. Native calibration: `session-c19cd218-3f85-4a64-bfcb-ac617b1fc6bc`.

Bead **aerobeat-web-assembly-tyvh3** is closed for this completed source/local slice, not production installation. fchaw is the next assigned foundation; 4r10b remains its separate parent/child data-rights follow-on. Self-account APIs do not complete parent/child rights.

## Approved outcome delivered
- Existing profile preference APIs persist strict, portable native webcam/XR calibration. Input mode, device IDs, raw frames and room/camera placement stay local. Unknown/under13 profiles cannot save server measurements under the current exclusion policy.
- Genuine authenticated self-account export and removal use actual owned stores and cleanup domains. Friends-only reset is unchanged. Other users and the narrow existing legal-retention classes are preserved.
- The existing Stripe adapter cancels only unambiguously owned subscriptions matching the configured AeroBeat plan. It does not create a customer, refund, prorate, invoice or charge, or cancel another product. Errors prevent false completed deletion.
- After application cleanup/cancellation, final identity removal uses a minimal marker in the existing athlete row. Marked credentials and updates are denied. The existing nightly retries failed final removal. The original under13 cleanup order remains intact; no new infrastructure was added.

## Exact source pins and ownership
- Service product: **25edec39c5bf3a2a3506caf90504d713ffbdf2c2**, pushed `review/under13-retention`, `/home/derrick/.dsh/projects/aerobeat/.under13-retention-service`.
- AWS composition/stores: **f890967446a1f4e41f8ee7e2bd98d66b15834bce**, pushed `review/under13-erasure-vendor`, `/home/derrick/.dsh/projects/aerobeat/.under13-erasure-vendor`.
- Stripe: **64852a91823abf8bab8cea220f6001a80730008d**, pushed current `main`, `/home/derrick/.dsh/projects/aerobeat/aerobeat-vendor-stripe`.
- Existing current-user Cognito provider: **aa5f21c190624b4ea1712026a459337d45a6557b**, `/home/derrick/.dsh/projects/aerobeat/.under13-erasure-cognito`.

Both ordinary workers completed and stopped edits. Worker `77a12f78-b8b2-4fdb-943a-3dcaf8ea1f97` supplied the native validator then Stripe cancellation. Worker `5b986aef-a5de-4956-b5aa-e6cd3af8e2d7` supplied real privacy stores/domain and minimal retry helper/store methods. Parent integrated API, auth guards, Lambda/nightly, documentation and genuine local HTTP. Intermediate checkpoints include abe016c (final native schema replacing provisional 1108ce8), 2f06da5/85106e2 (privacy), 72c417a (tested API), a0cd7f3/b9bac85 (retry stores). Do not use the provisional flat schema.

## Contract for Integration
The normative contract and limits are in `docs/account-data.md`.
- `GET /v1/me`: read `prefs.bodyMetrics`.
- `PUT /v1/me/prefs {bodyMetrics:patch|null}`: returns `200 {prefs:{bodyMetrics:mergedOrNull}}`, not top-level metrics. Other unchanged preferences need not be echoed. Webcam and XR profiles merge; null clears both.
- Metrics envelope: `{schemaVersion:1,profiles:{webcam?:W,xr?:X}}`, closed native objects, at least one profile, at most 8192 UTF-8 JSON bytes. Native XR additionally requires finite `shoulderHeightM+eyeToShoulderM`. These are portable native geometry, not independently measured anatomy or literal full body height.
- `GET /v1/me/data`: version-1 owned-data JSON plus actual private-file manifest/downloads. Links last one hour; audio is not embedded in a single offline archive.
- `DELETE /v1/me`: `200 {deleted:true,retention:{...}}` when finished. `202 {deleted:false,deletionPending:true}` means application cleanup finished but final identity closure awaits automatic retry. Sign out on either; do not label 202 fully closed. Earlier failure is an error and can be retried with the current credential, but prior cleanup is not rolled back.
- Anonymous/deleted/marked/admin-token data requests receive 401. Signed-in real athletes can exercise these rights despite copyright termination, without bypassing genuine current-user checks or regaining ordinary service access. Responses are private/no-store. `DELETE /v1/friends/me` remains Friends-only.

## Actual validation
- Final service `npm run check`: **391/391 cases**, including existing auth/under13 checks, nine populated privacy cases and seven finalizer cases.
- Focused `node --test test/body-metrics.test.js test/account-profile-api.test.js test/account-data-http.test.js`: **three files pass, zero failures**. Actual loopback HTTP and durable stores demonstrate native metric roundtrip, source merge/null/age/invalid-input behavior, private capture/audio downloads, real owned cleanup, pending closure after a post-identity row fault, denied original credentials, retry completion and another account preserved. Stripe uses the actual adapter with an offline injected transport. No installed claim.
- Pinned AWS suite: **126/126**, including actual paginated/conditional SDK command construction, alias ownership, atomic marker/update guards and existing identity regressions. Emulators explicitly **SKIP**; no emulator success is claimed.
- Stripe `npm test`: **13/13**, including six cancellation cases. No provider calls or credentials.
- Actual Node22 Lambda bundle/import/composition: **PASS**, including OPTIONS204 and self-data anonymous/admin401. Artifact `../.under13-erasure-vendor/dist/account-data-014/index.mjs`; local runner `.tmp/build-account-data-014.mjs` in that vendor worktree. Metafile: 678 inputs, 43 approved service, one approved Cognito and one Stripe; required new domains present, stale canonical service/Cognito excluded. No live configuration or deployment changed.

The local dependency symlink and existing ignored synthetic ZIP fixture are prerequisites, not files to stage. All product changes are pushed; this plan checkpoint is separate from the product pin above.

## Acceptance and deployment boundary
Live acceptance is in this session's native tracker, not a second plan matrix. Original required production rows remain `production-retention-installed`, `production-recordings-api`, `production-recordings-runtime`, `production-recordings-form`. Added source/local rows are `014-source-metrics`, `014-source-account-data`, `014-source-delete-recovery`, `014-source-billing-cancel`, `014-local-runtime-composition`. Source/local results never satisfy installed rows.

ui_fidelity: not_applicable — backend only; Integration owns UI.

After a separate paired GO, use the exact reviewed candidate and a fresh live revision/configuration check. Run owned real profile roundtrip, export/download/delete, second-account preservation and deleted-token checks with Integration. Installed IAM/provider behavior is not established by this source work. Do not create paid/provider accounts, alter IAM or deploy preemptively.

The separate frozen recording ZIP was not changed. If 0.1.4 installs first, that old ZIP must never overwrite it. Follow-up **aerobeat-web-assembly-lvzgo**, assigned to Backend2, records that later recording candidate must preserve these APIs and include recording data in full-account rights; the shared analysis-cost ledger remains retained. It is not a blocker to this completed 0.1.4 source slice. Preserve existing revision guards, permission boundaries and the separate GO.

## Retained limits
Legal copyright evidence/quarantine, existing five-year SMS proof and financially applied referral/provider records remain narrowly documented. They do not justify retaining ordinary profiles, metrics, exercise history, captures or music. Previously issued PUT grants may recreate bytes during their existing one-hour lifetime; there is no individual revocation or new second purge. Other already-running device requests can race cleanup. Previously downloaded data cannot be recalled. Do not promise instant global recall.

## Resolved local diagnoses
- New HTTP cancellation assertion initially observed `false !== true`: API cleanup reached the finalizer, but the fixture omitted Stripe's complete `items.has_more:false` collection flag. Exact source filter correctly skipped an incomplete list. Owner/price matched, so those alternatives were excluded; no earlier fix was attempted. Corrected only the fixture, retained the safety check, then all three focused files passed with an actual DELETE transport assertion. Live provider behavior remains intentionally untested.
- Final full suite initially gave 390/391 because the retention test still expected the old text 'not subscription cancellation'. The approved adapter and real-helper HTTP cancellation already passed. Corrected that stale text assertion to preserve payment/referral evidence and other products. The same suite then passed 391/391. No product cancellation rule was weakened.
