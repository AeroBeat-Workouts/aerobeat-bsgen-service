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


def unavailable(view, reason):
    return {"schemaVersion": 1, "metricVersion": METRIC_VERSION, "modelVersion": None,
            "status": "unavailable", "reason": reason, "view": view, "observations": []}


def analyze(media_path, view, model_path, mirrored=False, standing_baseline_sec=None,
            sample_fps=5, max_samples=1800, max_decoded_frames=108000, max_seconds=3600,
            max_wall_seconds=90, max_width=640):
    """Sequential container decode; bounded prefix only, never decode each upload chunk."""
    if view not in ("front", "side"):
        raise ValueError("invalid_view")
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
    # Explicit CPU; no package installation, automatic model download or GPU fallback.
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
    samples, decoded, next_time, last_time = [], 0, 0.0, None
    started = time.monotonic()
    stop_reason = None
    multiple_people = 0
    try:
        if not capture.isOpened():
            return unavailable(view, "video_decode_failed")
        # Sequential grab preserves ordering and presentation timestamps. Only selected
        # frames are retrieved/resized/inferred; native decoder work is still bounded.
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
                break
            decoded += 1
            timestamp = capture.get(cv2.CAP_PROP_POS_MSEC) / 1000
            if not math.isfinite(timestamp) or timestamp < 0 or (last_time is not None and timestamp <= last_time):
                stop_reason = "invalid_media_timestamps"
                break
            last_time = timestamp
            if timestamp > max_seconds:
                stop_reason = "duration_limit"
                break
            if timestamp + 1e-6 < next_time:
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
            # Never pick an arbitrary person from a multi-person frame.
            landmarks = []
            if len(result.pose_landmarks) == 1:
                landmarks = [{"x": p.x, "y": p.y, "visibility": p.visibility, "presence": p.presence}
                             for p in result.pose_landmarks[0]]
            elif len(result.pose_landmarks) > 1:
                multiple_people += 1
            samples.append({"timeSec": timestamp, "aspect": width / height, "landmarks": landmarks})
            next_time = timestamp + 1 / sample_fps
    except Exception:
        stop_reason = "video_inference_failed"
    finally:
        capture.release()
        processor.close()
    if not samples:
        return unavailable(view, stop_reason or "video_empty_or_undecodable")
    summary = summarize(samples, view, standing_baseline_sec)
    result = {"schemaVersion": 1, "metricVersion": METRIC_VERSION, "modelVersion": model_version,
              "runtimeVersion": "mediapipe:" + getattr(mp, "__version__", "unknown") + ";opencv:" + cv2.__version__,
              "view": view, "mirrored": bool(mirrored), **summary,
              "sampling": {"targetFps": sample_fps, "sampledFrames": len(samples),
                           "decodedFrames": decoded, "firstTimestampSec": samples[0]["timeSec"],
                           "lastTimestampSec": samples[-1]["timeSec"], "truncated": stop_reason is not None,
                           "stopReason": stop_reason, "multiplePeopleFramesExcluded": multiple_people,
                           "elapsedSec": time.monotonic() - started}}
    if stop_reason:
        result["reason"] = stop_reason
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--media-path", required=True)
    parser.add_argument("--view", required=True, choices=("front", "side"))
    parser.add_argument("--model-path", required=True)
    parser.add_argument("--mirrored", action="store_true")
    parser.add_argument("--standing-baseline-sec", type=float)
    args = parser.parse_args()
    if args.standing_baseline_sec is not None and (not math.isfinite(args.standing_baseline_sec) or args.standing_baseline_sec <= 0):
        parser.error("standing baseline must be positive finite seconds")
    # Keep Python library stdout out of the JSON protocol; stderr is not returned to clients.
    with contextlib.redirect_stdout(sys.stderr):
        result = analyze(args.media_path, args.view, args.model_path, args.mirrored, args.standing_baseline_sec)
    print(json.dumps(result, allow_nan=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
