// Private post-assembly analysis dispatch. Finalization never depends on this module.
import { createRecordingAnalysisAdmission, recordingAnalysisJobKey } from "./recording-analysis-admission.js";

const unavailable = reason => ({ status: "unavailable", reason, observations: [], pointer: null });
function feedbackAnalysis(decision) {
  if (decision.status === "submitted" || (decision.status === "existing" && decision.job?.status === "submitted")) {
    return { status: "queued", reason: null, observations: [], pointer: null };
  }
  if (decision.status === "refused") {
    const analysis = unavailable(decision.reason);
    if (decision.reason === "monthly_compute_budget") {
      analysis.message = "Analysis is paused this month.";
      if (Number.isSafeInteger(decision.nextMonthAtMs) && decision.nextMonthAtMs > 0) analysis.nextMonthAtMs = decision.nextMonthAtMs;
    }
    return analysis;
  }
  if (decision.status === "existing" && decision.job?.status === "reserved") return unavailable("analysis_dispatch_pending");
  return unavailable(decision.status === "held" || decision.job?.status === "held" ? "analysis_dispatch_failed" : "analysis_unavailable");
}

/** Trusted composition only. Settings and billed-wall completion are NOT HTTP/job input.
 * submit receives identifier-only CLI input plus separate trusted provider metadata.
 * No billing is derived from CPU time, worker completion or this callback's duration.
 */
export function createRecordingAnalysisDispatcher({ store, settings, submit, now = Date.now }) {
  if (typeof submit !== "function") throw new TypeError("Analysis submit callback required");
  const admission = createRecordingAnalysisAdmission({ store, settings, now });
  return {
    async dispatch(ids) {
      recordingAnalysisJobKey(ids);
      const target = { athleteId: ids.athleteId, sessionId: ids.sessionId, deviceId: ids.deviceId };
      const state = await store.read(target.athleteId);
      const session = state.sessions[target.sessionId], device = session?.devices?.[target.deviceId];
      if (!session || session.deleted || session.replaced || !device || device.removed || !device.finalized || typeof device.videoKey !== "string") {
        return { status: "refused", reason: "analysis_video_unavailable" };
      }
      const decision = await admission.admit(target, metadata => submit({ schemaVersion: 1, kind: "analyze", ...target }, metadata));
      await store.transact(target.athleteId, async snapshot => {
        const current = snapshot.sessions[target.sessionId], view = current?.devices?.[target.deviceId];
        if (!current || current.deleted || current.replaced || !view || view.removed || !view.finalized || view.videoKey !== device.videoKey) return;
        // A synchronous/fast worker may have already published; never overwrite it.
        if (view.processingId || view.analysisProcessingId || view.analysisCompleted === true || view.analysis?.metricVersion ||
            ["processing", "queued", "ready", "partial", "insufficient_visibility"].includes(view.analysis?.status)) return;
        view.analysis = feedbackAnalysis(decision);
      });
      return decision;
    },
    // Read-only availability is NOT a reservation or model-readiness promise.
    preview: () => admission.preview(),
    // Only provider billing/reconciliation may call this with actual BILLED WALL seconds.
    finish: (ids, billing) => admission.finish(ids, billing),
  };
}
