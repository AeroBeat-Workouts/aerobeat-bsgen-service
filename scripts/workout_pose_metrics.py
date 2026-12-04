"""Modest image-plane measurements. No I/O, model, calibration or clinical claims."""
import math
import statistics

METRIC_VERSION = "modest2d-v2"
JOINTS = {"leftShoulder": 11, "rightShoulder": 12, "leftElbow": 13,
          "rightElbow": 14, "leftWrist": 15, "rightWrist": 16,
          "leftHip": 23, "rightHip": 24, "leftKnee": 25,
          "rightKnee": 26, "leftAnkle": 27, "rightAnkle": 28}
METRICS = {"armBalance": "left_travel_fraction", "relativeHandActivity": "torso_lengths_per_second",
           "guard": "visible_sample_fraction", "lean": "projected_degrees",
           "hipDrop": "baseline_torso_lengths"}


def distance(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def midpoint(a, b):
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)


def visible_points(landmarks, aspect):
    """Scale x by image aspect so distances/angles are not stretched."""
    points, confidence = {}, {}
    for name, index in JOINTS.items():
        if index >= len(landmarks):
            continue
        p = landmarks[index]
        values = [p.get(k, 0.0) for k in ("x", "y", "visibility", "presence")]
        # Presence is required: off-frame or inferred hidden landmarks are not observations.
        if not all(isinstance(v, (int, float)) and math.isfinite(v) for v in values):
            continue
        x, y, vis, presence = values
        if min(vis, presence) < 0.65 or not (0 <= x <= 1 and 0 <= y <= 1):
            continue
        points[name] = (x * aspect, y)
        confidence[name] = min(vis, presence)
    return points, confidence


def summarize(samples, view, standing_baseline_sec=None):
    """samples: {timeSec, landmarks:[{x,y,visibility,presence}], aspect}.

    Caller must supply monotonic container timestamps. A standing reference is NEVER
    inferred: baseline seconds mean the caller has explicitly confirmed standing.
    """
    if view not in ("front", "side"):
        raise ValueError("invalid_view")
    counts = {name: 0 for name in JOINTS}
    confidences = {name: [] for name in JOINTS}
    rows = []
    for sample in samples:
        points, conf = visible_points(sample["landmarks"], sample["aspect"])
        for name in points:
            counts[name] += 1
            confidences[name].append(conf[name])
        row = {"t": sample["timeSec"], "p": points, "confidence": conf}
        if all(k in points for k in ("leftShoulder", "rightShoulder", "leftHip", "rightHip")):
            shoulder = midpoint(points["leftShoulder"], points["rightShoulder"])
            hip = midpoint(points["leftHip"], points["rightHip"])
            scale = distance(shoulder, hip)
            if scale >= 0.04:
                row.update(shoulder=shoulder, hip=hip, scale=scale)
        rows.append(row)
    metrics = {key: {"value": None, "unit": unit, "reason": "insufficient_visibility",
                     "coverage": 0, "confidence": None} for key, unit in METRICS.items()}
    observations = []
    n = len(rows)

    def put(key, values, times, confidence, **extra):
        if len(values) < 3 or times[-1] - times[0] < 0.25:
            return
        value = statistics.median(values)
        metrics[key] = {"value": value, "unit": METRICS[key], "reason": None,
                        "coverage": min(1, len(values) / max(1, n)),
                        "confidence": statistics.mean(confidence),
                        "sampleCount": len(values), **extra}
        observations.append({"metric": key, "timestampSec": times[0],
                             "intervalSec": [times[0], times[-1]], "estimate": value,
                             "unit": METRICS[key], "confidence": metrics[key]["confidence"]})

    lean, guard, legrows = [], [], []
    for row in rows:
        if "scale" not in row:
            continue
        p, s = row["p"], row["scale"]
        c = min(row["confidence"][k] for k in ("leftShoulder", "rightShoulder", "leftHip", "rightHip"))
        lean.append((math.degrees(math.atan2(row["shoulder"][0] - row["hip"][0],
                                             row["hip"][1] - row["shoulder"][1])), row["t"], c))
        if all(k in p for k in ("leftWrist", "rightWrist")):
            # A descriptive shoulder-proximity proxy, not a universal boxing guard grade.
            near = sum(distance(p[f"{side}Wrist"], p[f"{side}Shoulder"]) / s <= 0.7
                       for side in ("left", "right")) / 2
            guard.append((near, row["t"], min(c, row["confidence"]["leftWrist"], row["confidence"]["rightWrist"])))
        if all(f"{side}{joint}" in p for side in ("left", "right") for joint in ("Knee", "Ankle")):
            legrows.append(row)
    for key, values in (("lean", lean), ("guard", guard)):
        if values:
            put(key, [v[0] for v in values], [v[1] for v in values], [v[2] for v in values])
    # Guard is a fraction across visible observations, not the median binary state.
    if metrics["guard"]["value"] is not None:
        metrics["guard"]["value"] = statistics.mean(v[0] for v in guard)
        next(o for o in observations if o["metric"] == "guard")["estimate"] = metrics["guard"]["value"]

    pairs = []
    for a, b in zip(rows, rows[1:]):
        dt = b["t"] - a["t"]
        if not (0 < dt <= 0.75) or "scale" not in a or "scale" not in b:
            continue
        if abs(b["scale"] / a["scale"] - 1) > 0.35:
            continue
        keys = ("leftWrist", "rightWrist", "leftShoulder", "rightShoulder")
        if not all(k in a["p"] and k in b["p"] for k in keys):
            continue
        travel = []
        for side in ("left", "right"):
            def relative(row):
                w, sh = row["p"][side + "Wrist"], row["p"][side + "Shoulder"]
                return ((w[0] - sh[0]) / row["scale"], (w[1] - sh[1]) / row["scale"])
            travel.append(distance(relative(a), relative(b)))
        # Reject abrupt tracking/identity jumps rather than interpolating through them.
        if max(travel) > 2 or distance(a["hip"], b["hip"]) / a["scale"] > 1:
            continue
        confidence_keys = (*keys, "leftHip", "rightHip")
        c = min(a["confidence"][k] for k in confidence_keys)
        c = min(c, *(b["confidence"][k] for k in confidence_keys))
        pairs.append((travel, dt, b["t"], c))
    if pairs:
        put("relativeHandActivity", [sum(p[0]) / (2 * p[1]) for p in pairs],
            [p[2] for p in pairs], [p[3] for p in pairs], validDurationSec=sum(p[1] for p in pairs))
        total = sum(sum(p[0]) for p in pairs)
        if total > 0.05 and metrics["relativeHandActivity"]["value"] is not None:
            left = sum(p[0][0] for p in pairs) / total
            put("armBalance", [left] * len(pairs), [p[2] for p in pairs], [p[3] for p in pairs],
                validDurationSec=sum(p[1] for p in pairs))
        elif total <= 0.05:
            metrics["armBalance"]["reason"] = "insufficient_movement"

    metrics["hipDrop"]["reason"] = "standing_reference_required"
    if standing_baseline_sec is not None:
        baseline = [r for r in legrows if r["t"] <= standing_baseline_sec]
        metrics["hipDrop"]["reason"] = "insufficient_standing_reference"
        if len(baseline) >= 3:
            base_hip = statistics.median(r["hip"][1] for r in baseline)
            base_scale = statistics.median(r["scale"] for r in baseline)
            base_ankle = midpoint(baseline[0]["p"]["leftAnkle"], baseline[0]["p"]["rightAnkle"])
            baseline_confidence = min(min(r["confidence"].values()) for r in baseline)
            valid = [r for r in legrows if r["t"] > standing_baseline_sec
                     and distance(midpoint(r["p"]["leftAnkle"], r["p"]["rightAnkle"]), base_ankle) / base_scale < 0.2
                     and abs(r["scale"] / base_scale - 1) < 0.35]
            if valid:
                put("hipDrop", [max(0, (r["hip"][1] - base_hip) / base_scale) for r in valid],
                    [r["t"] for r in valid], [min(baseline_confidence, min(r["confidence"].values())) for r in valid])
    usable = sum(m["value"] is not None for m in metrics.values())
    visibility = {k: {"coverage": counts[k] / max(n, 1),
                      "confidence": statistics.mean(confidences[k]) if confidences[k] else None} for k in JOINTS}
    return {"status": "partial" if usable else "insufficient_visibility",
            "reason": None if usable else "no_usable_pose_measurements", "metrics": metrics,
            "jointVisibility": visibility, "observations": observations,
            "pointer": "Keep the relevant joints in view; compare only similar movements and camera setups." if usable else None,
            "limitations": ["Uncalibrated image-plane estimates; no metric 3D, power, medical assessment or correct-form grade.",
                            "Arm balance describes visible travel, not equal movement opportunities or a symmetry goal.",
                            "Guard means wrists near shoulders, not verified guard-return technique.",
                            "Hip lowering requires caller-confirmed standing footage and a fixed camera."]}
