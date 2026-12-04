"""Source-only sampling/loop regression cases. Fake decoder/model are NOT CV proof."""
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
from types import ModuleType, SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
spec = importlib.util.spec_from_file_location("workout_video_worker", ROOT / "scripts/analyze-workout-video.py")
worker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(worker)


class Sampling(unittest.TestCase):
    def test_baseline_whole_hour_and_budgets_exceed_old_prefix(self):
        targets, meta = worker.sampling_targets()
        self.assertEqual(len(targets), 7201)
        self.assertEqual([targets[0][0], targets[-1][0]], [0, 3600])
        self.assertTrue(all(baseline and not burst for _, baseline, burst in targets))
        self.assertEqual(meta["scoredHitEvents"], "unavailable")
        self.assertGreaterEqual(worker.MAX_SAMPLES, 36001)
        self.assertGreater(worker.MAX_DECODED_FRAMES, 3600 * 240)
        self.assertGreaterEqual(worker.MAX_WALL_SECONDS, 3600)

    def test_absent_and_empty_events_do_not_fabricate_bursts(self):
        absent, a = worker.sampling_targets()
        empty, b = worker.sampling_targets([])
        self.assertEqual(absent, empty)
        self.assertEqual((a["scoredHitCount"], b["scoredHitCount"]), (None, 0))
        self.assertEqual(b["scoredHitEvents"], "provided_empty")
        self.assertEqual(a["mergedBurstWindows"], 0)

    def test_late_hit_keeps_entire_baseline_and_global_burst_grid(self):
        targets, _ = worker.sampling_targets([3599000])
        baseline = [t for t, base, _ in targets if base]
        burst = [t for t, _, dense in targets if dense]
        self.assertEqual(len(baseline), 7201)
        self.assertEqual(burst, [tick / 10 for tick in range(35983, 35998)])
        self.assertIn(1800, baseline)
        self.assertIn(3599.5, baseline)

    def test_overlaps_duplicates_order_and_boundaries(self):
        events = [1000, 0, 1000, -100, 999999999, 3600000]
        snapshot = list(events)
        targets, meta = worker.sampling_targets(events)
        self.assertEqual(events, snapshot)
        self.assertEqual(targets, worker.sampling_targets(list(reversed(events)))[0])
        self.assertEqual(len(targets), len({t for t, _, _ in targets}))
        self.assertTrue(all(0 <= t <= 3600 for t, _, _ in targets))
        self.assertEqual(meta["mergedBurstWindows"], 2)
        self.assertTrue(next(dense for t, _, dense in targets if t == 0))
        self.assertTrue(next(dense for t, _, dense in targets if t == 3600))

    def test_dense_whole_hour_fits_default_budget_without_dropping_baseline(self):
        targets, _ = worker.sampling_targets(list(range(750, 3600000, 1500)))
        self.assertEqual(len(targets), 36001)
        self.assertTrue(all(dense for _, _, dense in targets))
        self.assertEqual(sum(base for _, base, _ in targets), 7201)
        self.assertLessEqual(len(targets), worker.MAX_SAMPLES)

    def test_explicit_duration_bound_and_hard_hour_cap(self):
        targets, _ = worker.sampling_targets([-500, 1000, 1800, 9000], max_seconds=2)
        self.assertTrue(all(0 <= t <= 2 for t, _, _ in targets))
        self.assertEqual(targets[-1][0], 2)
        self.assertEqual(worker.sampling_targets([7200000], max_seconds=7200)[0][-1][0], 3600)

    def test_invalid_events_rejected_not_silently_baseline(self):
        for bad in ({}, "[]", [None], [True], [float("nan")], [float("inf")], ["1000"], [0] * (worker.MAX_SCORED_HITS + 1)):
            with self.subTest(type=type(bad).__name__), self.assertRaises(ValueError):
                worker.sampling_targets(bad)

    def test_private_event_file_read_and_unavailable_or_invalid_inputs(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "events.json"
            path.write_text("[1000, -20, 1000]")
            self.assertEqual(worker.read_scored_hit_times(path), [1000, -20, 1000])
            for text in ("null", "{}", "[NaN]", "not-json"):
                path.write_text(text)
                with self.assertRaises((ValueError, TypeError)):
                    worker.read_scored_hit_times(path)
            with self.assertRaises(OSError):
                worker.read_scored_hit_times(Path(directory) / "missing.json")
            path.write_text("[0,0,0]")
            with patch.object(worker, "MAX_EVENT_BYTES", 4), self.assertRaises(ValueError):
                worker.read_scored_hit_times(path)

    def simulate(self, timestamps, events=None, **bounds):
        """Exercise actual worker loop with explicitly fake native/CV interfaces."""
        stamps = iter(timestamps)
        inferred = []
        class Capture:
            timestamp = None
            def isOpened(self): return True
            def grab(self):
                try: self.timestamp = next(stamps); return True
                except StopIteration: return False
            def get(self, _): return self.timestamp * 1000
            def retrieve(self): return True, SimpleNamespace(shape=(120, 160))
            def release(self): pass
        capture = Capture()
        class Processor:
            def detect(self, _):
                inferred.append(capture.timestamp)
                return SimpleNamespace(pose_landmarks=[])
            def close(self): pass
        def module(name, **values):
            obj = ModuleType(name)
            obj.__dict__.update(values)
            return obj
        base = lambda **kw: SimpleNamespace(**kw)
        base.Delegate = SimpleNamespace(CPU="CPU")
        vision = module("mediapipe.tasks.python.vision", PoseLandmarkerOptions=lambda **kw: SimpleNamespace(**kw),
                        RunningMode=SimpleNamespace(IMAGE="IMAGE"), PoseLandmarker=SimpleNamespace(create_from_options=lambda _: Processor()))
        modules = {
            "cv2": module("cv2", __version__="fixture-only", VideoCapture=lambda _: capture, CAP_PROP_POS_MSEC=0,
                          COLOR_BGR2RGB=1, cvtColor=lambda *args: None),
            "mediapipe": module("mediapipe", __version__="fixture-only", Image=lambda **kw: None, ImageFormat=SimpleNamespace(SRGB="SRGB")),
            "mediapipe.tasks": module("mediapipe.tasks"), "mediapipe.tasks.python": module("mediapipe.tasks.python", vision=vision),
            "mediapipe.tasks.python.vision": vision, "mediapipe.tasks.python.core": module("mediapipe.tasks.python.core"),
            "mediapipe.tasks.python.core.base_options": module("base_options", BaseOptions=base),
        }
        with tempfile.TemporaryDirectory() as directory, patch.dict(sys.modules, modules):
            video, model = Path(directory) / "fixture-only.mp4", Path(directory) / "fixture-only.task"
            video.write_bytes(b"source fixture only")
            model.write_bytes(b"source fixture only")
            dto = worker.analyze(str(video), "front", str(model), scored_hit_times_ms=events, **bounds)
        return dto, inferred

    def test_actual_loop_beyond_1800_samples_and_distant_last_hit(self):
        dto, inferred = self.simulate((i / 10 for i in range(18000)), [1799000])
        self.assertGreater(len(inferred), 3600)
        self.assertGreater(inferred[-1], 1799.5)
        self.assertEqual(dto["sampling"]["sampledBaselineFrames"], 3600)
        self.assertEqual(dto["sampling"]["decodedFrames"], 18000)
        self.assertEqual(dto["sampling"]["lastDecodedTimestampSec"], 1799.9)
        self.assertTrue(dto["sampling"]["reachedDecoderEnd"])
        self.assertFalse(dto["sampling"]["truncated"])

    def test_native_frame_deduplication_and_true_times(self):
        dto, inferred = self.simulate([0, 0.53, 1.03, 1.51], [1000, 1100, 1000])
        self.assertEqual(inferred, [0, 0.53, 1.03, 1.51])
        self.assertEqual(dto["sampling"]["lastTimestampSec"], 1.51)
        self.assertGreater(dto["sampling"]["coalescedTargetFrames"], 0)

    def test_duration_and_resource_limits_are_honestly_partial(self):
        dto, inferred = self.simulate([0, 3599.9, 3600, 3600.1], [3600000])
        self.assertLessEqual(max(inferred), 3600)
        self.assertEqual((dto["status"], dto["reason"]), ("partial", "duration_limit"))
        for bounds, reason in (({"max_samples": 1}, "sample_limit"), ({"max_decoded_frames": 1}, "decode_frame_limit")):
            dto, _ = self.simulate([0, 0.5, 1], **bounds)
            self.assertEqual((dto["status"], dto["reason"]), ("partial", reason))
            self.assertTrue(dto["sampling"]["truncated"])
        with patch.object(worker.time, "monotonic", side_effect=[0, 0, 7201, 7201]):
            dto, _ = self.simulate([0, 0.5, 1])
        self.assertEqual((dto["status"], dto["reason"]), ("partial", "wall_time_limit"))


if __name__ == "__main__":
    unittest.main()
