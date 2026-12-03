"""Source-only synthetic geometry tests, not video/model inference acceptance."""
import copy
import math
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from workout_pose_metrics import JOINTS, summarize, visible_points


def landmarks(**overrides):
    positions = {
        "leftShoulder": (.4, .3), "rightShoulder": (.6, .3),
        "leftElbow": (.4, .4), "rightElbow": (.6, .4),
        "leftWrist": (.4, .35), "rightWrist": (.6, .35),
        "leftHip": (.4, .6), "rightHip": (.6, .6),
        "leftKnee": (.4, .75), "rightKnee": (.6, .75),
        "leftAnkle": (.4, .9), "rightAnkle": (.6, .9),
    }
    positions.update(overrides)
    result = [{} for _ in range(33)]
    for name, (x, y) in positions.items():
        result[JOINTS[name]] = {"x": x, "y": y, "visibility": .9, "presence": .95}
    return result


def sample(t, points=None, aspect=1):
    return {"timeSec": t, "landmarks": landmarks() if points is None else points, "aspect": aspect}


def stationary(count=5):
    return [sample(i * .2) for i in range(count)]


class WorkoutPoseMetricsTests(unittest.TestCase):
    def test_lean_geometry_and_observation(self):
        points = landmarks(leftShoulder=(.5, .3), rightShoulder=(.7, .3))
        result = summarize([sample(i * .2, points) for i in range(5)], "front")
        angle = math.degrees(math.atan2(.1, .3))
        self.assertAlmostEqual(result["metrics"]["lean"]["value"], angle)
        observation = next(o for o in result["observations"] if o["metric"] == "lean")
        self.assertAlmostEqual(observation["estimate"], angle)
        self.assertEqual(observation["intervalSec"], [0, .8])
        self.assertEqual(result["metrics"]["lean"]["unit"], "projected_degrees")

    def test_aspect_correction_preserves_same_physical_geometry(self):
        original = landmarks(leftShoulder=(.5, .3), rightShoulder=(.7, .3))
        wide = copy.deepcopy(original)
        for point in wide:
            if "x" in point:
                point["x"] /= 2
        points, _ = visible_points(wide, 2)
        self.assertEqual(points["leftShoulder"], (.5, .3))
        first = summarize([sample(i * .2, original) for i in range(5)], "front")
        second = summarize([sample(i * .2, wide, 2) for i in range(5)], "front")
        for key in first["metrics"]:
            self.assertEqual(first["metrics"][key]["value"], second["metrics"][key]["value"])

    def test_visibility_presence_finiteness_and_frame_bounds(self):
        for field, value in [("visibility", .64), ("presence", .64), ("presence", None),
                             ("x", -.01), ("y", 1.01), ("x", float("nan")),
                             ("y", float("inf"))]:
            with self.subTest(field=field, value=value):
                points = landmarks()
                points[JOINTS["leftWrist"]][field] = value
                visible, confidence = visible_points(points, 1)
                self.assertNotIn("leftWrist", visible)
                self.assertNotIn("leftWrist", confidence)
        points = landmarks()
        points[JOINTS["leftWrist"]].pop("presence")
        self.assertNotIn("leftWrist", visible_points(points, 1)[0])
        points[JOINTS["leftWrist"]]["presence"] = .65
        points[JOINTS["leftWrist"]]["visibility"] = .65
        self.assertIn("leftWrist", visible_points(points, 1)[0])

    def test_missing_pose_never_becomes_zero_measurements(self):
        result = summarize([sample(i * .2, []) for i in range(5)], "front")
        self.assertEqual(result["status"], "insufficient_visibility")
        self.assertEqual(result["observations"], [])
        for metric in result["metrics"].values():
            self.assertIsNone(metric["value"])
            self.assertEqual(metric["coverage"], 0)
            self.assertIsNone(metric["confidence"])
        self.assertEqual(result["jointVisibility"]["leftWrist"]["coverage"], 0)

    def test_short_or_degenerate_pose_has_no_false_zeros(self):
        for samples in [[], stationary(2), [sample(i * .05) for i in range(4)],
                        [sample(i * .2, landmarks(leftHip=(.4, .3), rightHip=(.6, .3))) for i in range(5)]]:
            with self.subTest(samples=len(samples)):
                result = summarize(samples, "side")
                self.assertTrue(all(m["value"] is None for m in result["metrics"].values()))

    def test_stationary_motion_is_real_zero_but_balance_is_missing(self):
        result = summarize(stationary(), "front")
        self.assertEqual(result["metrics"]["relativeHandActivity"]["value"], 0)
        self.assertEqual(result["metrics"]["lean"]["value"], 0)
        self.assertIsNone(result["metrics"]["armBalance"]["value"])
        self.assertEqual(result["metrics"]["armBalance"]["reason"], "insufficient_movement")

    def test_relative_hand_travel_balance_and_translation_invariance(self):
        samples = [sample(i * .2, landmarks(leftWrist=(.4 + .03 * i, .35))) for i in range(5)]
        result = summarize(samples, "front")
        self.assertAlmostEqual(result["metrics"]["relativeHandActivity"]["value"], .25)
        self.assertAlmostEqual(result["metrics"]["armBalance"]["value"], 1)
        translated = stationary()
        for index, row in enumerate(translated):
            for point in row["landmarks"]:
                if "x" in point:
                    point["x"] += index * .01
        self.assertAlmostEqual(summarize(translated, "front")["metrics"]["relativeHandActivity"]["value"], 0)

    def test_motion_does_not_bridge_tracking_gaps(self):
        for samples in [[sample(i) for i in range(5)],
                        [sample(i * .2, [] if i % 2 else landmarks()) for i in range(7)]]:
            result = summarize(samples, "front")
            self.assertIsNone(result["metrics"]["relativeHandActivity"]["value"])
            self.assertIsNone(result["metrics"]["armBalance"]["value"])

    def test_identity_and_scale_jumps_do_not_create_motion(self):
        hip_jump = stationary()
        for i, row in enumerate(hip_jump):
            if i % 2:
                for point in row["landmarks"]:
                    if "x" in point:
                        point["x"] += .4
        wrist_jump = [sample(i * .2, landmarks(leftWrist=((.05, .05) if i % 2 else (.95, .95)),
                                              rightWrist=((.05, .05) if i % 2 else (.95, .95)))) for i in range(5)]
        scale_jump = [sample(i * .2, landmarks(leftHip=(.4, .8), rightHip=(.6, .8)) if i % 2 else landmarks()) for i in range(5)]
        for samples in [hip_jump, wrist_jump, scale_jump]:
            self.assertIsNone(summarize(samples, "front")["metrics"]["relativeHandActivity"]["value"])

    def test_baseline_is_required_and_must_have_visible_legs(self):
        self.assertEqual(summarize(stationary(), "front")["metrics"]["hipDrop"]["reason"], "standing_reference_required")
        for baseline in [.1, 2]:
            metric = summarize(stationary(), "front", baseline)["metrics"]["hipDrop"]
            self.assertIsNone(metric["value"])
            self.assertEqual(metric["reason"], "insufficient_standing_reference")
        samples = stationary(7)
        for row in samples:
            row["landmarks"][JOINTS["leftAnkle"]]["presence"] = .1
        self.assertIsNone(summarize(samples, "front", .4)["metrics"]["hipDrop"]["value"])

    def test_explicit_standing_baseline_measures_visible_hip_lowering(self):
        samples = stationary(3) + [sample(t, landmarks(leftHip=(.4, .66), rightHip=(.6, .66))) for t in [.6, .8, 1.0]]
        metric = summarize(samples, "front", .4)["metrics"]["hipDrop"]
        self.assertAlmostEqual(metric["value"], .2)
        self.assertEqual(metric["sampleCount"], 3)
        self.assertEqual(metric["unit"], "baseline_torso_lengths")
        for row in samples[3:]:
            row["landmarks"][JOINTS["leftAnkle"]]["x"] += .2
            row["landmarks"][JOINTS["rightAnkle"]]["x"] += .2
        self.assertIsNone(summarize(samples, "front", .4)["metrics"]["hipDrop"]["value"])

    def test_hip_drop_confidence_includes_standing_reference(self):
        for reference_joint in ("leftHip", "rightShoulder", "leftAnkle"):
            with self.subTest(reference_joint=reference_joint):
                samples = stationary(3) + [sample(t, landmarks(leftHip=(.4, .66), rightHip=(.6, .66))) for t in [.6, .8, 1.0]]
                for row in samples[:3]:
                    row["landmarks"][JOINTS[reference_joint]]["visibility"] = .65
                result = summarize(samples, "front", .4)
                self.assertAlmostEqual(result["metrics"]["hipDrop"]["value"], .2)
                self.assertAlmostEqual(result["metrics"]["hipDrop"]["confidence"], .65)
                observation = next(o for o in result["observations"] if o["metric"] == "hipDrop")
                self.assertAlmostEqual(observation["confidence"], .65)

    def test_lean_uses_median_but_guard_is_visible_sample_fraction(self):
        samples = []
        for i, guarded in enumerate([True, False, False, False, True]):
            points = landmarks() if guarded else landmarks(leftWrist=(.4, .8), rightWrist=(.6, .8))
            if i == 4:
                points[JOINTS["leftShoulder"]]["x"] += .1
                points[JOINTS["rightShoulder"]]["x"] += .1
            samples.append(sample(i * .2, points))
        result = summarize(samples, "front")
        self.assertEqual(result["metrics"]["lean"]["value"], 0)
        self.assertAlmostEqual(result["metrics"]["guard"]["value"], .4)
        self.assertAlmostEqual(next(o for o in result["observations"] if o["metric"] == "guard")["estimate"], .4)

    def test_joint_coverage_is_visible_fraction_not_inferred(self):
        samples = stationary()
        samples[0]["landmarks"][JOINTS["leftWrist"]]["visibility"] = .1
        result = summarize(samples, "front")
        self.assertEqual(result["jointVisibility"]["leftWrist"]["coverage"], .8)
        self.assertEqual(result["metrics"]["guard"]["sampleCount"], 4)
        self.assertEqual(result["metrics"]["guard"]["coverage"], .8)
        self.assertAlmostEqual(result["jointVisibility"]["leftWrist"]["confidence"], .9)

    def test_motion_confidence_includes_hips_used_for_torso_scale(self):
        samples = stationary()
        for i, row in enumerate(samples):
            row["landmarks"][JOINTS["leftHip"]]["visibility"] = .65
            row["landmarks"][JOINTS["leftWrist"]]["x"] += .03 * i
        result = summarize(samples, "front")
        for key in ("relativeHandActivity", "armBalance", "lean", "guard"):
            self.assertAlmostEqual(result["metrics"][key]["confidence"], .65)

    def test_side_occlusion_remains_missing_not_inferred(self):
        samples = stationary()
        for row in samples:
            for name, index in JOINTS.items():
                if name.startswith("right"):
                    row["landmarks"][index]["visibility"] = .1
        result = summarize(samples, "side")
        self.assertEqual(result["status"], "insufficient_visibility")
        self.assertTrue(all(metric["value"] is None for metric in result["metrics"].values()))
        self.assertEqual(result["jointVisibility"]["leftShoulder"]["coverage"], 1)
        self.assertEqual(result["jointVisibility"]["rightShoulder"]["coverage"], 0)

    def test_unknown_view_is_rejected_and_inputs_are_not_mutated(self):
        with self.assertRaises(ValueError):
            summarize(stationary(), "rear")
        samples = stationary()
        before = copy.deepcopy(samples)
        summarize(samples, "side", .4)
        self.assertEqual(samples, before)


if __name__ == "__main__":
    unittest.main(verbosity=2)
