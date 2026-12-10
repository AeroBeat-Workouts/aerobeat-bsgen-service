# Deliver final audio from the server

Status: IN PROGRESS. C4 approved speed-plan step3 at December10 01:19 ET.
Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb; Coordinator pico/session-43415b9f-d800-4133-977e-393b093a76a8.
Bead: aerobeat-web-assembly-pap66 in the assembly ledger. Existing branch target: review/paired-014-recordings; start18edced.
ui_fidelity: not_applicable; nonvisual audio producer/API change. Integration467 owns receiving-client checks.

## Decision and next check

Bake the existing lead/gain on the server once, using the existing Node renderSong/FFmpeg behavior. Deliver immutable final Ogg Vorbis bytes and a v1 manifest with the final SHA, serverDelivered=true and zero remaining edits. Upgrade existing cached ordinary packages lazily on their normal next request; cover daily and selected flows. Preserve source/raw/default identities, chart timing, selection bindings and access controls. Do not run model jobs or a bulk backfill. Existing audio retention/access rules remain unless C4 approves a change.

Next check: finish the C4-approved existing `/audio?as=url` browser download flow with Integration467, then close the installed acceptance rows. The live final bytes and decoded lead are already proven; the real browser exposed a redirect-origin failure that this last transport fix must resolve.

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

1. DONE — diagnosed the legacy client rebuild path, claimed parent/helper Beads and checkpointed the approved plan before code.
2. DONE — final Ogg helper and deterministic concurrent bytes; five real-codec tests pass. Packaged ARM64 FFmpeg7/FFprobe4 also encode/probe/decode correctly under QEMU.
3. DONE — public BeatSaver generation and lazy legacy/expired upgrades preserve raw timing, native/selected bindings and private-provider contracts. Superseded-file ordinary takedown is fixed; retained DMCA bytes remain unchanged. Independent64/64 QA passed.
4. DONE — actual50,134,462-byte ARM Lambda built and guarded code-only deployment IozF0eiZlXMFBmu9UjXeWFAllxvCarZeke4jalWVFcs=/b90952a1 completed from service de098f8/AWSf3fa935. Normal source516PASS/5known referral-clock FAIL/521; AWS217/217 (external emulators explicitly unavailable). The first attempt exposed missing Lambda unzip, was immediately rolled back, then fixed with the already-used JS ZIP reader. Empty-PATH and affected tests34/34 pass. Worker, LT64, configuration, IAM and bucket controls are unchanged.
5. IN PROGRESS — installed8ordinary+4selected packets preserve raw bytes and all non-audio fields. Real b769 delivers5,694,704-byte Ogg, final SHA647ff106179a1dcad8ea9c82bcf55a6c668643a4830de84790b7af8f5ac772b8, zero edits and decoded150ms lead (correlation0.999628). Native/selected hashes, repeats/24h and guest403/malformed400 pass. Nightly dry inspects128 with0failures and0submissions. A real www-root browser proved cross-origin302 changes Origin to null and fails existing CORS. C4 approved the existing MyMusic-style `/audio?as=url` flow at02:54; Backend2 adds it and467 changes BeatSaver to a separate no-bearer fetch. No manifest or bucket/CORS changes. Focused ordinary/selected/private/denial tests18/18 pass (73236ba). Final transport build/deploy and actual browser digest check are next.
6. PENDING — hand467 the working live example, update README/native tracker/Beads, push/readback and land only after the actual browser transport passes.

## Acceptance

Live required rows belong to Backend2: server-final-audio-ordinary, server-final-audio-selected, server-final-audio-lazy-cache. Add them to the native acceptance tracker; preserve all historical rows and their levels. API/audio evidence is nonvisual, screenshot N/A. Client physical-device performance is owned by467 and is not inferred from server checks.

## Boundaries

Source/archive identities and chart timing do not change. Only intended audio delivery fields and their necessary hashes/bindings change. Existing raw charts remain untouched. Protect private upload ownership and paid selected admission. Preserve frozen Cognito/Stripe/worker/LT/default identity/nightly controls and predeploy guard. No extra model analysis, wider backfill or unrelated song-naming/clock-test cleanup.
