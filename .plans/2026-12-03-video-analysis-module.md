# Finalized video → modest 2D feedback

Status: source delivered; actual local CPU model negative-video boundary passed. Positive synthetic-person video, long-workout throughput and installed API acceptance remain gaps. Approved bounded implementation under backend queue; source base eff45fb45c2a262c47b05ad14039d6c1dfb54746; initial implementation6dd0c7f4de6cf13d10ec2a01f5cff4fc7715c4f9.
Owner: backend2-video-analysis delegated coder. Bead: assembly 7qhs6, child of ejzjm. Integration owner: Backend Lead2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb.

## Current action
Parent extended scope at18:07 ET: prepare only this isolated worktree's .venv with minimal CPU MediaPipe/OpenCV-headless dependencies and optionally official Google lite task in ignored .work cache; artifact cap about2GiB. Run actual generated blank/geometric silent video through the real model. No system/global installs, paid accounts, remote AI, GPU, browser, services, deployment, recorded-athlete/customer footage or live-tree changes. Existing source module6dd0c7f is pushed; this follow-up owns only runtime validation and necessary observed fixes/docs.

## Approved scope and checks
1. Inspect vendor README/runtime and local environment; complete. Vendor Tasks PoseLandmarker + OpenCV is the pattern; use existing lite task asset externally, no copied vendor code. System python lacks cv2/mediapipe; canonical vendor .venv absent. ffmpeg exists.
2. Implement bounded decode, aspect-correct visible-joint geometry and explicit missing results. Source tests use synthetic landmarks, not model acceptance.
3. Run focused geometry/process tests and generated tiny silent-video boundary. Real inference only if an authorized prepared runtime becomes available. No synthetic source test may be called installed acceptance.
4. Document DTO/invocation/limits and remaining runtime needs; explicit coherent commit and push HEAD:refs/heads/review/backend2-video-analysis.

Screenshots N/A: headless module, no UI. Native acceptance tracker owns rows geometry, process-seam, real-video-model; source and runtime results remain separate.

## Delegation
Node seam/comparison helper and independent synthetic geometry QA: ordinary coder 0bd3c2f1-9357-41ae-bf9f-ae3f0b6f1066; launch verified running by list_agents. Owns new JS helper/test and Python geometry test; no commit. Parent owns Python geometry/video/runtime test/docs/integration. Child review found and reconciled insufficient_visibility DTO pass-through and positive-only standing-baseline semantics. Parent tightened rate confidence to include scale-defining hips.

## Initial source validation (before authorized isolated runtime setup)
- Geometry: 17/17 synthetic-landmark tests pass, source-only. Wrapper: 9/9 pass after DTO review, source-only. Reviewer additionally confirmed conservative side occlusion suppression; no hidden joints are inferred. All observed seam/confidence findings fixed, including baseline hip-drop confidence.
- Actual generated silent MP4 through actual Python CLI AND real Node→Python seam: opencv_unavailable, then explicit real-inference skip (1 skipped test). The video is not decoded without OpenCV. No positive-model or installed acceptance claimed.
- Existing check-seams passes. Initial npm test lacked isolated dependencies; temporarily reused the already prepared service node_modules via a local symlink (no install or edits to its target). Full check reports existing test/api.test.js cache-hit500/package404 failures, reproduced identically with new test registration removed. No handler changes are in this patch. Temporary symlink and owned Python caches removed; focused tests pass without Node dependencies.
- Prepared runtime and synthetic positive-person fixture were pending at initial source handoff. Parent subsequently authorized the isolated runtime setup below; positive-person video remains an explicit gap.
- Native scheduled_timer tool unavailable in this delegated tool set; no substitute timer/process was started.

## Authorized local CPU validation, 18:13 ET
- Own `.venv`, Python 3.12.3, MediaPipe 0.10.32, opencv-python-headless 4.12.0.88 (cv2 4.12.0), NumPy 2.2.6. Full exact pins in scripts/workout-video-analysis-requirements.txt. Headless intentionally substitutes for MediaPipe's contrib distribution dependency; pip reports that metadata mismatch, while actual imports/CPU model/decode/inference pass. No global/vendor install changed.
- Official Google Pose Landmarker Lite float16/1 task downloaded into ignored .work/pose-model: 5,777,746 bytes, SHA256 59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a, matching the browser adapter. Official Google model card page2 explicitly says Apache License, Version 2.0; inspected cached text. Source/license links are in the module documentation. No recorded-athlete footage used or accessed.
- Final runtime test: 1/1 passed without skips (1.594s including actual CLI and Node→Python seam). Generated silent black MP4: 10 frames decoded, 5 sampled/inferred, timestamps0–0.8s, no truncation, status insufficient_visibility/reason no_usable_pose_measurements, no observations, every metric null. Actual loop elapsed0.070s on this tiny blank fixture is NOT a positive-pose or workout-throughput benchmark.
- Final source checks: 17/17 Python geometry +9/9 Node tests pass. No worker code fix was required by the genuine CPU run. Artifacts retained: .venv371MiB + model/card cache7.2MiB, below2GiB. No browser, service, GPU, hardware claim or remote AI.
- Native tracker rows geometry/process-seam/real-video-model now have source/source/local-built evidence respectively; positive-video and installed acceptance are not part of these passing negative-boundary claims. Bead7qhs6 stays open for parent integration/product acceptance.

## Fragmented WebM follow-up, 18:17 ET
Parent explicitly added a generated fragmented WebM negative boundary. Reused the already prepared own .venv; no further installs/downloads. Runtime test defaults to the existing compiled project model in ../.form-recording-host/dist-integration/assets/mediapipe/pose_landmarker_lite.task, read-only, measured5,777,746bytes with the same official SHA256 above.

Both actual negative-video tests pass (2/2, no skips,3.283s combined): generated MP4 and generated streaming VP9 WebM with multiple clusters/no final seekable index. The WebM stream was divided into7 ordered byte fragments and reassembled into one finalized container before decode, never decoded fragment-by-fragment. Each container decoded10 frames, inferred5 at0–0.8s, no truncation; actual CLI and Node seam returned insufficient_visibility/no_usable_pose_measurements, observations[] and all null metric values. Actual direct decode/inference loop0.063s WebM/0.080s MP4 excludes model startup and is not a positive-person/workout throughput promise. No production worker fix needed. This is generated streaming-container proof, not actual browser MediaRecorder acceptance. Positive-person video remains an explicit gap; no recorded athlete footage used.

## References
README.md; .plans/2026-12-03-backend-queue.md; approved external .form-recording-host/.plans/2026-12-03-form-recording-design.md (read in full); external aerobeat-vendor-mediapipe-python README/runtime/mediapipe_runtime_probe.py and models/pose_landmarker_lite.task.
