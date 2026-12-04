import { createWorkoutRecordings } from "./workout-recordings.js";

/** Private identifier-only worker entrypoint. Cheap finalization and cleanup do
 * not require or invoke a model. Only an externally admitted analyze job uses
 * withLocalVideo to read an already finalized private video into a temporary file.
 */
export function createWorkoutRecordingProcessor({ store, media, analyzer, withLocalVideo, now = Date.now }) {
  const recordings = createWorkoutRecordings({ store, media, now });
  async function cleanupSchedule(athleteId, result) {
    const state = await store.read(athleteId);
    const times = state.cleanup.map(key => state.cleanupTiming?.[key]?.retryAfter).filter(time => Number.isFinite(time) && time > now());
    return times.length ? { ...result, nextCleanupAtMs: Math.min(...times) } : result;
  }
  return {
    async process({ athleteId, sessionId, deviceId, kind = "finalize" } = {}) {
      if (typeof athleteId !== "string" || !athleteId.length || athleteId.length > 256) throw new TypeError("Invalid recording job");
      if (kind === "cleanup") { await recordings.sweep(athleteId); return cleanupSchedule(athleteId, { cleaned: true }); }
      if (!["finalize", "analyze"].includes(kind)) throw new TypeError("Invalid recording job");
      for (const value of [sessionId, deviceId]) {
        if (typeof value !== "string" || !value.length || value.length > 256) throw new TypeError("Invalid recording job");
      }
      let result;
      if (kind === "analyze") {
        if (!analyzer || typeof analyzer.analyze !== "function" || typeof withLocalVideo !== "function") {
          throw new TypeError("Video analyzer requires a local private-media reader");
        }
        result = await recordings.processAnalysis(athleteId, sessionId, deviceId,
          ({ key, view, maxBytes, scoredHitTimesMs, analysisEndMs }) => withLocalVideo(key,
            mediaPath => analyzer.analyze({ mediaPath, view, scoredHitTimesMs, analysisEndMs }), { maxBytes }));
      } else {
        result = await recordings.processFinalization(athleteId, sessionId, deviceId);
      }
      return cleanupSchedule(athleteId, result);
    },
  };
}
