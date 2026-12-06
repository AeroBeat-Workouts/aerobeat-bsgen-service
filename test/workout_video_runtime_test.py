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
    def check_video(self, video, decoded_frames=10, sampled_frames=2, scored_hit_times_ms=None):
        model = Path(os.environ.get("AEROBEAT_POSE_MODEL", str(DEFAULT_MODEL)))
        if not model.is_file():
            self.skipTest("existing compiled project task asset not found; set AEROBEAT_POSE_MODEL")
        self.assertGreater(video.stat().st_size, 0)
        args = [sys.executable, str(ROOT / "scripts/analyze-workout-video.py"),
                "--media-path", str(video), "--view", "front", "--model-path", str(model),
                "--max-wall-seconds", "3595"]
        if scored_hit_times_ms is not None:
            event_path = video.parent / "events.json"
            event_path.write_text(json.dumps(scored_hit_times_ms))
            event_path.chmod(0o600)
            args.extend(["--scored-hit-times-path", str(event_path)])
        process = subprocess.run(args, check=True, timeout=120, capture_output=True, text=True)
        self.assertNotIn(str(video), process.stdout)
        dto = json.loads(process.stdout)
        self.assertEqual(dto["schemaVersion"], 1)
        self.assertEqual(dto["metricVersion"], "modest2d-v2")
        self.assertEqual(dto["view"], "front")
        self.assertEqual(dto["observations"], [])
        if shutil.which("node"):
            # Exercise the actual Node → Python product seam with the same file/runtime.
            module = (ROOT / "src/domain/workout-video-analysis.js").as_uri()
            analysis_input = {"mediaPath": str(video), "view": "front"}
            if scored_hit_times_ms is not None:
                analysis_input["scoredHitTimesMs"] = scored_hit_times_ms
            source = ("import {createWorkoutVideoAnalyzer} from " + json.dumps(module) + ";"
                      "const worker=createWorkoutVideoAnalyzer(" + json.dumps({"python": sys.executable, "modelPath": str(model), "timeoutMs": 3600000}) + ");"
                      "console.log(JSON.stringify(await worker.analyze(" + json.dumps(analysis_input) + ")));" )
            wrapped = subprocess.run(["node", "--input-type=module", "-e", source], check=True,
                                     timeout=125, capture_output=True, text=True)
            wrapped_dto = json.loads(wrapped.stdout)
            self.assertEqual(wrapped_dto["status"], dto["status"])
            self.assertEqual(wrapped_dto["reason"], dto["reason"])
            self.assertEqual(wrapped_dto["observations"], [])
            if "sampling" in dto:
                self.assertEqual(wrapped_dto["sampling"]["sampledFrames"], sampled_frames)
                self.assertEqual(wrapped_dto["sampling"]["maxWallSeconds"], 3595)
                self.assertEqual(wrapped_dto["sampling"]["scoredHitEvents"], dto["sampling"]["scoredHitEvents"])
            self.assertNotIn(str(video), wrapped.stdout)
        if dto["status"] == "unavailable":
            self.assertIn(dto["reason"], ("opencv_unavailable", "mediapipe_unavailable", "mediapipe_initialization_failed"))
            print("Actual video CLI missing-runtime response verified:", dto["reason"])
            self.skipTest("real-model acceptance unavailable: " + dto["reason"])
        self.assertEqual(dto["status"], "insufficient_visibility")
        self.assertEqual(dto["reason"], "no_usable_pose_measurements")
        self.assertEqual(dto["modelVersion"], "mediapipe-pose-task-sha256:59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a")
        self.assertEqual(dto["sampling"]["decodedFrames"], decoded_frames)
        self.assertEqual(dto["sampling"]["sampledFrames"], sampled_frames)
        self.assertEqual(dto["sampling"]["baselineFps"], 2)
        self.assertEqual(dto["sampling"]["burstFps"], 10)
        availability = "unavailable" if scored_hit_times_ms is None else ("provided" if scored_hit_times_ms else "provided_empty")
        self.assertEqual(dto["sampling"]["scoredHitEvents"], availability)
        self.assertEqual(dto["sampling"]["maxWallSeconds"], 3595)
        self.assertTrue(dto["sampling"]["reachedDecoderEnd"])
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

    def test_actual_generated_nonblank_baseline_and_scored_hit_burst(self):
        with tempfile.TemporaryDirectory(prefix="aerobeat-video-analysis-") as directory:
            video = Path(directory) / "silent-nonblank-pattern.mp4"
            subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i",
                            "testsrc2=size=160x120:rate=10:duration=2", "-an", "-c:v", "mpeg4", str(video)],
                           check=True, timeout=20, capture_output=True)
            pixels = subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-i", str(video),
                                     "-frames:v", "1", "-pix_fmt", "gray", "-f", "rawvideo", "pipe:1"],
                                    check=True, timeout=20, capture_output=True).stdout
            self.assertGreater(max(pixels), min(pixels))
            self.check_video(video, decoded_frames=20, sampled_frames=4, scored_hit_times_ms=[])
            self.check_video(video, decoded_frames=20, sampled_frames=16, scored_hit_times_ms=[1000])
            print("Nonblank generated pattern: actual CPU baseline4 vs scored-hit16 inferences; NOT positive-person proof")

    def test_actual_generated_nonblank_analysis_cutoff(self):
        model = Path(os.environ.get("AEROBEAT_POSE_MODEL", str(DEFAULT_MODEL)))
        if not model.is_file():
            self.skipTest("existing project task asset required")
        with tempfile.TemporaryDirectory(prefix="aerobeat-video-analysis-") as directory:
            video, events = Path(directory) / "raw-pattern.mp4", Path(directory) / "events.json"
            subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i",
                            "testsrc2=size=160x120:rate=10:duration=2", "-an", "-c:v", "mpeg4", str(video)],
                           check=True, timeout=20, capture_output=True)
            original = video.read_bytes()
            probe_args = ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(video)]
            probe = subprocess.run(probe_args, check=True, timeout=20, capture_output=True).stdout
            self.assertEqual(float(json.loads(probe)["format"]["duration"]), 2)
            events.write_text("[1000]")  # Explicit synthetic policy event, not athlete game data.
            events.chmod(0o600)
            for end_ms, decoded, sampled in ((750, 9, 6), (0, 0, 0)):
                args = [sys.executable, str(ROOT / "scripts/analyze-workout-video.py"), "--media-path", str(video),
                        "--view", "front", "--model-path", str(model), "--max-wall-seconds", "3595",
                        "--scored-hit-times-path", str(events), "--analysis-end-ms", str(end_ms)]
                direct = subprocess.run(args, check=True, timeout=120, capture_output=True, text=True)
                module = (ROOT / "src/domain/workout-video-analysis.js").as_uri()
                config = {"python": sys.executable, "modelPath": str(model), "timeoutMs": 3600000}
                item = {"mediaPath": str(video), "view": "front", "scoredHitTimesMs": [1000], "analysisEndMs": end_ms}
                source = ("import {createWorkoutVideoAnalyzer} from " + json.dumps(module) + ";"
                          "console.log(JSON.stringify(await createWorkoutVideoAnalyzer(" + json.dumps(config)
                          + ").analyze(" + json.dumps(item) + ")));" )
                wrapped = subprocess.run(["node", "--input-type=module", "-e", source], check=True,
                                         timeout=125, capture_output=True, text=True)
                for process in (direct, wrapped):
                    self.assertNotIn(str(video), process.stdout)
                    self.assertNotIn(str(events), process.stdout)
                    dto = json.loads(process.stdout)
                    self.assertEqual(dto["metricVersion"], "modest2d-v2")
                    self.assertEqual(dto["observations"], [])
                    sampling = dto["sampling"]
                    self.assertEqual(sampling["analysisEndMs"], end_ms)
                    self.assertEqual(sampling["decodedFrames"], decoded)
                    self.assertEqual(sampling["sampledFrames"], sampled)
                    self.assertEqual(sampling["maxWallSeconds"], 3595)
                    self.assertTrue(sampling["truncated"])
                    self.assertFalse(sampling["reachedDecoderEnd"])
                    self.assertEqual(sampling["stopReason"], "analysis_end_limit")
                    if end_ms:
                        self.assertEqual((dto["status"], dto["reason"]), ("partial", "analysis_end_limit"))
                        self.assertLessEqual(sampling["lastTimestampSec"], 0.75)
                        self.assertEqual(sampling["lastDecodedTimestampSec"], 0.8)
                        self.assertEqual(dto["modelVersion"], "mediapipe-pose-task-sha256:59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a")
                        self.assertTrue(all(metric["value"] is None for metric in dto["metrics"].values()))
                    else:
                        self.assertEqual((dto["status"], dto["reason"]), ("unavailable", "empty_analysis_window"))
                        self.assertIsNone(dto["modelVersion"])
                        self.assertIsNone(sampling["lastTimestampSec"])
                        self.assertIsNone(sampling["lastDecodedTimestampSec"])
                print("Actual2s pattern cutoff", end_ms, "ms:", decoded, "decoded/", sampled, "inferred; raw duration remains2s")
            self.assertEqual(video.read_bytes(), original)
            self.assertEqual(subprocess.run(probe_args, check=True, timeout=20, capture_output=True).stdout, probe)


if __name__ == "__main__":
    unittest.main()
