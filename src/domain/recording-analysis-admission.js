// @ts-check
// Private project-wide compute admission. No provider callback runs inside CAS.
import { createHash } from "node:crypto";

const PROJECT = "__private_recording_analysis_compute__";
const TEN_DOLLARS = 10_000_000; // integer micro-US dollars
const month = (ms) => new Date(ms).toISOString().slice(0, 7);
const nextMonth = (ms) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); };
const positiveInteger = (n) => Number.isSafeInteger(n) && n > 0;

export function recordingAnalysisJobKey(ids) {
  const values = [ids?.athleteId, ids?.sessionId, ids?.deviceId];
  if (values.some((v) => typeof v !== "string" || !v.length)) throw new Error("Analysis requires athleteId, sessionId and deviceId");
  return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}

/** Settings are trusted factory configuration, never athlete request fields.
 * Store is the existing recording snapshot {read,transact} seam. Transaction
 * callbacks may replay and must remain free of irreversible effects.
 */
export function createRecordingAnalysisAdmission({ store, settings, now = Date.now }) {
  const rate = settings?.rateMicrousdPerBilledSecond;
  const seconds = settings?.worstCaseBilledSeconds;
  const limit = settings?.monthlyLimitMicrousd;
  const reserve = rate * seconds;
  const configured = positiveInteger(rate) && positiveInteger(seconds) && positiveInteger(limit) && limit <= TEN_DOLLARS && positiveInteger(reserve);
  const ledger = (snapshot) => snapshot.analysisAdmission ??= { months: {}, jobs: {}, active: null, overrun: false };
  const balance = (state, key) => state.months[key] ??= { charged: 0, reserved: 0 };
  const budgetPause = (at) => ({ status: "refused", reason: "monthly_compute_budget", nextMonthAtMs: nextMonth(at), message: "Analysis is paused this month." });

  return {
    /** Read-only start warning, NOT a reservation. Storage errors propagate so
     * callers can mark analysis unavailable without blocking record capture.
     * Only CPU analysis jobs belong here; video finalization stays outside. */
    async preview() {
      if (!configured) return { status: "refused", reason: "analysis_configuration" };
      const at = now();
      const state = (await store.read(PROJECT)).analysisAdmission;
      if (state?.overrun) return { status: "refused", reason: "analysis_cost_overrun" };
      if (state?.active) return { status: "refused", reason: "analysis_busy" };
      const account = state?.months[month(at)];
      if ((account?.charged ?? 0) + (account?.reserved ?? 0) + reserve > limit) return budgetPause(at);
      return { status: "available" };
    },

    async admit(ids, submit) {
      const jobKey = recordingAnalysisJobKey(ids);
      if (typeof submit !== "function") throw new Error("Analysis requires one submit callback");
      const at = now();
      const decision = await store.transact(PROJECT, async (snapshot) => {
        const state = ledger(snapshot);
        if (state.jobs[jobKey]) return { status: "existing", jobKey, job: state.jobs[jobKey] };
        if (!configured) return { status: "refused", reason: "analysis_configuration" };
        if (state.overrun) return { status: "refused", reason: "analysis_cost_overrun" };
        if (state.active) return { status: "refused", reason: "analysis_busy" };
        const key = month(at), account = balance(state, key);
        if (account.charged + account.reserved + reserve > limit) return budgetPause(at);
        const deadlineAtMs = at + seconds * 1000;
        if (!Number.isSafeInteger(deadlineAtMs)) return { status: "refused", reason: "analysis_configuration" };
        account.reserved += reserve;
        state.active = jobKey;
        state.jobs[jobKey] = { status: "reserved", atMs: at, deadlineAtMs, month: key, reserved: reserve, rate };
        return { status: "admitted", jobKey, deadlineAtMs };
      });
      if (decision.status !== "admitted") return decision;
      // Admission is durably committed before this ONE attempt. A crash here holds
      // the slot; only trusted reconciliation may settle it, never a blind retry.
      let status;
      try { await submit({ jobKey, deadlineAtMs: decision.deadlineAtMs }); status = "submitted"; }
      catch { status = "held"; }
      await store.transact(PROJECT, async (snapshot) => {
        const job = ledger(snapshot).jobs[jobKey];
        if (job.status !== "finished") job.status = status;
      });
      return { ...decision, status };
    },

    /** Trusted worker/reconciliation only: billed CPU-analysis job WALL time
     * includes startup/preparation, not separate video finalization.
     * An unknown provider submission must not be settled as zero merely
     * because its response was lost. Never expose this method as a public knob. */
    async finish(ids, { billedWallSeconds }) {
      const jobKey = recordingAnalysisJobKey(ids);
      if (typeof billedWallSeconds !== "number" || !Number.isFinite(billedWallSeconds) || billedWallSeconds < 0) throw new Error("Invalid billed wall seconds");
      const at = now();
      return store.transact(PROJECT, async (snapshot) => {
        const state = ledger(snapshot), job = state.jobs[jobKey];
        if (!job) throw new Error("Unknown analysis job");
        if (job.status === "finished") return { status: "finished", jobKey, chargedMicrousd: job.chargedMicrousd, duplicate: true };
        if (at < job.atMs) throw new Error("Completion precedes admission");
        const cost = Math.ceil(billedWallSeconds) * job.rate;
        if (!Number.isSafeInteger(cost)) throw new Error("Billed cost exceeds integer range; keep admission held");
        balance(state, job.month).reserved -= job.reserved;
        // Conservative across UTC rollover: charge full wall cost in each touched
        // month. The global slot blocks new jobs until this settlement commits.
        let cursor = job.atMs;
        for (;;) {
          balance(state, month(cursor)).charged += cost;
          const next = nextMonth(cursor);
          if (next > at) break;
          cursor = next;
        }
        if (cost > job.reserved) state.overrun = true;
        job.status = "finished"; job.chargedMicrousd = cost; job.finishedAtMs = at;
        if (state.active === jobKey) state.active = null;
        return { status: "finished", jobKey, chargedMicrousd: cost, duplicate: false, overrun: cost > job.reserved };
      });
    },
  };
}
