# Recording analysis compute admission

Status: bounded source implementation complete; dispatcher/runtime integration remains with worker3/6364. Owner: delegated Backend2 coder; assembly child Bead bvhhq under ejzjm. Base:62e9561; branch review/backend2-analysis-admission. No deployment authority.

## Decision and next check

Implement only a pure admission module, focused tests and documentation. Root requires at most $10/project/month analysis compute, one global active job and no idle worker. Runtime6364 owns actual resource pricing, wall deadline enforcement, provider configuration, alarms and controlled-cost acceptance. Storage/playback are separate.

## Dispatcher contract (worker3)

`createRecordingAnalysisAdmission({store, settings, now?})` uses existing injected `{read, transact}` recording store under private project key. Trusted settings: `rateMicrousdPerBilledSecond` (positive safe integer, conservative full CPU+memory cost per billed wall second), `worstCaseBilledSeconds` (positive integer, enforced provider deadline), `monthlyLimitMicrousd` (positive integer <=10000000). No default pricing; missing/invalid configuration refuses admission.

`admit({athleteId,sessionId,deviceId}, submit)` derives a canonical job key, atomically reserves maximum cost and the single global slot, then calls submit ONCE outside transaction. Callback receives `{jobKey, deadlineAtMs}`. Repeated/racing same-job calls never resubmit. Failed/unknown submit retains reservation/slot; returns held status for trusted reconciliation, no blind retry.

`finish(ids, {billedWallSeconds})` is trusted-only completion/reconciliation. Billed wall includes startup, assembly and runtime, not Python CPU. Charges ceil(seconds)*stored integer rate, releases unused reservation and slot, double finish is no-op. Overrun is charged and latches fail-closed future admissions. Cross-month jobs block all new work; completion conservatively charges full actual cost to every UTC month touched (not prorated). No automatic unlock at deadline.

Results: admitted/submitted, existing, held, or refused. Budget refusal `reason:monthly_compute_budget`, `nextMonthAtMs`, athlete message `Analysis is paused this month.` Global busy uses separate `reason:analysis_busy`; worker3 defers it rather than showing budget pause. Configuration refusal `analysis_configuration`; overrun refusal `analysis_cost_overrun`.

## Work

1. Implement atomic reservation and trusted settlement in domain module.
2. Test existing atomic local store: simultaneous distinct/same jobs, one submit, CAS replay, submit failure hold, unused release/double finish, budget/config refusal, UTC rollover global active.
3. Document integration and honest limits; commit/push exact owned files; report pin and commands.

No recordings domain/processor/Node pose/vendor edits, AWS launch, public knobs or new storage framework. Source tests are not installed/global cost acceptance.

## Actual results

`node --test test/recording-analysis-admission.test.mjs`:8/8 PASS, including re-run20:21ET after interrupted parent turn. `node --check src/domain/recording-analysis-admission.js` and `git diff --check`:PASS. Uses real local atomic file store across instances, synthetic pricing, discarded-CAS callback replay and no provider resources. Temporary test roots cleaned.

Existing `npm run check` seam/taxonomy checks passed. Initial suite could not import absent fflate; reused existing integration dependency symlink and retried. Retry background job finished exit1 during interruption; its complete output became unavailable (`unknown job bash-116`) after restore, so no suite pass or specific remaining failure is claimed. Focused source checks suffice for this bounded delivery; normal full-suite triage remains parent-owned. Temporary dependency symlink removed before commit.

Next: worker3 binds all dispatcher paths to this shared private project ledger and verifies owned S3+CPU flow;6364 supplies real fixed-resource pricing, deadline enforcement, no-idle lifecycle and cost acceptance. Focused .test.mjs command is explicit and not selected by existing .test.js suite discovery.
