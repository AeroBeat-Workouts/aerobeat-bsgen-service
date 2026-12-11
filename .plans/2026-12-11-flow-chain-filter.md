# Flow chain correction: backend guard and camera fix

Owner: Backend2, session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Coordinator: pico/session-43415b9f-d800-4133-977e-393b093a76a8. Bead: aerobeat-web-assembly-3dlvy.

## Current outcome

The reported bug comes from the client camera hand mapping, not the generated source charts. C4 assigned Backend2 the isolated SDK fix at15:27ET on December11,2026. That fix now passes source and actual packaged-runtime checks. Root owns client intake after its Daily hold and actual Webcam/Auto acceptance.

The backend guard is complete and reviewed, but **deployment is optional and is not needed for this bug**. Do not deploy it merely to fix camera mapping. Do not publish a worker, warm caches or run a model for the SDK correction.

The SDK owning plan is `/home/derrick/.dsh/projects/aerobeat/.3dlvy-camera-content/.plans/2026-12-11-camera-flow-chains.md`.

## Approved rule

Canonical cells0–3 are top,4–7 middle and8–11 bottom. Raw Beat Saber coordinates start at bottom-left; flip rows once, not arrows.

For each exact beat and hand, keep the longest valid note chain containing the original first note anywhere in hit order. Snap cell deltas to eight directions. Each arrow must be within45degrees of both incident steps; any-direction notes are wildcards. Later cell revisits through distinct notes are allowed. Consecutive zero-length steps are not. Preserve input order for equal subsets. No new timing tolerance or physical gate.

Five goldens:0up+1any keeps0;0up+4up keeps both4→0;0up+4upleft keeps both4→0;0up/4upleft/5left/6any keeps all6→5→4→0;0upleft+8downleft keeps0.

## Completed backend work

- Product source6156f4c6dc755cead27609d47f46f0869ad6e5a4 is pushed on review/paired-014-recordings. The guard runs on transient difficulty bytes before normal conversion, keeps stored raw/audio immutable and binds real drop counts to existing difficulty/chart metadata.
- `converterPostprocessVersion=flow-chain-1.0.0` changes the common conversion fingerprint even with frozen authoring105a/default. Generator/raw identity is unchanged. Normal current recipes CPU-reconvert cached raw; explicit historical artifact references remain historical. No filter-on-GET rewrite.
- Actual paired Node22 ZIP2174d25d83dff955d42dc86b970abeb27c7aba9e4c85069432cae07cbab4fc34:50,129,858B/707inputs, AWSfed2252065a6b4393ab3b1c1f2b5973804fd2ef6. Existing extracted-handler smoke7/7 passes. This artifact is NOT deployed.
- Fresh reviewer9c verified all707input hashes, actual extracted ZIP, five goldens, all70 genuine source charts byte-for-byte and five genuine b769 strictly valid native packages/count bindings. Normal focused tests46/46 plus seams pass. Full source562pass/5known inherited referral failures is retained, not called all-green.
- Parent repaired only missing private declared dependency links. Normal paired loader works; source/package/lock versions were not changed for dependencies.

Backend review: `/tmp/3dlvy-independent-review/REVIEW.md`. Genuine source controls: `/tmp/aerobeat-3dlvy-real-cases-20261211-1429/product-controls.json`.

## Genuine cause and delivered SDK correction

All14 recovered Daily archives/70charts/604same-hand groups were already valid. Actual b769 native groups match raw. These are genuine no-drop controls, not failing fixtures.

The actual Root-pinned SDKc36e4d remaps an opposite-hand outer-column note onto the near hand. This creates the two invalid b769 camera groups: Expert175.26198/81.51819695236061s and ExpertPlus461.26198/214.5430796358447s. XR is clean. Auto merely serves these siblings; its old/new future seam is disjoint, not a union. Native direction6 means down-left; an early diagnostic English label was corrected. The athlete's exact historic selection is still unknown.

SDK product commit e9f5500d6501783fc4b1b955b66245ea53a000d2 is pushed on review/camera-flow-chain-3dlvy, based on the exact pinned c36 boundary. Actual npm packageSHA6a9fbb12032774dd0ae3acb46d403528849ea4985a285b11ff1c3c000567836b is independently reviewed. It filters only final groups touched by near-hand reassignment, before existing derived hash/stat/event binding. Exempt choreography, One-handed, XR, original package/audio and survivor timestamps stay intact.

Actual extracted public-runtime replay with the complete genuine b769 packet/audio passes five camera and five XR charts. Camera drops0/0/0/1/1; all XR and three unaffected camera outputs are unchanged. An independent geometry oracle finds two old camera offenders and zero new. Derived map/score hashes are correct; native hashes remain valid. No new public API/count schema or UI was added. Source/package evidence is NOT installed playback acceptance.

SDK review: `/tmp/3dlvy-independent-review/SDK-REVIEW.md`. C4 milestone b9912d1f-c4c5-4b86-b622-b5678465e5c4 and Root artifact handoff65d098cb-cd63-48cc-8a25-b60395084a32 were accepted into their inboxes; neither proves consumption or hold release.

## Release boundary and next step

Keep installed source535475f/ZIP7411737d2b71/revisionf3ef3f6f/2048MB stable until Root/C4 releases the hold. Live SDK4719 and Root index/app were not changed. Root may intake the returned exact SDK only after its hold; it owns real Webcam/Auto proof and the installed row.

The native acceptance tracker in the owning Backend2 session is authoritative. `camera-flow-chain-source` and `camera-flow-chain-built` pass; `camera-flow-chain-installed` awaits Root. The three `bsgen-flow-chain-*` rows retain optional backend evidence under C4's changed scope. All historical required rows remain. Do not duplicate a live matrix here.

Next owned action: record Root's actual intake/playback result when returned, then settle3dlvy without claiming more than tested. Separately queued calibration cleanup may start only after the impossible-notes work and Root Daily clear. It requires exact attribute/count/PII-free inventory, private S3aerobeat-backup before deletion and before/after counts. No account access or mutation has begun.

Use NVMe/tmp for large scratch; preserve `.tmp/` and foreign dirty work. No paid GPU/model, IAM, broader configuration or historical artifact mutation is authorized by this plan.
