#!/usr/bin/env python3
"""Analyze one finalized local video. JSON stdout; diagnostics never include media/poses."""
import argparse
import contextlib
import hashlib
import json
import math
from pathlib import Path
import sys
import time

from workout_pose_metrics import METRIC_VERSION, summarize

BASE_FPS = 2
BURST_FPS = 10
BURST_HALF_WIDTH_SEC = 0.75
MAX_SOURCE_SECONDS = 3600
MAX_SAMPLES = 36001  # Entire 60min at 10Hz, including the time3600 boundary.
MAX_DECODED_FRAMES = 1000000  # More than 60min of native 240fps video.
MAX_WALL_SECONDS = 7200
MAX_SCORED_HITS = 1000000
MAX_EVENT_BYTES = 32 * 1024 * 1024
EPSILON = 1e-6


def unavailable(view, reason):
    return {"schemaVersion": 1, "metricVersion": METRIC_VERSION, "modelVersion": None,
            "status": "unavailable", "reason": reason, "view": view, "observations": []}


def sampling_targets(scored_hit_times_ms=None, max_seconds=MAX_SOURCE_SECONDS):
    """Fixed video-zero grids, not invented events. Returns (second, baseline, burst).

    Windows are merged before selecting global 100ms ticks. Baseline ticks remain
    every500ms, including outside every burst. A target is not an inferred frame.
    """
    if not isinstance(max_seconds, (int, float)) or not math.isfinite(max_seconds) or max_seconds < 0:
        raise ValueError("invalid_duration_bound")
    max_seconds = min(max_seconds, MAX_SOURCE_SECONDS)
    if scored_hit_times_ms is not None:
        if not isinstance(scored_hit_times_ms, list) or len(scored_hit_times_ms) > MAX_SCORED_HITS:
            raise ValueError("invalid_scored_hit_times")
        for value in scored_hit_times_ms:
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
                raise ValueError("invalid_scored_hit_times")
    windows = []
    for value in scored_hit_times_ms or []:
        center = value / 1000
        start, end = max(0, center - BURST_HALF_WIDTH_SEC), min(max_seconds, center + BURST_HALF_WIDTH_SEC)
        if max_seconds > 0 and start <= end:
            windows.append((start, end))
    merged = []
    for start, end in sorted(windows):
        if merged and start <= merged[-1][1] + EPSILON:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    last_tick = math.floor(max_seconds * BURST_FPS + EPSILON) if max_seconds > 0 else -1
    baseline = set(range(0, last_tick + 1, BURST_FPS // BASE_FPS))
    burst = set()
    for start, end in merged:
        first = max(0, math.ceil(start * BURST_FPS - EPSILON))
        last = min(last_tick, math.floor(end * BURST_FPS + EPSILON))
        burst.update(range(first, last + 1))
    targets = [(tick / BURST_FPS, tick in baseline, tick in burst) for tick in sorted(baseline | burst)]
    return targets, {"policy": "whole-workout-scored-hit-v2", "baselineFps": BASE_FPS,
                     "burstFps": BURST_FPS, "burstHalfWindowSec": BURST_HALF_WIDTH_SEC,
                     "scoredHitEvents": "unavailable" if scored_hit_times_ms is None else ("provided" if scored_hit_times_ms else "provided_empty"),
                     "scoredHitCount": len(scored_hit_times_ms) if scored_hit_times_ms is not None else None,
                     "mergedBurstWindows": len(merged), "maxSourceSeconds": max_seconds,
                     "maxSourceTargetFrames": len(targets)}


def take_targets(targets, index, timestamp):
    """Consume due targets once per actual native frame, even if it spans many ticks."""
    start = index
    baseline = burst = False
    while index < len(targets) and targets[index][0] <= timestamp + EPSILON:
        baseline = baseline or targets[index][1]
        burst = burst or targets[index][2]
        index += 1
    return index, baseline, burst, index - start


def analyze(media_path, view, model_path, mirrored=False, standing_baseline_sec=None,
            scored_hit_times_ms=None, max_samples=MAX_SAMPLES, max_decoded_frames=MAX_DECODED_FRAMES,
            max_seconds=MAX_SOURCE_SECONDS, max_wall_seconds=MAX_WALL_SECONDS, max_width=640,
            analysis_end_ms=None):
    """Sequential decode of the trusted logical window, never rewriting physical media."""
    if view not in ("front", "side"):
        raise ValueError("invalid_view")
    if analysis_end_ms is not None and (isinstance(analysis_end_ms, bool) or
            not isinstance(analysis_end_ms, (int, float)) or not math.isfinite(analysis_end_ms) or
            not 0 <= analysis_end_ms <= MAX_SOURCE_SECONDS * 1000):
        raise ValueError("invalid_analysis_end")
    cutoff_reason = "duration_limit"
    if analysis_end_ms is not None and analysis_end_ms / 1000 <= min(max_seconds, MAX_SOURCE_SECONDS):
        max_seconds = analysis_end_ms / 1000
        cutoff_reason = "analysis_end_limit"
    targets, policy = sampling_targets(scored_hit_times_ms, max_seconds)
    max_seconds = policy["maxSourceSeconds"]
    policy["analysisEndMs"] = analysis_end_ms
    if max_seconds == 0:
        # No model/hash/media access: even native frame0 lies outside an empty window.
        return {**unavailable(view, "empty_analysis_window"), "sampling": {
            **policy, "sampledFrames": 0, "decodedFrames": 0,
            "firstTimestampSec": None, "lastTimestampSec": None,
            "firstDecodedTimestampSec": None, "lastDecodedTimestampSec": None,
            "sampledBaselineFrames": 0, "sampledBurstFrames": 0, "coalescedTargetFrames": 0,
            "maxSampleGapSec": 0, "reachedDecoderEnd": False, "truncated": True,
            "stopReason": cutoff_reason, "multiplePeopleFramesExcluded": 0,
            "maxSampleFrames": max_samples, "maxDecodedFrames": max_decoded_frames,
            "maxWallSeconds": max_wall_seconds, "elapsedSec": 0}}
    if not Path(media_path).is_absolute() or not Path(media_path).is_file():
        return unavailable(view, "media_unavailable")
    if not Path(model_path).is_file():
        return unavailable(view, "mediapipe_model_missing")
    try:
        import cv2
    except ImportError:
        return unavailable(view, "opencv_unavailable")
    try:
        import mediapipe as mp
        from mediapipe.tasks.python import vision
        from mediapipe.tasks.python.core.base_options import BaseOptions
    except ImportError:
        return unavailable(view, "mediapipe_unavailable")
    try:
        model_version = "mediapipe-pose-task-sha256:" + hashlib.sha256(Path(model_path).read_bytes()).hexdigest()
        options = vision.PoseLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(model_path), delegate=BaseOptions.Delegate.CPU),
            running_mode=vision.RunningMode.IMAGE, num_poses=2,
            min_pose_detection_confidence=0.65, min_pose_presence_confidence=0.65)
        processor = vision.PoseLandmarker.create_from_options(options)
    except Exception:
        return unavailable(view, "mediapipe_initialization_failed")
    capture = cv2.VideoCapture(str(media_path))
    samples, decoded, target_index, last_time, first_time = [], 0, 0, None, None
    baseline_frames = burst_frames = coalesced_targets = 0
    started = time.monotonic()
    stop_reason = None
    reached_end = False
    multiple_people = 0
    try:
        if not capture.isOpened():
            return unavailable(view, "video_decode_failed")
        while True:
            if len(samples) >= max_samples:
                stop_reason = "sample_limit"
                break
            if decoded >= max_decoded_frames:
                stop_reason = "decode_frame_limit"
                break
            if time.monotonic() - started >= max_wall_seconds:
                stop_reason = "wall_time_limit"
                break
            if not capture.grab():
                reached_end = True
                break
            decoded += 1
            timestamp = capture.get(cv2.CAP_PROP_POS_MSEC) / 1000
            if not math.isfinite(timestamp) or timestamp < 0 or (last_time is not None and timestamp <= last_time):
                stop_reason = "invalid_media_timestamps"
                break
            last_time = timestamp
            if first_time is None:
                first_time = timestamp
            if timestamp > max_seconds:
                stop_reason = cutoff_reason
                break
            next_index, baseline, burst, consumed = take_targets(targets, target_index, timestamp)
            if not consumed:
                continue
            ok, frame = capture.retrieve()
            if not ok or frame is None:
                stop_reason = "video_decode_failed"
                break
            height, width = frame.shape[:2]
            if width < 1 or height < 1:
                stop_reason = "video_decode_failed"
                break
            if width > max_width:
                frame = cv2.resize(frame, (max_width, max(1, round(height * max_width / width))))
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
            result = processor.detect(image)
            landmarks = []
            if len(result.pose_landmarks) == 1:
                landmarks = [{"x": p.x, "y": p.y, "visibility": p.visibility, "presence": p.presence}
                             for p in result.pose_landmarks[0]]
            elif len(result.pose_landmarks) > 1:
                multiple_people += 1
            samples.append({"timeSec": timestamp, "aspect": width / height, "landmarks": landmarks})
            target_index = next_index
            baseline_frames += int(baseline)
            burst_frames += int(burst)
            coalesced_targets += max(0, consumed - 1)
    except Exception:
        stop_reason = "video_inference_failed"
    finally:
        capture.release()
        processor.close()
    sampling = {**policy, "sampledFrames": len(samples), "decodedFrames": decoded,
                "firstTimestampSec": samples[0]["timeSec"] if samples else None,
                "lastTimestampSec": samples[-1]["timeSec"] if samples else None,
                "firstDecodedTimestampSec": first_time, "lastDecodedTimestampSec": last_time,
                "sampledBaselineFrames": baseline_frames, "sampledBurstFrames": burst_frames,
                "coalescedTargetFrames": coalesced_targets,
                "maxSampleGapSec": max((b["timeSec"] - a["timeSec"] for a, b in zip(samples, samples[1:])), default=0),
                "reachedDecoderEnd": reached_end, "truncated": stop_reason is not None,
                "stopReason": stop_reason, "multiplePeopleFramesExcluded": multiple_people,
                "maxSampleFrames": max_samples, "maxDecodedFrames": max_decoded_frames,
                "maxWallSeconds": max_wall_seconds, "elapsedSec": time.monotonic() - started}
    if not samples:
        return {**unavailable(view, stop_reason or "video_empty_or_undecodable"), "sampling": sampling}
    summary = summarize(samples, view, standing_baseline_sec)
    result = {"schemaVersion": 1, "metricVersion": METRIC_VERSION, "modelVersion": model_version,
              "runtimeVersion": "mediapipe:" + getattr(mp, "__version__", "unknown") + ";opencv:" + cv2.__version__,
              "view": view, "mirrored": bool(mirrored), **summary, "sampling": sampling}
    if stop_reason:
        result["status"] = "partial"
        result["reason"] = stop_reason
    return result


def read_scored_hit_times(path):
    if path is None:
        return None
    with Path(path).open("rb") as stream:
        raw = stream.read(MAX_EVENT_BYTES + 1)
    if len(raw) > MAX_EVENT_BYTES:
        raise ValueError("invalid_scored_hit_events")
    events = json.loads(raw)
    if not isinstance(events, list):
        raise ValueError("invalid_scored_hit_events")
    # Validate before opening the video/model. No fallback that quietly loses bursts.
    sampling_targets(events)
    return events


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--media-path", required=True)
    parser.add_argument("--view", required=True, choices=("front", "side"))
    parser.add_argument("--model-path", required=True)
    parser.add_argument("--mirrored", action="store_true")
    parser.add_argument("--standing-baseline-sec", type=float)
    parser.add_argument("--scored-hit-times-path")
    parser.add_argument("--analysis-end-ms", type=float)
    # Trusted operator/Node constructor setting, never read from event/job JSON.
    parser.add_argument("--max-wall-seconds", type=float, default=MAX_WALL_SECONDS)
    args = parser.parse_args()
    if not math.isfinite(args.max_wall_seconds) or args.max_wall_seconds <= 0:
        parser.error("wall budget must be positive finite seconds")
    if args.analysis_end_ms is not None and (not math.isfinite(args.analysis_end_ms) or not 0 <= args.analysis_end_ms <= MAX_SOURCE_SECONDS * 1000):
        parser.error("analysis end must be finite milliseconds within0..3600000")
    if args.standing_baseline_sec is not None and (not math.isfinite(args.standing_baseline_sec) or args.standing_baseline_sec <= 0):
        parser.error("standing baseline must be positive finite seconds")
    with contextlib.redirect_stdout(sys.stderr):
        try:
            events = read_scored_hit_times(args.scored_hit_times_path)
        except (OSError, ValueError, TypeError, OverflowError):
            result = unavailable(args.view, "scored_hit_events_invalid_or_unavailable")
        else:
            result = analyze(args.media_path, args.view, args.model_path, args.mirrored,
                             args.standing_baseline_sec, scored_hit_times_ms=events,
                             max_wall_seconds=args.max_wall_seconds, analysis_end_ms=args.analysis_end_ms)
    print(json.dumps(result, allow_nan=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
