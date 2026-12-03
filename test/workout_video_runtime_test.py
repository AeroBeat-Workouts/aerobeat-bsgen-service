"""Actual generated silent-video → CPU pose checks, not positive-person/installed proof.

Requires ffmpeg and a prepared Python. Missing CV runtime is an explicit skip after
checking its truthful unavailable DTO. Never uses athlete/customer footage.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MODEL = ROOT.parent / ".form-recording-host/dist-integration/assets/mediapipe/pose_landmarker_lite.task"


@unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg required to generate silent video")
class VideoRuntime(unittest.TestCase):
    def check_video(self, video):
        model = Path(os.environ.get("AEROBEAT_POSE_MODEL", str(DEFAULT_MODEL)))
        if not model.is_file():
            self.skipTest("existing compiled project task asset not found; set AEROBEAT_POSE_MODEL")
        self.assertGreater(video.stat().st_size, 0)
        process = subprocess.run([sys.executable, str(ROOT / "scripts/analyze-workout-video.py"),
                                  "--media-path", str(video), "--view", "front", "--model-path", str(model)],
                                 check=True, timeout=120, capture_output=True, text=True)
        dto = json.loads(process.stdout)
        self.assertEqual(dto["schemaVersion"], 1)
        self.assertEqual(dto["metricVersion"], "modest2d-v1")
        self.assertEqual(dto["view"], "front")
        self.assertEqual(dto["observations"], [])
        if shutil.which("node"):
            # Exercise the actual Node → Python product seam with the same file/runtime.
            module = (ROOT / "src/domain/workout-video-analysis.js").as_uri()
            source = ("import {createWorkoutVideoAnalyzer} from " + json.dumps(module) + ";"
                      "const worker=createWorkoutVideoAnalyzer(" + json.dumps({"python": sys.executable, "modelPath": str(model)}) + ");"
                      "console.log(JSON.stringify(await worker.analyze(" + json.dumps({"mediaPath": str(video), "view": "front"}) + ")));" )
            wrapped = subprocess.run(["node", "--input-type=module", "-e", source], check=True,
                                     timeout=125, capture_output=True, text=True)
            wrapped_dto = json.loads(wrapped.stdout)
            self.assertEqual(wrapped_dto["status"], dto["status"])
            self.assertEqual(wrapped_dto["reason"], dto["reason"])
            self.assertEqual(wrapped_dto["observations"], [])
        if dto["status"] == "unavailable":
            self.assertIn(dto["reason"], ("opencv_unavailable", "mediapipe_unavailable", "mediapipe_initialization_failed"))
            print("Actual video CLI missing-runtime response verified:", dto["reason"])
            self.skipTest("real-model acceptance unavailable: " + dto["reason"])
        self.assertEqual(dto["status"], "insufficient_visibility")
        self.assertEqual(dto["reason"], "no_usable_pose_measurements")
        self.assertTrue(dto["modelVersion"].startswith("mediapipe-pose-task-sha256:"))
        self.assertEqual(dto["sampling"]["decodedFrames"], 10)
        self.assertGreaterEqual(dto["sampling"]["sampledFrames"], 3)
        self.assertFalse(dto["sampling"]["truncated"])
        self.assertTrue(all(metric["value"] is None for metric in dto["metrics"].values()))
        print("Actual generated", video.suffix, "decode + real model no-pose result; not positive-person/installed acceptance")
        print(json.dumps({key: dto[key] for key in ("status", "reason", "modelVersion", "runtimeVersion", "sampling")}, sort_keys=True))

    def test_actual_generated_mp4(self):
        with tempfile.TemporaryDirectory(prefix="aerobeat-video-analysis-") as directory:
            video = Path(directory) / "silent-black.mp4"
            subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i",
                            "color=c=black:s=160x120:r=10:d=1", "-an", "-c:v", "mpeg4", str(video)],
                           check=True, timeout=20, capture_output=True)
            self.check_video(video)

    def test_actual_generated_fragmented_streaming_webm(self):
        with tempfile.TemporaryDirectory(prefix="aerobeat-video-analysis-") as directory:
            # A real streaming WebM with multiple clusters and no final seekable index.
            # Fragment boundaries are deliberately not standalone decodable files.
            stream = subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i",
                                     "color=c=black:s=160x120:r=10:d=1", "-an", "-c:v", "libvpx-vp9",
                                     "-g", "2", "-f", "webm", "-live", "1", "-cluster_time_limit", "200", "pipe:1"],
                                    check=True, timeout=20, capture_output=True).stdout
            self.assertGreaterEqual(stream.count(b"\x1f\x43\xb6\x75"), 2)
            fragments = []
            for index, offset in enumerate(range(0, len(stream), 127)):
                part = Path(directory) / f"fragment-{index:04d}.part"
                part.write_bytes(stream[offset:offset + 127])
                fragments.append(part)
            self.assertGreater(len(fragments), 1)
            video = Path(directory) / "finalized-silent-black.webm"
            with video.open("wb") as finalized:
                for part in fragments:
                    finalized.write(part.read_bytes())
            self.assertEqual(video.read_bytes(), stream)
            self.check_video(video)
            print("Streaming WebM:", len(fragments), "ordered byte fragments; generated fixture, NOT browser MediaRecorder proof")


if __name__ == "__main__":
    unittest.main()
