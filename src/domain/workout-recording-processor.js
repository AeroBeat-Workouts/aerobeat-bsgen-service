import { createWorkoutRecordings } from "./workout-recordings.js";

/** Private CPU worker entrypoint. Dispatch is supplied only by a configured runtime.
 * withLocalVideo streams an authoritative stored video into a temporary local file,
 * calls the provided function and removes the file in finally. No movement/media
 * keys come from the job body, and no processing runs inside the HTTP handler.
 */
export function createWorkoutRecordingProcessor({ store, media, analyzer, withLocalVideo, now = Date.now }) {
  if (analyzer && (typeof analyzer.analyze !== "function" || typeof withLocalVideo !== "function")) {
    throw new TypeError("Video analyzer requires a local private-media reader");
  }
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
      if (kind !== "finalize") throw new TypeError("Invalid recording job");
      for (const value of [sessionId, deviceId]) {
        if (typeof value !== "string" || !value.length || value.length > 256) throw new TypeError("Invalid recording job");
      }
      const result = await recordings.processFinalization(athleteId, sessionId, deviceId, analyzer
        ? ({ key, view, maxBytes, scoredHitTimesMs }) => withLocalVideo(key, (mediaPath) => analyzer.analyze({ mediaPath, view, scoredHitTimesMs }), { maxBytes })
        : undefined);
      return cleanupSchedule(athleteId, result);
    },
  };
}
