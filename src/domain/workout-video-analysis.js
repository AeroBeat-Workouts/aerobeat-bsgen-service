import { execFile } from "node:child_process";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const METRIC_VERSION = "modest2d-v1";
const defaultScript = fileURLToPath(new URL("../../scripts/analyze-workout-video.py", import.meta.url));
const validView = (view) => view === "front" || view === "side";
const localString = (value) => typeof value === "string" && value.trim().length > 0 && !value.includes("\0");
const unavailable = (view, reason) => ({
  schemaVersion: 1, metricVersion: METRIC_VERSION, status: "unavailable", reason, view, observations: [],
});

/** Runs only an explicitly configured local worker; never installs or downloads one. */
export function createWorkoutVideoAnalyzer({ python, modelPath, timeoutMs = 120000, scriptPath = defaultScript } = {}) {
  for (const value of [python, modelPath]) {
    if (value !== undefined && value !== null && !localString(value)) throw new TypeError("Invalid worker configuration");
  }
  if (!localString(scriptPath) || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError("Invalid worker configuration");
  }
  return {
    async analyze({ mediaPath, view, mirrored = false, standingBaselineSec } = {}) {
      if (!localString(mediaPath) || !isAbsolute(mediaPath) || !validView(view) || typeof mirrored !== "boolean" ||
          (standingBaselineSec !== undefined && (typeof standingBaselineSec !== "number" || !Number.isFinite(standingBaselineSec) || standingBaselineSec <= 0))) {
        throw new TypeError("Invalid video analysis arguments");
      }
      if (!python || !modelPath) return unavailable(view, "analysis_worker_not_configured");
      const args = [scriptPath, "--media-path", mediaPath, "--view", view, "--model-path", modelPath];
      if (mirrored) args.push("--mirrored");
      if (standingBaselineSec !== undefined) args.push("--standing-baseline-sec", String(standingBaselineSec));
      try {
        const { stdout } = await run(python, args, { timeout: timeoutMs, maxBuffer: 1024 * 1024, encoding: "utf8" });
        const result = JSON.parse(stdout);
        if (!result || result.schemaVersion !== 1 || result.metricVersion !== METRIC_VERSION ||
            !["ready", "partial", "unavailable", "insufficient_visibility"].includes(result.status) || result.view !== view || !Array.isArray(result.observations)) {
          return unavailable(view, "analysis_worker_failed");
        }
        return result;
      } catch {
        // Process diagnostics can contain private media paths; never expose them.
        return unavailable(view, "analysis_worker_failed");
      }
    },
  };
}

/** Scalar changes only: a positive delta does not imply improved form. No ownership inference. */
export function compareWorkoutVideoAnalyses(current, previous, { sameOwner, sameSetup, sameMode } = {}) {
  if (sameOwner !== true || sameSetup !== true || sameMode !== true) {
    return { comparable: false, reason: "comparison_context_mismatch" };
  }
  if (![current, previous].every((item) => item && item.schemaVersion === 1 &&
      ["ready", "partial"].includes(item.status) && validView(item.view) &&
      localString(item.metricVersion) && localString(item.modelVersion)) ||
      current.view !== previous.view || current.metricVersion !== previous.metricVersion || current.modelVersion !== previous.modelVersion) {
    return { comparable: false, reason: "analysis_mismatch" };
  }
  const deltas = {};
  for (const [key, metric] of Object.entries(current.metrics ?? {})) {
    if (!Object.hasOwn(previous.metrics ?? {}, key)) continue;
    const before = previous.metrics[key];
    if (!metric || !before || !Number.isFinite(metric.value) || !Number.isFinite(before.value) ||
        typeof metric.unit !== "string" || metric.unit !== before.unit) continue;
    const delta = metric.value - before.value;
    if (!Number.isFinite(delta)) continue;
    Object.defineProperty(deltas, key, {
      value: { current: metric.value, previous: before.value, delta, unit: metric.unit }, enumerable: true,
    });
  }
  return { comparable: true, view: current.view, metricVersion: current.metricVersion, modelVersion: current.modelVersion, deltas };
}
