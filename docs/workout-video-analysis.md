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

Approved sampling policy: **2fps baseline across the accepted logical window, plus10fps in ±0.75s windows around actual scored hits**, up to60min. Both grids start at video time0. Overlapping windows are merged; baseline targets are never removed outside bursts. The first native frame at/after a due target is selected once, consuming any other due targets on that frame. Low native frame rates therefore coalesce targets rather than inventing/interpolating frames. Actual source end naturally limits all targets; windows are also clipped to the accepted0–3600s horizon. `maxSourceTargetFrames`/`mergedBurstWindows` describe that planning horizon, not a claim that a short clip lasts60min.

Node input adds optional `scoredHitTimesMs:number[]`, already relative to this video's start. The processor projects authoritative session-wall scored events through the actual per-view camera origin and encoder pauses exactly once. Events during encoder pauses are dropped; an unknown pause clock permits baseline only. This module does not invent events, infer them from video or apply another clock transform. Omitted means events unavailable; `[]` means supplied but empty. Both run whole-source baseline only and report that distinction. Supplied finite numbers (including duplicates/out-of-range times) are accepted; only intersecting windows select frames. More than1,000,000 events or invalid values are rejected, never quietly dropped. Node writes supplied arrays into its own private0600 temporary JSON file, passes `--scored-hit-times-path`, and removes it afterward. The Python CLI accepts the same array file, maximum32MiB; missing/invalid supplied files return `scored_hit_events_invalid_or_unavailable`, not a silent baseline fallback. No raw event times, landmarks or private paths are emitted in the result.

**Optional trusted logical cutoff:** `.analyze({mediaPath,view,scoredHitTimesMs,analysisEndMs})` accepts a finite number from0 to3600000 milliseconds relative to video start. The processor—not the request/job body—projects the logical ended-session boundary into video time using the same camera-origin and encoder-pause clock as scored hits. Start with the lesser of elapsed session time and its configured cap. Subtract the camera offset and paused wall-time overlap up to that boundary, including a partial pause if the session ends during it. Clamp to zero and3600000; actual decoder EOF independently bounds the observed frames. For example, a10s session, camera starting at1s and encoder pause from5s to7s has a7s video cutoff; ending at6s inside that pause gives4s. Unknown pause clocks remain baseline-only and must conservatively exclude known raw tail rather than inventing alignment. CPU consumes this final scalar unchanged. Node forwards `--analysis-end-ms`; absence preserves the default3600s hard ceiling. Both sampling grids are clipped. No analysis-start feature or metric-version change is introduced.

Zero produces `unavailable/empty_analysis_window`, zero targets/decoded/sampled frames and null first/last timestamps, without opening media/model or inferring native frame0. It reports `truncated:true`, `stopReason:analysis_end_limit`, `reachedDecoderEnd:false`, never pretend full-source coverage. For positive cutoffs, the first decoded timestamp beyond the bound stops before inference with `analysis_end_limit`; existing resource limits may stop first with their own honest reason. Even a positive window containing no native frame retains actual decoded metadata and null sampled timestamps.

**Physical capture is separate.** The authoritative15s raw capture/packet-clock grace does not extend analysis beyond the logical cap or3600s. No media is rewritten. Preserve the parent's actual probed/capture duration separately: `sampling.analysisEndMs` and `maxSourceSeconds` describe the allowed analysis horizon, while first/last decoded and sampled timestamps describe actual observations, not full capture length. A decoded boundary-check frame can be past the cutoff but is never inferred. Video durability/finalization and the monthly analysis-only budget belong to the parent; an analysis cutoff/failure does not authorize dropping the recording.

Default capacity is36,001 samples (all60min at10Hz including the3600s endpoint),1,000,000 decoded native frames (more than60min at240fps),3600 source seconds and640-pixel inference width. The old1800-sample prefix cap is gone. These are finite work bounds, not proof every possible input/hardware can finish. Actual limits/decode/inference failures produce `truncated:true`, a stop reason and `partial` when samples survive; a killed child/no surviving result is explicitly unavailable. Feedback intervals and coverage describe only actual observations. No throughput/ETA/cost promise is made; parent must run its actual one/two-view30min rebenchmark before launch.

**Time budget is trusted operator configuration, never public recipe/job input.** `createWorkoutVideoAnalyzer({timeoutMs})` controls the outer process timer and forwards `--max-wall-seconds=(timeoutMs-min(5000,timeoutMs/10))/1000` to Python. Thus a trusted1h timeout gives3595s inner work plus5s shutdown margin, not90s or a fixed10min guess. The default outer timeout remains7,320,000ms (inner7315s); direct Python CLI defaults to7200s unless its trusted `--max-wall-seconds` is supplied. The worker CLI owner maps `AEROBEAT_RECORDING_ANALYSIS_TIMEOUT_MS` to that constructor; `.analyze()` has no timeout override. Source duration stays capped at60min independently. This module does not provision/enforce cloud concurrency, queues, no-idle operation or the owner's monthly cost constraint.

## Result DTO (schemaVersion 1, metricVersion modest2d-v2)

- `status`: `partial` when a modest measurement is supported or processing stops after some samples; `insufficient_visibility` when inference finishes but no measurement is usable; `unavailable` when no result survives. No fake `ready` result is synthesized.
- `reason`: stable missing-runtime/failure/cap code, or null. Missing dependencies are `opencv_unavailable` or `mediapipe_unavailable`. Missing model is `mediapipe_model_missing`. No usable observations is `no_usable_pose_measurements`.
- `modelVersion`: SHA-256 identity of the actual task asset; `runtimeVersion` names the actual package versions when inference ran. The model pin and geometry are unchanged; v2 changes the sampling distribution and must not compare with v1.
- `view`: `front` or `side`; `mirrored`: supplied source metadata. Views are independent; there is no camera fusion or metric 3D.
- `sampling`: policy, baselineFps, burstFps, burstHalfWindowSec; scoredHitEvents (`unavailable`, `provided_empty`, `provided`) and supplied count; sampledFrames, sampledBaselineFrames, sampledBurstFrames (may overlap), coalescedTargetFrames; actual decoded/sample counts, first/last decoded and sampled timestamps, maxSampleGapSec, reachedDecoderEnd, truncated/stopReason, actual work bounds, excluded multiple-person count and elapsedSec. Planned targets are not observed frames, and decoder EOF is not a continuous-tracking or positive-person claim.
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
python3 test/workout_video_sampling_test.py
node test/workout-video-analysis.test.js
python3 test/workout_video_runtime_test.py
npm test
```

Geometry tests use synthetic landmarks. Wrapper tests use a fake child solely for process protocol. Neither is real-model or installed acceptance. The runtime checks generate actual tiny silent black MP4 and fragmented streaming WebM containers using ffmpeg and invoke the actual Python CLI and Node seam. With a prepared runtime they verify real-model no-pose handling; without one they verify the missing-runtime response, then explicitly skip inference acceptance. Run it with the prepared Python and optionally `AEROBEAT_POSE_MODEL=/absolute/model.task`.

## Trusted cutoff CPU boundary (December 3)

Current focused checks pass:17 sampling/native-loop source cases (6 new cutoff cases),17 unchanged-geometry cases and20 Node process/privacy/budget cases (4 new). Source-only regression proof includes camera+1000ms/3599s cutoff, lower cap cropping baseline AND bursts, zero with no media/model access, invalid values, no native frame before the cutoff, absent/default3600s and ignored raw grace. No long replay or installed acceptance is implied.

One selected actual cutoff test passed/no skips in1.963s: generated2s nonblank pattern through actual CLI AND Node→Python, pinned CPU model unchanged. At750ms cutoff:9 decoded boundary-check frames/6 inferred, last decoded0.8s, last sampled≤0.75s, partial/analysis_end_limit and nullmetrics/no observations. At0ms:0 decoded/0 inferred, unavailable/empty_analysis_window, no model identity or timestamps. Both report3595s trusted wall budget, truncatedtrue/EOFfalse. Original media bytes and ffprobe2s physical duration remain unchanged. Only this small actual boundary was run for the followup, not the entire runtime suite or a long/paid benchmark.

Reproduce the selected check: `python3 test/workout_video_runtime_test.py VideoRuntime.test_actual_generated_nonblank_analysis_cutoff -v` using the already prepared own runtime/model.

### Earlier v2 CPU boundary (31e2636, December 3)

Focused checks pass:11 sampling/worker-loop regressions,17 unchanged-geometry cases,16 Node process/privacy/comparison cases, and3 actual local CPU runtime cases (no skips). The first two groups use synthetic data/fake native interfaces and the Node cases use fake children: source-only, not model acceptance. The real-model tests use only generated video in the existing own `.venv` and the same official model SHA below.

Actual silent black MP4 and fragmented WebM each decode10 native frames/infer2 baseline frames. A generated nonblank2s160×12010fps color-pattern MP4 decodes20 frames: supplied-empty events infer4 baseline frames, while the synthetic scored-hit test input `[1000]` adds the actual policy window and infers16 frames (4 baseline/15 burst,3 shared). This is explicit synthetic event input for a policy test, not fabricated athlete game data. CLI and actual Node→Python agree, report decoder end/no truncation, `insufficient_visibility`/`no_usable_pose_measurements`, no observations and null metrics. Each actual Node constructor used a trusted1h timeout; both real seams report3595s inner budget, confirming operator-budget forwarding without waiting an hour. Combined real tests8.697s, not a workout ETA. This is nonblank real-model negative-boundary proof, not positive-person detection or form accuracy.

Parent next pairs its authoritative event/view-offset plumbing, rebuilds the final image, updates image smoke expectations to `modest2d-v2`/2fps baseline, runs the private storage small flow and actual one/two-view30min replay benchmark. None of those integration/throughput/paid-launch checks is claimed here.

### Historical v1 CPU boundary (1e2fc96, December 3)
The following earlier measurements predate the approved adaptive distribution:

The prepared Python ran `test/workout_video_runtime_test.py` against the existing compiled project model read-only at `../.form-recording-host/dist-integration/assets/mediapipe/pose_landmarker_lite.task`. This is now the runtime test's default; `AEROBEAT_POSE_MODEL` can override it. Actual measured size is 5,777,746 bytes and SHA-256 matches the official/browser pin below. No new model download is needed.

The two tests generate one-second 160×120, 10fps silent black videos using ffmpeg: MPEG-4 MP4 and live VP9 WebM. The streaming WebM has multiple real clusters, no final seekable index, and is split into seven 127-byte-or-shorter parts before ordered reassembly into one finalized container. Neither test decodes individual parts. Both actual finalized containers decode 10 frames and run 5 actual CPU inferences at0–0.8s through both the Python CLI and Node→Python seam. Results: `insufficient_visibility`, `no_usable_pose_measurements`, no observations, every metric null, no truncation. Both tests pass without skips (3.283s combined). Observed direct worker-loop times were0.063s for this blank WebM and0.080s for this blank MP4; these exclude model initialization and are NOT a workout-throughput/ETA benchmark.

This proves real-model negative boundaries, not positive person detection, form accuracy, actual browser MediaRecorder output, workout throughput or installed API acceptance.

Rerun from the prepared worktree:

```sh
AEROBEAT_POSE_MODEL="$PWD/../.form-recording-host/dist-integration/assets/mediapipe/pose_landmarker_lite.task" \
  .venv/bin/python test/workout_video_runtime_test.py
```

### Model source and license

- Official versioned [Google Pose Landmarker Lite float16/1 task](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task), 5,777,746 bytes.
- SHA-256: `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`, matching the existing browser adapter's pinned model. This is the worker's actual modelVersion suffix.
- Google's [BlazePose GHUM 3D model card](https://developers.google.com/static/ml-kit/images/vision/pose-detection/pose_model_card.pdf), page2, explicitly states **Apache License, Version2.0**. The official card was downloaded and its license text inspected; source model/task artifacts are cached only, not vendored or published by this patch. MediaPipe package metadata also identifies Apache2.0.
- Package wheels came from PyPI through pip, pinned in the requirements file. The model came directly from the official Google storage URL, not a third-party mirror or account-gated API.

Positive person-video analysis remains an explicit gap until an authorized synthetic-person fixture is available. Recorded project-athlete footage was not used, accessed or reclassified as synthetic. Browser-recorded WebM compatibility, long-workout CPU throughput and installed API/feedback acceptance also remain separate product checks. Use only authorized synthetic video; no customer videos or credentials.
