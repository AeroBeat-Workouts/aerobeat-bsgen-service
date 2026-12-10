# Deliver final audio from the server

Status: IN PROGRESS. C4 approved speed-plan step3 at December10 01:19 ET.
Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb; Coordinator pico/session-43415b9f-d800-4133-977e-393b093a76a8.
Bead: aerobeat-web-assembly-pap66 in the assembly ledger. Existing branch target: review/paired-014-recordings; start18edced.
ui_fidelity: not_applicable; nonvisual audio producer/API change. Integration467 owns receiving-client checks.

## Decision and next check

Bake the existing lead/gain on the server once, using the existing Node renderSong/FFmpeg behavior. Deliver immutable final Ogg Vorbis bytes and a v1 manifest with the final SHA, serverDelivered=true and zero remaining edits. Upgrade existing cached ordinary packages lazily on their normal next request; cover daily and selected flows. Preserve source/raw/default identities, chart timing, selection bindings and access controls. Do not run model jobs or a bulk backfill. Existing audio retention/access rules remain unless C4 approves a change.

Next check: implement a focused real-codec regression proving150ms decoded lead, final SHA and no second edit; inspect how Lambda ships FFmpeg while parent integrates normal pipeline/cache/audio routes.

## Diagnosis before edits

Observed: Integration467 reports ordinary b769 package audioManifest.source.serverDelivered=false, original song.egg and edits={leadSeconds:0.15,gainDb:0}; Quest consequently downloads32MB FFmpeg WASM and encodes locally (~20s Quest2/~10s Quest3).
Expected: ordinary package/audio endpoint already supplies final Ogg with zero client edits and a matching digest.
Execution: generate.runClaimed builds a source-audio manifest and strips the generated song; provider deliverAudio controls the serverDelivered flag. BeatSaver does not set it. cachedOrReconverted immediately returns cached legacy records. Handler/audio reads transient source audio, not rendered final bytes. Node client/renderSong already implements the required lead/gain replay.
Root cause: server output intentionally retains the old client-rebuild model; no final-audio stage or lazy cache migration exists. This is not a WASM download bug.
Alternatives: stale deployment alone cannot explain it because current source explicitly emits source-audio manifests. Codec packaging may prevent Lambda execution; inspect it before release. No fixes attempted for this new objective.
Unknowns: Lambda-compatible codec packaging, existing private-provider audio-route interaction, how final audio bindings affect strict native hashes. Resolve through current source and focused real-codec/package tests.
Minimal reproduction: real ordinary b769 package + audio; inspect serverDelivered/edits and decode bytes. Verification must compare /audio SHA with manifest and demonstrate150ms decoded lead, not just inspect source flags.
Selected safety: audio analysis and charts are already aligned. Preserve the original raw manifest for CPU reconversion/planning; do not shift analysis/cues again when delivery edits become zero. Regenerate only necessary audio/native package bindings and update selected annotation bindings consistently.

## Tasks

1. IN PROGRESS — claim parent Bead, inspect current producer/routes/codec build and checkpoint plan before code.
2. DONE SOURCE — codec helper7fe2f9e + deterministic test542e957, real codec5/5 PASS. Parent renderSong adds bitexact output for concurrent SHA equality.
3. IN PROGRESS — parent integrated public BeatSaver new generation/lazy cache/native final hashes and raw-manifest reconversion. Private library/upload/YouTube contracts remain unchanged. QA Beadbcesy owned by f493188a covers focused owning normal tests; initial frozen suite482PASS/26FAIL:5known clocks,1old delivery-edit expectation, fake-audio fixture failures and5private expectations now preserved by narrowing to the reported public path. No installed claim.
4. IN PROGRESS — actual paired ARM64 ZIP50,134,550B/Node22 import PASS; service613515c/AWSf3fa935 code-only deployed with exact revision/config/worker/LT guards. Source normal515PASS/5knownclockFAIL/520; AWS217/217 (external emulators SKIP); independent QA64/64. Real b769 final5.69MB exceeds Lambda6MiB after base64, so existing signed-file download is reused (<=300s/lease; root/www GET CORS already configured). Superseded-file ordinary takedown fixed, DMCA retain unchanged. First installed751f guard422 exposed system-unzip dependency in Info.dat extraction; nightly dry also reported8affected reads, zero submissions. Immediately restored verifiedhP code (ActiveSuccessful/revision2108878d) and rechecked all12legacy packets/rawSHA, cloudWritesfalse. Parent replaced only Info.dat shell extraction with the existing JS ZIP reader, preserving casing/8MiB/error controls; no-binary-PATH regression plus affected pipeline/selected/delivery34/34PASS. Rebuild/redeploy next, then real SHA/decode/nightly. No model jobs, bulk backfill, worker, LT, IAM, bucket or configuration changes.
5. PENDING — actual real-song package/server audio SHA/decoded150ms lead; selected bindings/admission/normal lazy reuse. Hand467 confirmed format/readiness/live example.
6. PENDING — update README/evidence tracker/Beads, commit/push/readback and land only after actual acceptance.

## Acceptance

Live required rows belong to Backend2: server-final-audio-ordinary, server-final-audio-selected, server-final-audio-lazy-cache. Add them to the native acceptance tracker; preserve all historical rows and their levels. API/audio evidence is nonvisual, screenshot N/A. Client physical-device performance is owned by467 and is not inferred from server checks.

## Boundaries

Source/archive identities and chart timing do not change. Only intended audio delivery fields and their necessary hashes/bindings change. Existing raw charts remain untouched. Protect private upload ownership and paid selected admission. Preserve frozen Cognito/Stripe/worker/LT/default identity/nightly controls and predeploy guard. No extra model analysis, wider backfill or unrelated song-naming/clock-test cleanup.
