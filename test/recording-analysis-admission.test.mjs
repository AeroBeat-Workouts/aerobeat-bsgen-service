import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalWorkoutRecordingStore } from "../src/local/workout-recording-store.js";
import { createRecordingAnalysisAdmission, recordingAnalysisJobKey } from "../src/domain/recording-analysis-admission.js";

const ids = (sessionId = "one") => ({ athleteId: "athlete", sessionId, deviceId: "camera" });
// Synthetic conservative pricing, NOT an AWS rate.
const settings = { rateMicrousdPerBilledSecond: 10, worstCaseBilledSeconds: 100, monthlyLimitMicrousd: 2000 };
async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "analysis-admission-"));
  let at = Date.parse("2026-12-31T23:59:50Z");
  const store = createLocalWorkoutRecordingStore({ root });
  const create = (config = settings, injectedStore = store) => createRecordingAnalysisAdmission({ store: injectedStore, settings: config, now: () => at });
  try { await run({ create, store, root, clock: (n) => { at = n; } }); }
  finally { await rm(root, { recursive: true, force: true }); }
}

test("same-job races across local store instances reserve and submit once", () => fixture(async ({ root, create }) => {
  let calls = 0;
  const a = create(), b = create(settings, createLocalWorkoutRecordingStore({ root }));
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b).admit(ids(), async () => { calls++; })));
  assert.equal(calls, 1);
  assert.equal(results.filter((r) => r.status === "submitted").length, 1);
  assert.equal((await a.admit(ids(), async () => { calls++; })).status, "existing");
  assert.equal(calls, 1);
  assert.notEqual(recordingAnalysisJobKey(ids()), recordingAnalysisJobKey({ ...ids(), deviceId: "other" }));
}));

test("distinct simultaneous jobs occupy one global slot; busy is not budget pause", () => fixture(async ({ create }) => {
  const a = create(); let calls = 0;
  const r = await Promise.all(["a", "b"].map((id) => a.admit({ ...ids(id), athleteId: id }, async () => { calls++; })));
  assert.equal(calls, 1);
  assert.equal(r.filter((x) => x.reason === "analysis_busy").length, 1);
}));

test("CAS callback replay cannot call provider; rejected submit holds reservation and slot", () => fixture(async ({ create, store }) => {
  const replay = { read: store.read, transact: (key, fn) => store.transact(key, async (state) => {
    await fn(structuredClone(state)); // discarded CAS attempt
    return fn(state);
  }) };
  const a = create(settings, replay); let calls = 0;
  assert.equal((await a.admit(ids(), async () => { calls++; throw new Error("ambiguous provider result"); })).status, "held");
  assert.equal((await a.admit(ids(), async () => { calls++; })).status, "existing");
  assert.equal((await a.admit(ids("next"), async () => { calls++; })).reason, "analysis_busy");
  assert.equal(calls, 1);
}));

test("trusted settlement releases unused reserve; repeated settlement never charges twice", () => fixture(async ({ create }) => {
  const a = create();
  await a.admit(ids(), async () => {});
  const done = await a.finish(ids(), { billedWallSeconds: 10.01 });
  assert.equal(done.chargedMicrousd, 110);
  assert.equal((await a.finish(ids(), { billedWallSeconds: 99 })).duplicate, true);
  assert.equal((await a.admit(ids("two"), async () => {})).status, "submitted");
  await a.finish(ids("two"), { billedWallSeconds: 90 });
  assert.equal((await a.admit(ids("three"), async () => {})).reason, "monthly_compute_budget");
}));

test("limit, missing rate and invalid settings fail closed without provider calls", () => fixture(async ({ create }) => {
  let calls = 0; const submit = async () => { calls++; };
  for (const config of [undefined, {}, { ...settings, rateMicrousdPerBilledSecond: 0 }, { ...settings, monthlyLimitMicrousd: 10_000_001 }, { ...settings, worstCaseBilledSeconds: 1.5 }]) {
    // Explicit empty config for missing config (fixture helper defaults undefined).
    assert.equal((await create(config ?? {}).admit(ids(), submit)).reason, "analysis_configuration");
  }
  const r = await create({ ...settings, monthlyLimitMicrousd: 999 }).admit(ids(), submit);
  assert.equal(r.reason, "monthly_compute_budget");
  assert.equal(r.message, "Analysis is paused this month.");
  assert.equal(r.nextMonthAtMs, Date.parse("2027-01-01T00:00:00Z"));
  assert.equal(calls, 0);
}));

test("UTC rollover cannot bypass active job or cross-month budget", () => fixture(async ({ create, clock }) => {
  const a = create({ ...settings, monthlyLimitMicrousd: 1000 });
  await a.admit(ids(), async () => {});
  clock(Date.parse("2027-01-01T00:00:05Z"));
  assert.equal((await a.admit(ids("next"), async () => {})).reason, "analysis_busy");
  await a.finish(ids(), { billedWallSeconds: 100 });
  const r = await a.admit(ids("next"), async () => {});
  assert.equal(r.reason, "monthly_compute_budget");
  assert.equal(r.nextMonthAtMs, Date.parse("2027-02-01T00:00:00Z"));
  clock(Date.parse("2027-02-01T00:00:00Z"));
  assert.equal((await a.admit(ids("next"), async () => {})).status, "submitted");
}));

test("reservation is durable before submit; invalid settlement holds until trusted zero-cost reconciliation", () => fixture(async ({ create, store }) => {
  const a = create();
  let observed;
  await a.admit(ids(), async ({ jobKey, deadlineAtMs }) => {
    observed = { snapshot: await store.read("__private_recording_analysis_compute__"), jobKey, deadlineAtMs };
    throw new Error("known synthetic rejection");
  });
  assert.ok(observed);
  assert.deepEqual(observed.snapshot.sessions, {}); assert.deepEqual(observed.snapshot.slots, []);
  assert.equal(observed.snapshot.analysisAdmission.active, observed.jobKey);
  assert.equal(observed.snapshot.analysisAdmission.months["2026-12"].reserved, 1000);
  assert.equal(observed.deadlineAtMs, Date.parse("2027-01-01T00:01:30Z"));
  await assert.rejects(a.finish(ids(), { billedWallSeconds: -1 }), /Invalid billed/);
  assert.equal((await a.admit(ids("next"), async () => {})).reason, "analysis_busy");
  assert.equal((await a.finish(ids(), { billedWallSeconds: 0 })).chargedMicrousd, 0);
  assert.equal((await a.admit(ids("next"), async () => {})).status, "submitted");
}));

test("over-reservation billed cost is charged and future admission latches closed", () => fixture(async ({ create, clock }) => {
  const a = create();
  await a.admit(ids(), async () => {});
  const r = await a.finish(ids(), { billedWallSeconds: 101 });
  assert.equal(r.chargedMicrousd, 1010); assert.equal(r.overrun, true);
  clock(Date.parse("2027-02-01T00:00:00Z"));
  assert.equal((await a.admit(ids("next"), async () => {})).reason, "analysis_cost_overrun");
}));
