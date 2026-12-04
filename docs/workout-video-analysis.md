# CPU workout video analysis module

This is a standalone, opt-in worker seam, not an enabled API worker or deployed feature. The recording/storage owner must pass an owned, finalized local media file. This module never accepts client landmarks, fetches remote media, installs packages or downloads a model. It does not change recording handlers or stores.

## Run

Use an explicitly configured Python environment with MediaPipe Tasks, OpenCV and NumPy. Parent authorized an isolated worktree `.venv` at18:07 ET on December3; it is now tested on Python3.12.3 with MediaPipe0.10.32, OpenCV-headless4.12.0.88 (`cv2`4.12.0) and NumPy2.2.6. No system/global or vendor environment was changed. The API still never installs anything automatically.

Exact installed versions are in `scripts/workout-video-analysis-requirements.txt`. Optional manual reproduction in an authorized isolated checkout:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install --no-cache-dir --no-deps -r scripts/workout-video-analysis-requirements.txt
```

`--no-deps` is intentional: the explicit list supplies the needed dependencies, replacing MediaPipe's `opencv-contrib-python` distribution requirement with `opencv-python-headless` to avoid duplicate desktop OpenCV packages. Pip reports that distribution-name requirement as missing; this is a documented headless substitution, not a clean `pip check` claim. Actual Tasks import, CPU model creation, video decode and inference pass with it. The worker does not use contributed OpenCV modules, camera devices, sound input or plotting. Full version pins include package-required supporting libraries; no new analysis framework is added.

The existing vendor model/environment may still be configured when available. Neither vendor source nor its asset is modified. The implementation worktree retains only its own ignored `.venv` (~371MiB) and `.work/pose-model` (~7.2MiB) task/model-card cache, under the authorized2GiB artifact cap.

From this repository:

```sh
/path/to/prepared/python scripts/analyze-workout-video.py \
  --media-path /absolute/finalized-silent-video.webm --view front \
  --model-path /absolute/vendor/models/pose_landmarker_lite.task
```

Optional `--mirrored` records source metadata, not a pixel flip or relabelling of anatomical hands. OpenCV performs normal container orientation handling; aspect ratio is preserved. `--standing-baseline-sec 2` is allowed ONLY if the caller has independently confirmed the opening two seconds show standing with a fixed camera and visible legs. Never infer this confirmation from the athlete's headset height or an arbitrary first frame. Without it hip drop is null.

Node integration:

```js
import { createWorkoutVideoAnalyzer, compareWorkoutVideoAnalyses } from './src/domain/workout-video-analysis.js';
const analyzer = createWorkoutVideoAnalyzer({ python: '/prepared/bin/python', modelPath: '/vendor/models/pose_landmarker_lite.task' });
const analysis = await analyzer.analyze({ mediaPath: '/private/finalized.webm', view: 'front', mirrored: false });
```

Call this in the owning job worker, not an HTTP request. Missing configuration returns `analysis_worker_not_configured`; process failures/timeouts return `analysis_worker_failed` without media paths or stderr. The API owner controls scratch files, ownership, retention, enqueue/retry, cancellation and deletion. Do not store/log video, landmarks or diagnostics through this seam. This module emits aggregate observations only, not raw landmarks.

## Actual behavior and work limits

Decode the single finalized container sequentially. MediaRecorder fragments are NOT independently decodable files: the media owner must supply the continuous ordered container. Native OpenCV decode honors container timestamps. Nonmonotonic/unavailable timestamps stop processing; no rate is invented from guessed frame time. Only selected frames are retrieved and inferred. MediaPipe Tasks uses the explicit CPU delegate and the configured task asset, with two-person detection so ambiguous multi-person samples are excluded rather than arbitrarily selecting a subject.

Default caps: at most 5 inferred frames/second, 1,800 inferred samples, 108,000 decoded frames, 3,600 seconds of source time, 640-pixel inference width, and 90 seconds elapsed decode/inference work. The Node process also has a 120-second timeout. Decode/model initialization is not a guaranteed real-time operation: the process timeout is the outside bound. No GPU, service, fleet, remote API or paid AI is involved.

**These caps may analyze only a prefix (at most roughly six minutes at 5 fps), not an entire long workout.** `sampling.truncated` and `stopReason` disclose every cap. Feedback intervals describe only the actually observed sampled interval. This initial worker makes no full-workout completion, result-ETA, cost or throughput promise. The parent must display partial coverage and must not turn a partial result into whole-workout analysis. Long-workout sampling policy/throughput must be measured before launch.

## Result DTO (schemaVersion 1, metricVersion modest2d-v1)

- `status`: `partial` when at least one modest measurement is supported; `insufficient_visibility` when inference ran but no measurement is usable; `unavailable` for missing media/model/runtime, initialization or undecodable input. No fake `ready` result is synthesized. The Node seam also accepts future valid `ready` output.
- `reason`: stable missing-runtime/failure/cap code, or null. Missing dependencies are `opencv_unavailable` or `mediapipe_unavailable`. Missing model is `mediapipe_model_missing`. No usable observations is `no_usable_pose_measurements`.
- `modelVersion`: SHA-256 identity of the actual task asset; `runtimeVersion` names the actual package versions when inference ran.
- `view`: `front` or `side`; `mirrored`: supplied source metadata. Views are independent; there is no camera fusion or metric 3D.
- `sampling`: targetFps, sampledFrames, decodedFrames, firstTimestampSec, lastTimestampSec, truncated, stopReason, multiplePeopleFramesExcluded, elapsedSec. These are actual worker observations, not an assumed workout duration.
- `jointVisibility`: per-joint visible sample fraction and mean confidence, null if never visible. A joint needs both model presence and visibility >=0.65 and an in-frame finite coordinate.
- `metrics`: each measurement is `{value: number|null, unit, reason, coverage, confidence, sampleCount? , validDurationSec?}`. Missing is null with a reason, never zero/bad form. Coverage is a sampled-frame fraction, not continuous tracking certainty. Confidence is model joint confidence, not a calibrated accuracy probability.
- `observations`: timestamped aggregate estimates `{metric,timestampSec,intervalSec:[start,end],estimate,unit,confidence}`. No evidence interval extends beyond usable timestamps.
- `pointer`, `limitations`: a conservative framing pointer and explicit image-plane limitations; no medical or prescriptive universal-angle claims.

Measurements use aspect-corrected image coordinates and visible shoulder/hip torso length as body scale. At least three supported observations spanning 0.25 seconds are needed. Side views often occlude the far joints; those metrics correctly stay missing.

| Key | Meaning | Unit / limitation |
| --- | --- | --- |
| armBalance | Left share of simultaneous visible hand travel relative to each shoulder | left_travel_fraction; only paired opportunities, no chart-demand adjustment or universal symmetry target |
| relativeHandActivity | Median average per-hand relative projected travel / actual adjacent timestamp interval | torso_lengths_per_second; NOT m/s, power, peak fist velocity or verified punch speed |
| guard | Fraction of visible hand samples within 0.7 torso lengths of their shoulder | visible_sample_fraction; shoulder-proximity proxy, NOT proven guard return/boxing correctness |
| lean | Median signed shoulder-to-hip midpoint inclination from image vertical | projected_degrees; lateral in front view / projected lean in side view, not medical posture |
| hipDrop | Median positive hip lowering from confirmed standing baseline while ankles/scale stay stable | baseline_torso_lengths; not squat depth or clinical knee/spine assessment |

Temporal pairs require both wrists and torso scale, no more than 0.75 seconds apart. Large source/body-scale/position jumps are excluded, not interpolated. Stillness can produce zero activity but cannot invent a left/right travel balance. Tracking lost to a headset, rotation or occlusion is not punished.

## Previous workouts

`compareWorkoutVideoAnalyses(current, previous, {sameOwner:true,sameSetup:true,sameMode:true})` returns same-unit scalar deltas only for matching view, metric version and model identity and usable analyses. The parent store must establish all flags from authoritative retained owned records, not request claims; absence defaults to noncomparable. Match camera mirror/orientation/setup as part of sameSetup. No score or automatic improvement label is returned. Keep only the approved retained workouts; deletion/replacement removes comparison inputs/references. This helper does not create history or authorize access.

## Focused checks and evidence limits

```sh
python3 test/workout_pose_metrics_test.py
node test/workout-video-analysis.test.js
python3 test/workout_video_runtime_test.py
npm test
```

Geometry tests use synthetic landmarks. Wrapper tests use a fake child solely for process protocol. Neither is real-model or installed acceptance. The runtime check generates an actual tiny silent black MP4 using ffmpeg and invokes the actual Python CLI. With a prepared runtime it verifies real-model no-pose handling; without one it verifies the missing-runtime response, then explicitly skips inference acceptance. Run it with the prepared Python and optionally `AEROBEAT_POSE_MODEL=/absolute/model.task`.

## Actual local CPU result (December 3)

The prepared Python ran `test/workout_video_runtime_test.py` with `AEROBEAT_POSE_MODEL` set to this worktree's cached task. The test generated a one-second 160×120, 10fps silent black MP4 using ffmpeg; decoded it and ran the actual CPU model through both the actual Python CLI and Node→Python seam. Result: `insufficient_visibility`, `no_usable_pose_measurements`, no observations, every metric null, no truncation. The test passed without skips. This proves a real-model negative boundary, not positive person detection, form accuracy, workout throughput or installed API acceptance.

Rerun from the prepared worktree:

```sh
AEROBEAT_POSE_MODEL="$PWD/.work/pose-model/pose_landmarker_lite.task" \
  .venv/bin/python test/workout_video_runtime_test.py
```

### Model source and license

- Official versioned [Google Pose Landmarker Lite float16/1 task](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task), 5,777,746 bytes.
- SHA-256: `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`, matching the existing browser adapter's pinned model. This is the worker's actual modelVersion suffix.
- Google's [BlazePose GHUM 3D model card](https://developers.google.com/static/ml-kit/images/vision/pose-detection/pose_model_card.pdf), page2, explicitly states **Apache License, Version2.0**. The official card was downloaded and its license text inspected; source model/task artifacts are cached only, not vendored or published by this patch. MediaPipe package metadata also identifies Apache2.0.
- Package wheels came from PyPI through pip, pinned in the requirements file. The model came directly from the official Google storage URL, not a third-party mirror or account-gated API.

The earlier blank-video run did not prove positive person detection. The separately authorized private check below proves that local model boundary only. Long-workout throughput and installed API/feedback acceptance remain separate checks. Never use unapproved customer media or credentials.

## Private positive-model check (December 3)

Coordinator43415 explicitly approved the existing client CV test clip matching `flow_swing_lr6*lr12_repeat_04_take_01.mp4` for private local server analysis. It is project-owned recorded test media, **not procedural/synthetic video**, and is not approved for publication or training. No media or numerical DTO is committed. No Blender download or procedural render was attempted after the revised assignment.

The source has H264 video and AAC audio. `ffmpeg -map 0:v:0 -c:v copy -an -map_metadata -1` made ignored `.tmp/approved-fixture-silent.mp4`. ffprobe verified one video stream,414 frames,1920×1080,30fps and13.800s. Video was not trimmed, resized or re-encoded. The original container's extra0.002s was audio.

Opt-in reproduction from this checkout with an explicitly authorized silent file:

```sh
# SILENT_MEDIA is an absolute path; never pass unapproved personal media.
OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=2 node scripts/check-private-video-analysis.mjs \
  "$SILENT_MEDIA" \
  /home/derrick/.dsh/projects/aerobeat/.backend2-video-analysis/.venv/bin/python \
  /home/derrick/.dsh/projects/aerobeat/.form-recording-host/dist-integration/assets/mediapipe/pose_landmarker_lite.task \
  .tmp/positive-proof
```

The helper runs the actual CLI once and actual Node→Python seam once, asserts nonempty actual model output, writes private DTOs under ignored `.tmp`, and compares those two analyses. Comparison flags are true because both runs use the same bytes, configured model, front-view mode and synthetic local owner. This does not establish context for arbitrary retained workouts. No standing baseline is asserted. No analyzer thresholds or product code changed.

Both analyses returned schemaVersion1, metricVersion `modest2d-v1`, status `partial`, reason null, four observations and four finite metrics. Both decoded414 frames and inferred69 samples over0–13.6s, without truncation or multiple-person exclusions. Shoulders/hips were visible in all samples; wrists in68/69. Ankles were never visible; hipDrop stayed null (`standing_reference_required`). Motion metrics had63 usable pairs, coverage0.913 and confidence0.955. Confidence is model joint confidence, not calibrated accuracy. All four same-unit deltas were zero: repeatability, **not improvement**.

Runtime: MediaPipe0.10.32/OpenCV4.12.0, explicit CPU delegate, model SHA59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a. Sequential analyses took3.384s and2.992s including startup. `/usr/bin/time -v` measured6.41s combined wall time,367324KiB peak RSS and no swaps. Thread environment limits were2; these variables do not necessarily limit every native MediaPipe pool. This short clip is not a production-cost or long-workout measurement.

Private evidence: `.tmp/positive-proof/direct.json`, `node.json`, `comparison.json`; `.tmp/positive-summary.json` and `.tmp/positive-runtime.log`. Focused checks passed: helper syntax,17 geometry tests and9 Node seam tests. The parent owns actual API→processor→feedback validation. This is local positive-model seam evidence, not deployed acceptance.
