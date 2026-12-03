"""Actual finalized tiny silent-video CLI check. No synthetic landmarks stand in for a model.

Run with a prepared Python to exercise actual MediaPipe, otherwise runtime inference
is explicitly skipped after checking the real CLI's missing-runtime response.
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
DEFAULT_MODEL = ROOT.parent / "aerobeat-vendor-mediapipe-python/models/pose_landmarker_lite.task"


class VideoRuntime(unittest.TestCase):
    @unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg required to generate the silent video")
    def test_actual_generated_video(self):
        model = Path(os.environ.get("AEROBEAT_POSE_MODEL", str(DEFAULT_MODEL)))
        if not model.is_file():
            self.skipTest("existing vendor task asset not found; set AEROBEAT_POSE_MODEL")
        with tempfile.TemporaryDirectory(prefix="aerobeat-video-analysis-") as directory:
            video = Path(directory) / "silent-black.mp4"
            subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i",
                            "color=c=black:s=160x120:r=10:d=1", "-an", "-c:v", "mpeg4", str(video)],
                           check=True, timeout=20, capture_output=True)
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
            self.assertTrue(dto["modelVersion"].startswith("mediapipe-pose-task-sha256:"))
            self.assertGreaterEqual(dto["sampling"]["sampledFrames"], 3)
            self.assertFalse(dto["sampling"]["truncated"])
            self.assertTrue(all(metric["value"] is None for metric in dto["metrics"].values()))
            print("Actual blank-video decode + real model no-pose result verified; not positive-pose/installed acceptance")
            print(json.dumps({key: dto[key] for key in ("status", "reason", "modelVersion", "runtimeVersion", "sampling")}, sort_keys=True))


if __name__ == "__main__":
    unittest.main()
