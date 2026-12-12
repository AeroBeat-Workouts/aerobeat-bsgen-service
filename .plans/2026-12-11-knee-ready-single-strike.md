# Knee sequence: grab, ready, one strike, recovery

Status: source implementation, real Daily checks and fresh independent review PASS. Ready for coherent client/backend intake; not deployed.
Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb.
Coordinator: pico/session-43415b9f-d800-4133-977e-393b093a76a8.
Bead: aerobeat-web-assembly-fg1j8. C19 owns renderer/gameplay; Root owns host intake.

## Approved behavior

Derrick's December11 20:24 request, relayed by C4, replaces the old short hold and multiple endpoints:

1. Grab rings for2000ms.
2. Finish the grab by holdStartMs, then wait through a full1000ms READY gap.
3. Show ONE knee target during600ms descent to a genuine drop.
4. Leave800ms respite before ordinary Flow/Boxing notes resume.

Use the existing prepareStartMs, holdStartMs, descentStartMs, contactMs and recoveryEndMs fields. C19 agreed these durations and owns the native acquisition deadline at holdStartMs. No second clock or new phase field is needed. Strike LEFT first, then alternate LEFT/RIGHT in all three grab-hand profiles. The grab hands and knee side are independent. Mirror remains the existing consumer transform.

C4's20:46 clarification supersedes the initially relayed minimum3: one eligible REAL drop is enough, following Derrick's one-opportunity precedent. Keep20seconds between contacts and maximum6. Only zero eligible drops is explicitly unavailable; never fabricate anchors or return ON-zero without availability metadata.

C4 also requires a NEW annotation contract, not looser historical validation. KneesON now emits schema5/planner5.0.0 with strict left-first alternation. Historical schemas1–4 and the two-argument knee validator retain their original rules. KneesOFF keeps schema3/4. Selected preset advances1.2.3→1.2.4; raw generator identity does not change.

## Diagnosis recorded before implementation

The old producer fixed single-hand knee endpoints to their grab hand, while only both-hand cues alternated. It supplied2000/600/600/800ms phases. Existing replacement windows already covered preparation through recovery, including ordinary target presentation and native judging grace.

Canonical authoring enforced that old hand/leg coupling. The new source therefore required both a versioned validator and a producer change. C19 separately found acquisition could occur until descentStartMs; producer timing alone cannot guarantee READY until that native deadline is fixed.

The plan was committed before product edits at edd478ca53933d73a8eaef87477d4197805e6032.

## Scope and tasks

- DONE: agree phases and ownership with C19/C4; checkpoint diagnosis.
- DONE: implement producer1.2.4, version5 canonical authoring, positive one-drop/zero-drop API and timing/endpoint regressions.
- DONE: generate and inspect four saved December11 Daily songs, all three requested families and five difficulties each.
- DONE: fresh independent review of actual native artifacts, source compatibility and normal authoring package29/29byte comparison.
- DONE: commit/push final source1a5a866d3fbf2d0adbcb22ab47b7855e40a25c69, tree419fed5742899186180a5bf05ad074e9bb86a3f3, remote-exact review/paired-014-recordings. C19a5962ec4 andRoot23902148 received exact intake contracts/results. fg1j8 source slice closed; installed work remains separate.

No cloud, cache, raw regeneration, model, GPU, Root pin or deployment operation is included. The live lane release remains dc0ef66/ZIPd8cca8a4/revision4dd64f7b/preset1.2.3/2048MB. The four warmed Flow/OFF packets remain unchanged. This review branch contains an optional raw-guard ancestor: NEVER deploy the whole branch.

## Actual validation

Canonical authoring worker818b9699 completed and published8adffd3d5f1abb4119da1bd6965fb9b080f8c291, tree10815e9a423fe73d56858f2af66dffbbecea795f, on existing review/dec8-cooperative-export. Includes75a6ae9. Types and seven existing codec/stance/knee/planner/annotation/export suites pass. Unrelated legacy real-import scripts lack external dependencies/input artifacts; they are not claimed passing. New strict helper is validateMusicalKneePlan(plan,durationMs,5); default two-argument use remains legacy. Policy remains the old baseline shape when no lane-turns plan is present, and the existing lane-turn shape otherwise.

Normal npm pack produced /tmp/aerobeat-knee-v5-authoring-package/aerobeat-web-content-authoring-0.1.0.tgz, SHA256 eff7b67bbb0dec02868c08da3e14f50ed33f55dc289a6f60e8d7921bc231278d. Public entries are unchanged: package root and musical-variant-annotations subpath. It adds the V5 schema export, not a new runtime API.

QA worker2c9e2f4b completed the offline driver. Parent executed it against actual saved analyzed originals: /tmp/aerobeat-knee-ready-daily/run-jKHBPz has12/12 passing families and60 strict-valid native packages. Inputs are /tmp/aerobeat-lanes-w4hsi-20261211/corrected/{63ea,a83b,b7aa,18cc}-base.json. Each song runs Flow/OFF, Boxing/OFF and Mixed/90 with kneesON, all five difficulties. Every grab profile alternates LEFT first; phases are2000/1000/600/800; no ordinary presentation overlap crosses the protected window; native hashes/bindings and unchanged source/audio/analysis pass. Per-song cues are3/2/4/3. These are real producer artifacts, not installed gameplay or visual evidence.

Parent command node --test test/selected-rulebook-body.test.mjs test/selected-rulebook-lanes.test.mjs test/selected-api-cache.test.mjs passed after the final one-opportunity API assertions; log /tmp/aerobeat-knee-ready-focused-final.log. The normal service runner passed562 cases with the same5 inherited referral failures tracked by teii8; log /tmp/aerobeat-knee-ready-service-tests-final.log. Shared selected-content dependencies lack authoring, so this runner uses /tmp/aerobeat-knee-authoring-loader.mjs only to resolve the SAME canonical implementation through the service's package graph; no stub or product dependency mutation. Actual Daily baking needs no loader.

Fresh reviewer d5982fdc-6489-4e4b-b9bb-7252b066d93c independently returned GO: all12actual derived packets,60strict-native/hash/binding validations and108profile cues match; recomputed contacts3/2/4/3, source/audio/analysis preserved, zero overlaps. Canonical strict-v5 and163malformed-input/legacy checks rerunPASS. Focused45/45PASS; full562/567withonlyknown5referrals. No actionable in-scope mismatch or needless complexity found. Native acceptance tracker in this owning session holds knee-v5-source-contract and knee-v5-real-daily-native. Screenshots N/A for nonvisual producer checks. C19/Root visual/native acceptance remains separate.

## Why a83b has only two drops

Four independently retained complete analyses are identical, SHA25610a86231d9c8f77fe28bef17558374d5fc08de66651b58263629d6339fef568a. All cover301.01197278911565 source seconds with128 energy bins. They contain six sections but only two drops,14.5/35.5 source seconds. Original and full301.061973s endpoints produce the same two snapped contacts; the old shortest-difficulty clipping bug is ruled out.

Pinned bsgen261aef3ba8d1fe95ded771258b006e6e90090dcf, bsgen/musical_analysis.py175–216, compares2s windows every0.5s. A drop needs an upward energy/build release AND sufficient post-energy, bass increase and onset increase. Sustained high energy alone is not another release. Strongest candidates within4s are merged. Rejected candidate metrics are not stored, so the specific threshold that excluded a later moment is unknown. No demonstrated detector defect justifies changing or inventing anchors. Detailed thresholds and exact original artifacts are in /tmp/aerobeat-knee-ready-daily/DIAGNOSIS.md. With the clarified minimum, both genuine anchors are available.

## Runtime source handoff received at21:21ET

C19 reports published renderer b8e78945036ca6f1335d4a1783818b79723c9cdc (tree7418f41cf65991e16e851d500b6bd8e77d92c54a, review/014-quest-ar-c19) and gameplay097c69a4abd08de3b4d65550884df445202f11f4 (tree0625b4a9bf1891ed3bdf6507d702bc3eee7e4891, main). Reported behavior: grab deadlineholdStart, measured contact coordinates/time, unchanged endpointSide forwarding, one leg target independent of grab hands, READY/descent visibility and GhostOFF persistence. GhostON fading stays unchanged. C19 reports full suites,60knee cases and26WebGL component states passing on the candidate bytes; Backend2 did not independently run those consumer checks. Root received pins for atomic host-mapper/hold-duration intake after its existing P0 candidate. Actual multi-strike webcam/VR judgement, movies and new reviewer acceptance remain open under C19/Root. No producer, authoring or live backend change follows from this source handoff.

## Exact continuation

Fresh review is saved at /tmp/aerobeat-knee-ready-daily/REVIEW.md, GO with no actionable source mismatch. The normal package SHA and29/29file comparison also pass. Both new source acceptance rows pass; historical required rows and original builds remain intact. Source leaf1a5a866 is published; do not deploy the whole review branch. C4 must coordinate client/schema/native intake and any separately authorized backend build/rollout. No live rollout occurred or is implied. Prior lane90/360 Root videos and SDK Webcam/Auto acceptance remain independently pending. No owned implementation or validation step remains; await real integration/installed results without replaying cloud requests.
