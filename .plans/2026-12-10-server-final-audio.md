# Deliver final audio from the server

Status: COMPLETE — installed December10, 2026. C4 approved speed-plan step3 at01:19ET and the existing JSON URL flow at02:54ET.
Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb.
Coordinator: pico/session-43415b9f-d800-4133-977e-393b093a76a8.
Bead: aerobeat-web-assembly-pap66; helpers2pyrt/xjm80/bcesy in the assembly ledger.
Branch target: review/paired-014-recordings. ui_fidelity: not_applicable; nonvisual API/audio work.

## Outcome

Ordinary BeatSaver packages, daily picks and selected profiles now deliver final Ogg Vorbis. The existing v1 manifest contains the final SHA, serverDelivered=true and zero remaining edits. Existing packages upgrade on their normal next request. No model analysis or bulk backfill was run.

Keep the original raw manifest for planning, reconversion and expired-audio repair. Its original timing is not the zero-edit delivery manifest. Raw archives, analysis, chart/default identities and timing remain unchanged. Only final audio fields and necessary native package/selection hashes change. Private upload, library and YouTube contracts remain unchanged.

## Completed milestones

1. Diagnosed the intentional legacy client-rebuild producer path and checkpointed the approved plan before implementation.
2. Added the final-audio helper and deterministic output. Five real-codec tests cover lead, gain, limiter, source/final SHA, passthrough, idempotence and concurrent equality.
3. Integrated normal generation, lazy cached delivery, expiry repair and selected native bindings. Public eligibility stays before mutating lookup. Ordinary takedown removes superseded same-chart files; retained DMCA files remain untouched.
4. Packaged static ARM64 FFmpeg/FFprobe and licenses inside the existing Lambda ZIP, with process-local PATH. Actual QEMU encode/probe/decode and Node22 entry smoke pass. The first deployment exposed absent system unzip; it was immediately rolled back, then Info.dat extraction was changed to the already-used JS ZIP reader. The empty-PATH regression and34affected tests pass.
5. Guarded code-only deployment and real installed checks pass. The final artifact is50,134,478 bytes,104,691,360 extracted, from service5eba6da/AWSf3fa935. Lambda SHA is khW+fuWeolWExNmcrUhlZuQgjXjiqsckv6YkskIlL18=, revision3d414da1-2889-4ce2-a4b8-2ee217829e87. Configuration, worker and launch template64 are unchanged.
6. Documented the delivered contract and handed the live example to Integration467/C4. Native acceptance owns the results; Git and the owning Beads carry final settlement.

## Actual product checks

Real b769 is5,694,704 bytes of final Ogg Vorbis. Its SHA is647ff106179a1dcad8ea9c82bcf55a6c668643a4830de84790b7af8f5ac772b8. The normal package, downloaded audio and five native package bindings agree. Actual decoded duration changes243.861429→244.011429 seconds. Waveform comparison proves150.000ms lead, correlation0.999628 and silence during the first125ms.

Eight ordinary packets and four genuine selected packets preserve actual raw SHA and the complete bundle after excluding only intended audio delivery fields/hashes. All20selected native packages and20annotation bindings validate. Repeated normal reads preserve the immutable key, expiry and object modification time. Guest selected requests remain403; malformed selections remain400.

The final installed nightly dry check inspected128:83ready,45excluded,0failures,0pending and0queued/submitted. It launched no model work. The last full service suite, before the final transport-only patch, was516PASS/5known referral-clock FAIL/521. AWS was217PASS/0FAIL, with unavailable external emulators explicitly skipped. Independent pipeline QA was64/64; the final affected ordinary/selected/private/denial transport checks were18/18.

## Browser download decision

The real b769 payload exceeds Lambda's6MiB synchronous limit after base64. Reuse the existing private signed-file mechanism, capped at300seconds and the remaining24h audio lease. Plain /audio retains302 for HTTP clients.

A genuine public www-origin browser demonstrated that following API→S3 redirects changes Origin to null and fails existing CORS. C4 approved reusing the My Music-style /audio?as=url response. It returns200{url,expiresIn}, no-store. Fetch that URL separately with no bearer token. The real browser now gets200/audio/ogg/cors without a redirect and computes the exact final SHA. Four paid selected URL downloads also match full byte SHA; their guest requests remain403. No bucket, CORS, role or manifest change was needed.

## Acceptance and evidence

Backend2's native tracker owns server-final-audio-ordinary, server-final-audio-selected and server-final-audio-lazy-cache on the actual installed build. All historical rows, required flags, references and levels are preserved; they are not silently re-attested. Screenshot N/A for these nonvisual functional checks.

Local evidence is under the paired AWS checkout's .tmp/server-final-audio/: before.json and before-*.json, guard-result.json, installed-proof.json, browser-download.json, selected-signed-proof.json, nightly-dry.json and deployed.json. Private signed URLs and tokens are never included in results or shared documents.

## Handoff and remaining scope

Integration467 received the working public b769/audio?as=url example and confirmed consumer source5a66b61c with306tests passing. C4/467 own client publication and R8/headset performance measurements. This backend plan does not claim those results.

No new backend follow-up is required. Existing unrelated referral-clock failures stay in aerobeat-web-assembly-04b6y; the earlier reconversion naming issue remains c3l72. Neither was changed or hidden by this P0. Frozen Cognito, Stripe, worker, launch-template, admission and raw-data boundaries remain intact.
