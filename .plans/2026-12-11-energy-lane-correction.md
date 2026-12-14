# Restore energy-driven lane changes

Owner: Backend2, session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Coordinator: pico/session-bb753827-0df8-4e8c-ab91-f9a08e21b1d1. Bead: aerobeat-web-assembly-w4hsi. Follow-up to closed v1 task fay9g.

## December 13 — awaiting playback, not a rollout

All eight warm Flow 90°/360° knees-off packets matched the reviewed bytes across the four Daily songs, including 40 difficulty tags. Root467 has the handoff. Run 1797182370547 and partial local Easy playback do not prove a full live playlist. Requested existing full Flow and Mixed video results from Root467. No new conversion or cache change.

At 7:17 PM ET the isolated dc0ef66 plus only the 247ea82 lane delta passed 13/13 selected-musical-baker tests. The historical runner started unrelated tests on import; those attempts are not lane results. Applied a1dd9d3 only to the disposable runner and compared the entire source tree and test file to the held copy before running Node. Log: `/tmp/w4hsi-1212/focus-GjbSSY/focused.log`. Source only. Copying whole files from 247ea82 would import unrelated knee changes. The held source lacks the variant metadata writer; profile 1.2.3 is not a heuristic tag. Do not deploy this isolated test tree.

## Approved outcome

C4 relayed Derrick's real90-degree Flow workout findings on December11,2026. He saw only12,3 and9 o'clock lanes and four repeated double-note cues. Backend2 owns the December9 v1 rulebook and backend policy. Coordinate renderer behavior with C19; Root467 owns later exact-build faux-VR video.

- Song energy drives change timing and jump size, not a fixed cadence. Small changes use30-degree steps. Larger jumps follow energy peaks and drops.
-90-degree mode must use intermediate1,2,10 and11 o'clock bearings, not only quarter turns.360-degree mode also uses the intermediate bearings. Each song ends facing12.
- The last swing before a large change is ONE same-beat FOUR-note full-body double-arm swing toward the new lane. It is not four repeated two-note swings. Inspect the old wording; ask C4 only if a material ambiguity remains.

## Current state and diagnosis

This follows a new playtest and a clarified cue requirement. Read-only8fc source diagnosis is complete. Parent's actual CPU baseline on all four real December11 analyzed originals produced8 selected packets/40 valid charts with unchanged originals/audio. Every final cue still had only2 notes on its final beat. BAD APPLE!!360 used only90/180/270/0; other baseline routes already contained some intermediate headings. Do not claim every current route is cardinal-only.

C19's resolved address is pico/session-c19cd218-3f85-4a64-bfcb-ac617b1fc6bc. C19 and8fc inspected exact-yaw consumers without finding a90-degree snap. Root retains no actual human workout packet/profile/preset, so its old packet versus renderer attribution is unknown. C19 is not making a speculative renderer patch. Root's separate first-difficulty and playlist-stop bugs are outside this lane slice.

### Diagnostic record before implementation

- **Observed failure:** Derrick saw only12/3/9 and four repeated doubles. Independently reproduced producer cue shape2notes on each of4beats; actual all4Daily baseline includes a cardinal-only BAD APPLE!!360 route. Baseline artifacts: `/tmp/aerobeat-lanes-w4hsi-20261211/baseline/`.
- **Expectation:** energy-driven30-degree grid with actual intermediate bearings; retain permitted60/90 larger jumps and final12. One final same-beat4-note swing, not four repeats.
- **Execution path:** normal CPU converter → selected musical baker → readRulebookMoments → bakeRulebookLanes → native edits/hash/annotations → public runtime → exact-yaw consumer. No frontend-generated choreography.
- **Most likely cause:** the cue producer literally requires four increasing beats and emits8notes, matching the old README but not the new clarification. For route bias, all3 authored pre-drop opportunities clone kind=drop and the drop's energy; jump() therefore forces90 even24/16seconds before the drop. Genuine analysis has calmer bins there. This is a demonstrated producer bias, not a proven renderer defect.
- **Alternatives:** actual old client may have consumed an older cached/cardinal packet; attribution remains unknown without that missing packet. The inactive legacy cardinal mapper has no active caller and is not the current baker. Current consumers do not show90 quantization.
- **Prior work:** v1 intentionally followed the former four-SWING wording and source checks locked8notes/4beats. Those checks must change, not be treated as acceptance of the new four-NOTE requirement. No failed repair loop or speculative renderer fix has been attempted.
- **Unknowns at diagnosis:** exact human run packet was unavailable and corrected real routes/public-runtime cues had not run. The built checks below now cover those generated artifacts; the old human packet and installed video remain unavailable.
- **Minimal reproduction:** run normal selected Flow90/360 baking on retained genuine analyzed BAD APPLE!! and inspect native headings/final cue counts. The all4Daily baseline also establishes40chart controls, not a parallel simulated policy.
- **Discriminating check/fix:** sample each early buildup's actual local RMS instead of treating all3 as the drop; retain a large final drop lead. Compare actual real routes before/after. Replace the old helper with one directed4-note same-beat swing at the existing final cue beat; use the existing full-presentation edit window, validation and rehashing. Keep its existing applicability to Flow turns instead of inventing a new small/large threshold.

The focused producer pass is implemented. Flow now emits one four-note same-beat swing. Early buildup reads its own song-energy bin; the final drop lead retains90 degrees. Selected preset1.2.3 invalidates only derived selected outputs. Canonical README wording and focused checks changed with it. No authoring schema or base converter/model identity changed. Source/native checks are not an installed-video claim.

## Execution

1. Read the actual v1 rulebook and trace the affected generation/rendering boundary. Preserve a compact diagnostic record: observed symptom, expectation, causal path, likely cause, alternatives, prior attempts, unknowns, smallest reproduction and discriminating check. No speculative code patch before diagnosis.
2. Claim Bead and checkpoint this approved plan before implementation. Patch only the owning policy/required consumer boundary. Update the misleading rulebook and relevant README. Preserve canonical cells/arrows, ordinary note/audio timing, knee/exemption behavior, source raw identity and unrelated modifiers. Change cache/derived identities only where actual output changes require it.
3. Add focused regression coverage for intermediate bearings, energy-dependent timing/jump size, final front facing and the single final four-note cue. Use relevant existing checks, not a parallel simulation or new framework.
4. Exercise actual native/public-runtime90/360 charts using all four real December11 Daily songs and retained genuine data. Cover existing five difficulties when available; CPU conversion/replay only, no raw model generation. Record actual angles, cue placement/counts, hashes and any failed case. Synthetic source fixtures are not this genuine boundary proof.
5. Obtain one fresh independent review of the real affected artifact and Root467's actual exact-build faux-VR video after its current P0 Quest/IWER work. A source test or native packet alone does not prove visible rendering. Coordinate C19 only if an observed renderer correction is needed.
6. Update native rows, docs and Bead; commit/push coherent results and return exact code/artifact/proof to C4. Keep unproven installed/video items pending.

## Boundaries and acceptance

Preserve held backend f3/ZIP741/2048MB and Root's live client/index/SDK while its hold remains. The optional raw guard is not a reason to deploy. No paid model/GPU, worker publication, cache-wide migration, historical chart rewrite, unrelated API/schema work or unsolicited UI addition. Prepare an isolated source/artifact handoff if necessary; C4/Root own intake timing.

The native acceptance tracker in owning Backend2 session is the live matrix. Required row keys are `lane-rulebook-source`, `lane-90-native-built`, `lane-360-native-built`, `lane-90-root-video` and `lane-360-root-video`. Plans do not duplicate that matrix. No new visual design is proposed; real visible lane behavior/video is still required. Existing approved UI fidelity is unchanged.

## Actual checks and handoff

- Both normal producer runs completed: four genuine December11 Daily songs,90/360, five difficulties each. Corrected outputs are `/tmp/aerobeat-lanes-w4hsi-20261211/corrected/`; baseline is beside it. Existing native validation/bindings pass, recovered raw bytes and original audio/analysis stay unchanged, and no model or cloud mutation occurred.
- All eight corrected routes contain intermediate headings and finish at12. Primo Victoria90 reaches hours1,2,10 and11. BAD APPLE!!360 changes from cardinal-only90/180/270/0 to90/120/210/300/0. The normal producer, not a separate angle simulator, made these routes.
- Actual packaged SDK e9f5500/package6a9fbb12 and Root's normal in-memory preparation consumed all40 baseline and all40 corrected XR streams. Exact native events and lane annotation values survive. All360 corrected final cues are4notes on1beat with2perhand; baseline final beats had2notes. Actual accepted public source archives/audio were verified and used, never placeholders. Audio playback and browser rendering were not exercised. Drivers and both runtime summaries are beside the artifacts.
- Isolated lane/API-cache suites pass36/36. All13 normal baker cases pass in the normal full runner. That full runner is NOT green:562pass/5known inherited referral failures, exactly the prior baseline recorded in the Flow-chain plan. Complete output: `/tmp/aerobeat-w4hsi-full-suite.log`. The misleading combined node-test invocation auto-started that full runner and exited1; the proper direct runner and isolated checks now make the result explicit.
- The lane helper test no longer imports the optional raw guard. Its actual two adjacent directed cells are checked directly, so the lane leaf can be integrated without that undeployed feature. Existing full-presentation and hash checks remain.
- Fresh independent reviewer07042c15 reports GO for source/native and actual packaged SDK handoff, no actionable in-scope defect. It independently checked all8routes/40charts/360corrected cues, both runtime summaries, source changes and suite limits. Report: `/tmp/aerobeat-lanes-w4hsi-20261211/REVIEW.md`. This is not installed or visual acceptance.

Source leaf e9af8539b3fdbe251c8f2320a24a3714ae5c710f is pushed and remote-verified. Native source/90/360 rows pass; Root's two video rows remain pending. Calibration cleanup2nwc5 is complete and needs no more reads or writes.

## C4-approved live lane rollout, December11 at18:37 ET

C4 explicitly released Root's backend verification hold for this lane correction. Deploy only e9af853's lane changes onto held service535, not its optional raw-guard ancestor. Preserve2048MB memory, IAM, environment, timeout, worker, template, client and SDK. A code update necessarily receives a new Lambda revision; preserve the rest of the held configuration.

1. Integrate the exact leaf in an isolated clean535 worktree. Use the existing normal paired builder and frozen dependencies. Check the actual artifact and ordinary bundled smoke results.
2. Download and hash-verify the actual current741 ZIP before a revision-guarded code-only update. Keep that exact rollback, and compare unchanged configuration before/after.
3. Prove a cold normal authenticated POST for one December11 Daily song in Flow90 and Flow360 under selected preset1.2.3. Verify returned packages/native hashes/intermediate headings/end12/final four-note cues, unchanged source/audio and no new model generation. New preset keys should establish coldness without deleting cache rows.
4. Send exact installed results and the new tuple to C4 and Root467. Root still owns exact-build faux-VR video and separate SDK Webcam/Auto acceptance. No new raw/model/GPU, broad cache changes or optional-guard deployment is authorized.

### Live result and exact continuation

The approved backend slice is complete. At18:55:51ET the normal code-only update installed ZIP `d8cca8a4616a9bf415bbfa3ebf2ed928ccf13f983734fcb2cda027c152322ee7`, revision `4dd64f7b-1579-4c4d-a1c4-4607d8032e85`, selected preset1.2.3. Memory2048MB, timeout240 and all other checked runtime settings stayed unchanged. The optional raw guard is absent. Clean service integration `dc0ef66968432a434a321d84a5a48fc8e6bdf61b` contains only535+e9af+this approval, published as tag `review/w4hsi-lane-preset-1.2.3-held535-20261211`. Its seven code/test files equal the reviewed leaf. The only cherry-pick conflict was a new plan missing on535; the reviewed plan was retained.

The existing paired builder passed seven real bundled-handler checks with706 inputs. Fresh reviewer07042 verified the actual ZIP, all706 input hashes, unchanged frozen dependencies and no guard. AWSfed225 differs from heldd0 only in docs. Review: `/tmp/aerobeat-lanes-w4hsi-20261211/LAMBDA-REVIEW.md`. The actual live741 ZIP was downloaded and hash-verified before the revision-guarded update; exact rollback is AWS `.tmp/w4hsi-lane-rollout/rollback-741.zip`. A rollback would restore that code with a new Lambda revision, retaining2048MB; never upload the optional-guard artifact.

Actual normal HTTP Daily a83b Flow90 and Flow360 both returned200/done, followed by packageGET200. Strongly consistent reads proved each new1.2.3 key absent immediately before its POST; no cache row was deleted. POST times were18.382s and15.807s, not billed CPU measurements. All ten native packages/hashes/bindings and45 final four-note cues validate. Headings are90/60/330/0 and90/120/210/300/0. Original raw/audio/analysis/generator fingerprint remain unchanged. Existing analyzed-source reuse and no-job results support no new model generation; no independent model telemetry was collected.

The live required row is `lane-live-cold-daily`, distinct from the prior source/native build evidence. Actual proof and safe rollout records: AWS `.tmp/w4hsi-lane-rollout/{installed-proof.log,deployed.json,rollback.json}`. C4 result `2d1deb86` and Root handoff `cc0dbf97` delivered. Root subsequently requested oldf3/1.2.2 cache-only readiness; both owners were told that assumption is superseded by C4's approved rollout. At this lane-ON proof, only a83b90/360 new-preset readiness was established. The separate OFF preparation below now covers all four songs. Other three lane-ON selections,1.25× execution and historical cached5E playback are not claimed; old blobs were not removed.

Next: keep the new backend stable and collect Root467's exact-build90/360 faux-VR video and separate installed SDK Webcam/Auto result after its client P0 work. Root confirmed at19:15ET that its first P0 run now uses the current1.2.3 tuple with FlowEasy1.25×, lanesOFF;90-degree validation follows separately. The requested read-only probe found all four OFF keys absent, with all four analyzed bases present. A known warm a83b90 key matched the installed SHA as a positive control. No writes, POSTs, jobs or models were triggered. Source durations are251.073/301.011973/210.813991/177.472245seconds, total940.371209; actual1.25× playback is unverified. No absent OFF packet IDs were invented. Distinguish this saved December11 set from the later UTC calendar rollover.

C4 separately approved the missing cache preparation at19:30ET: one normal POST per song for63ea/a83b/b7aa/18cc, Flow/OFF/knees=false, then normal packageGET and native validation. This approval superseded the read-only boundary for these four requests only. The parent inspected worker00254083's small driver and executed it once. It passed all four actual POSTs200/done/nojob in10.348/11.878/7.739/6.310seconds, four packageGETs200 and all20native ID/content-hash validations. All four keys were absent at preflight and are now genuinely warm. Existing analyzed raw SHA, generator identity, source version, audio edits/verification and analysis stayed unchanged. The backend/config/client/SDK/worker stayed unchanged; no eviction, raw regeneration, model or GPU action was performed. Done/nojob and source reuse are path evidence, not independent model telemetry.

Actual result: AWS `.tmp/w4hsi-lane-rollout/off-warm.log` (24lines), required row `lane-off-root-cache`. It contains all four exact keys, all20native IDs/hashes, bundle SHA and audio identities. Root handoff371ebb2f and C4 result419dc738 were sent. Current OFF Primo Easy is `ab-songpkg-primo-victoria-bsgen-800f814d9cf2-easy`, sourceversiond18d33e15faab989cc67b7a1ce0b03950295764f, nativeSHA00b261e4444e4b9204d5032a865d4bf002d4cbfe492f91b3546b63a3fc2682b3. This verifies the actual current package, not historical5E playback. Manifest source+lead durations are252.373/301.061973/210.813991/179.472245seconds; Easy native chart durations251/295/208/177 differ from audio end. Neither is measured1.25× execution.

Resume with Root's cache-only first P0 run and later exact-build90/360 videos plus SDK Webcam/Auto. Do not rerun the four successful preparations. Source, built and live rows retain their original build identities; no prior evidence was retagged.

Do not rerun the successful cold requests or regenerate passed charts. W4hsi remains open for Root's visual results. The existing nonblocking focused-runner follow-up is teii8; no runner/referral change belongs in this delivery.

## Additional Flow90 cache preparation approved at23:00ET

C4 explicitly authorizes preparing missing Flow90/kneesOFF packets for the same four saved December11 songs, one normal CPU-derived POST per missing song, under the unchanged preset1.2.3/d8cca8/revision4dd64f7b/2048 tuple. This does not authorize new raw/model/GPU generation or any backend/client change. Root's paid-fixture permission is separate and does not imply real payment or paid generation.

Flow90 has a distinct derived key from OFF. Existing proof established only a83b90 warm; the other three have not been established warm. First compute the four keys from the frozen deployed1.2.3 source and actual saved raw/source identity. Strong-read each base and selected row, verify original analyzed raw/blob identities and exact live tuple. Reuse any valid existing90 packet without POST. For missing90 packets only, issue one normal Daily POST, require immediate200/done/nojob and exact key, then normal packageGET. Stop on any mismatch rather than polling or submitting another request. Validate all five native packages, annotation bindings/routes, source/audio/analysis preservation and tuple unchanged. Record exact keys and results for Root. Reuse the inspected successful OFF driver rather than adding a cache or generation mechanism. No new product code is needed.

The narrow authorization was checkpointed/pushed at c1c6b17 before mutations. Parent inspected the small reuse of the successful OFF driver, /tmp/aerobeat-w4hsi-90-warm.mjs, and executed it ONCE (bash236, EXIT0). All four actual bases/raw hashes/analyzed manifests matched and the exact live tuple was stable. Strong reads found a83b90 already valid, and the other three90 keys absent. Only63ea/b7aa/18cc were POSTed:200/done/nojob in13.884/9.931/8.555seconds. a83b was reused without POST. All four normal packageGETs returned200; all20native packages/hashes/chart bindings validate. Each route uses intermediate bearings and endsfront12. Original source version, raw/generator/input, audio edits, analysis and audio verification remain unchanged. No backend/config/client/SDK/worker, raw/model/GPU or eviction operation occurred. Done/nojob/source reuse is path evidence, not independent model telemetry or billedCPU evidence.

All four actual Flow90/kneesOFF keys under preset1.2.3:

-63ea: dff02c3951466b9a0a5538f78d98c51fba90fbcc828288fe8672639975bf4922
-a83b: 5c2ece1a2319de1dac1b99945302de598e17ac56ff84cc372975c8d4701cd4ce
-b7aa: 2305a9b9aeed2fb69b269c4ae376a362f949946f5601954ab6fd61eaa2828298
-18cc: 736ee2ad4fb9f304ca5cfac21e254ffce53f0e3fac1195c60a0ee585ab754496

Actual21JSONL log: AWS .tmp/w4hsi-lane-rollout/flow90-warm.log. Summary and retained genuine packets: same parent directory flow90-warm/summary.json and {mapId}-bundle.json. Every packet includes Easy/Normal/Hard/Expert/ExpertPlus. The native family IDs can equal OFF IDs while content hashes differ; use the selected key/profile and bundleSHA, not package ID alone, to distinguish90.

Root received the verified four keys in460e6d25 for its separately approved paid fixture, natural1.25×/90/Expert+difficulty and BoxingPause run. No actual payment or paid generation is authorized here. Fresh independent reviewer1e6d59e8 returned GO with no actionable mismatch after checking all21log records, driver, summary and four actual bundles offline. Canonical validation passed20/20native packages and hashes/bindings covering80chart IDs,4/4annotation sets/routes,35turns including19intermediate bearings, all endfront12. All4complete audio manifests/source/analysis/filenames/rawChartsKey match original corrected bases. REVIEW.md is beside the saved packets. Screenshots N/A for API readiness; Root still owns actual playback/video acceptance. Required row lane-90-root-cache in Backend2's native tracker records this installed API readiness separately from source knee and visual rows. Next: await genuine Root video/SDK results and C4 knee intake. No owned cache-preparation step remains. Do not replay these completed preparations.
