// @ts-check
// Queue position and time range (aerobeat-web-assembly-0h53s).
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { createQueueEstimator, claimOrder } from "../src/domain/queue-estimate.js";

const T0 = Date.parse("2026-12-21T23:00:00Z");
const iso = (/** @type {number} */ s) => new Date(T0 + s * 1000).toISOString();

/** @param {any[]} rows @param {{at?: number}} [o] */
function fixture(rows, o = {}) {
  const clock = { t: o.at ?? T0 + 600_000 };
  let scans = 0;
  const est = createQueueEstimator({
    list: async () => { scans++; return rows.map((r) => ({ ...r })); },
    get: async (id) => rows.find((r) => r.id === id) ?? null,
    now: () => clock.t, refreshMs: 30_000, maxAgeMs: 120_000,
    runtimeSeconds: [60, 180], startupSeconds: [120, 420],
  });
  return { est, clock, scans: () => scans };
}
const q = (/** @type {string} */ id, /** @type {number} */ priority, /** @type {number} */ s, extra = {}) => ({ id, state: "queued", priority, enqueuedAt: iso(s), leaseExpiresAt: 0, ...extra });

suite("queue estimate: position");

test("position follows claim order: priority first, then oldest, id breaks exact ties", async () => {
  const rows = [q("a", 1, 10), q("b", 2, 50), q("c", 1, 5), q("t2", 1, 20), q("t1", 1, 20)];
  const { est } = fixture(rows);
  const pos = async (/** @type {string} */ id) => (await est.estimate({ jobId: id, state: "queued" }))?.queuePosition;
  assert.equal(await pos("b"), 1, "higher priority is first even when newer");
  assert.equal(await pos("c"), 2);
  assert.equal(await pos("a"), 3);
  assert.equal(await pos("t1"), 4, "same priority and time: id order, stable");
  assert.equal(await pos("t2"), 5);
  assert.deepEqual([...rows].sort(claimOrder).map((r) => r.id), ["b", "c", "a", "t1", "t2"]);
});

test("a live lease is not ahead; an expired lease is claimable again and counts ahead", async () => {
  const at = T0 + 600_000;
  const rows = [
    q("live", 1, 1, { state: "leased", leaseExpiresAt: at + 60_000, leasedAt: at - 30_000 }),
    q("lapsed", 1, 2, { state: "leased", leaseExpiresAt: at - 1 }),
    q("me", 1, 3),
  ];
  const { est } = fixture(rows, { at });
  assert.equal((await est.estimate({ jobId: "me", state: "queued" }))?.queuePosition, 2);
});

test("a running (leased) job has no position but keeps a remaining-time range", async () => {
  const at = T0 + 600_000;
  const rows = [q("run", 1, 1, { state: "leased", leaseExpiresAt: at + 600_000, leasedAt: at - 30_000 })];
  const { est } = fixture(rows, { at });
  const e = await est.estimate({ jobId: "run", state: "leased" });
  assert.equal(e?.queuePosition, null);
  assert.equal(e?.etaSecondsMin, 30); // 60 s low run time minus 30 s elapsed
  assert.equal(e?.etaSecondsMax, 150);
});

test("a joined request sees the same single job position as its first requester", async () => {
  const rows = [q("x", 1, 1), q("shared", 1, 2)];
  const { est } = fixture(rows);
  const first = await est.estimate({ jobId: "shared", state: "queued" });
  const joined = await est.estimate({ jobId: "shared", state: "queued" });
  assert.deepEqual(joined, first);
  assert.equal(first?.queuePosition, 2);
});

test("done and failed jobs get no queue fields", async () => {
  const rows = [q("d", 1, 1, { state: "done" }), q("f", 1, 2, { state: "failed" })];
  const { est } = fixture(rows);
  assert.equal(await est.estimate({ jobId: "d", state: "done" }), null);
  assert.equal(await est.estimate({ jobId: "f", state: "failed" }), null);
});

test("done and failed rows never count ahead", async () => {
  const rows = [q("d", 3, 1, { state: "done" }), q("f", 3, 2, { state: "failed" }), q("me", 1, 3)];
  const { est } = fixture(rows);
  assert.equal((await est.estimate({ jobId: "me", state: "queued" }))?.queuePosition, 1);
});

test("priority-zero backfill gets no position and never counts ahead of athletes", async () => {
  const rows = [q("bf", 0, 1), q("me", 1, 5)];
  const { est } = fixture(rows);
  assert.equal((await est.estimate({ jobId: "me", state: "queued" }))?.queuePosition, 1);
  assert.deepEqual(await est.estimate({ jobId: "bf", state: "queued" }), { queuePosition: null, etaSeconds: null, etaSecondsMin: null, etaSecondsMax: null });
});

suite("queue estimate: time range");

test("busy workers: range grows with the jobs ahead and has no start-up time", async () => {
  const at = T0 + 600_000;
  const rows = [q("run", 1, 1, { state: "leased", leaseExpiresAt: at + 600_000, leasedAt: at - 10_000 }), q("a", 1, 2), q("b", 1, 3), q("me", 1, 4)];
  const { est } = fixture(rows, { at });
  const e = await est.estimate({ jobId: "me", state: "queued" });
  assert.equal(e?.queuePosition, 3);
  // One busy worker, two ahead: low 2*60+60; high (2+1)*180 + 180 for the running job.
  assert.equal(e?.etaSecondsMin, 180);
  assert.equal(e?.etaSecondsMax, 720);
  assert.equal(e?.etaSeconds, 450);
});

test("measured recent runs replace the default run time", async () => {
  const at = T0 + 3_600_000;
  const done = [30, 40, 50, 60].map((sec, i) => q(`d${i}`, 1, i, { state: "done", leasedAt: at - 600_000 - sec * 1000, doneAt: at - 600_000 }));
  const rows = [...done, q("me", 1, 100)];
  const { est } = fixture(rows, { at });
  const e = await est.estimate({ jobId: "me", state: "queued" });
  assert.equal(e?.queuePosition, 1);
  assert.equal(e?.etaSecondsMin, 38); // 25th percentile of 30..60
  assert.equal(e?.etaSecondsMax, 53); // 75th percentile
});

test("nothing running and nothing recent: start-up time is added", async () => {
  const rows = [q("me", 1, 590)]; // waited 10 s
  const { est } = fixture(rows);
  const e = await est.estimate({ jobId: "me", state: "queued" });
  assert.equal(e?.etaSecondsMin, 180); // 120 start-up + 60
  assert.equal(e?.etaSecondsMax, 600); // 420 + 180
});

test("workers look offline: position stays, time is unknown", async () => {
  const at = T0 + 3_600_000;
  const rows = [q("old", 1, 0), q("me", 1, 10)]; // waited ~1 h, nothing busy or done
  const { est } = fixture(rows, { at });
  const e = await est.estimate({ jobId: "me", state: "queued" });
  assert.equal(e?.queuePosition, 2);
  assert.equal(e?.etaSeconds, null);
  assert.equal(e?.etaSecondsMin, null);
  assert.equal(e?.etaSecondsMax, null);
});

suite("queue estimate: snapshot");

test("polls reuse one snapshot; a refresh happens only after refreshMs", async () => {
  const rows = [q("me", 1, 1)];
  const f = fixture(rows);
  for (let i = 0; i < 10; i++) await f.est.estimate({ jobId: "me", state: "queued" });
  assert.equal(f.scans(), 1, "never a scan per poll");
  f.clock.t += 31_000;
  await f.est.estimate({ jobId: "me", state: "queued" });
  assert.equal(f.scans(), 2);
});

test("a stale snapshot (refresh failing) returns unknown, never old numbers", async () => {
  const at = T0 + 600_000;
  let fail = false; const clock = { t: at };
  const est = createQueueEstimator({
    list: async () => { if (fail) throw new Error("scan failed"); return [q("me", 1, 590)]; },
    get: async () => q("me", 1, 590), now: () => clock.t, refreshMs: 30_000, maxAgeMs: 120_000,
  });
  assert.equal((await est.estimate({ jobId: "me", state: "queued" }))?.queuePosition, 1);
  fail = true;
  clock.t += 60_000;
  assert.equal((await est.estimate({ jobId: "me", state: "queued" }))?.queuePosition, 1, "within maxAge the last good snapshot is used");
  clock.t += 90_000;
  assert.deepEqual(await est.estimate({ jobId: "me", state: "queued" }), { queuePosition: null, etaSeconds: null, etaSecondsMin: null, etaSecondsMax: null });
});

test("an unknown job id returns unknown fields without throwing", async () => {
  const { est } = fixture([]);
  assert.deepEqual(await est.estimate({ jobId: "nope", state: "queued" }), { queuePosition: null, etaSeconds: null, etaSecondsMin: null, etaSecondsMax: null });
});

suite("queue estimate: review follow-ups");

test("BeatSaver and other athlete jobs are separate lines", async () => {
  const rows = [q("bs1", 1, 1, { provider: "beatsaver" }), q("up1", 1, 2, { provider: "upload" }), q("bs2", 1, 3, { provider: "beatsaver" }), q("up2", 1, 4, { provider: "upload" })];
  const { est } = fixture(rows);
  assert.equal((await est.estimate({ jobId: "bs2", state: "queued" }))?.queuePosition, 2);
  assert.equal((await est.estimate({ jobId: "up2", state: "queued" }))?.queuePosition, 2);
});

test("BeatSaver work gets no EC2 start-up time when idle", async () => {
  const rows = [q("me", 1, 590, { provider: "beatsaver" })];
  const { est } = fixture(rows);
  const e = await est.estimate({ jobId: "me", state: "queued" });
  assert.equal(e?.etaSecondsMin, 60);
  assert.equal(e?.etaSecondsMax, 180);
});

test("a run longer than usual has no time, never a stuck 0-30 s", async () => {
  const at = T0 + 600_000;
  const rows = [q("run", 1, 1, { state: "leased", leaseExpiresAt: at + 600_000, leasedAt: at - 400_000 })];
  const { est } = fixture(rows, { at });
  assert.deepEqual(await est.estimate({ jobId: "run", state: "leased" }), { queuePosition: null, etaSeconds: null, etaSecondsMin: null, etaSecondsMax: null });
});

test("after the first snapshot, a due refresh runs in the background", async () => {
  const clock = { t: T0 + 600_000 };
  let release = () => {}; let scans = 0;
  const est = createQueueEstimator({
    list: async () => { scans++; if (scans > 1) await new Promise((r) => { release = () => r(undefined); }); return [q("me", 1, 590)]; },
    get: async () => q("me", 1, 590), now: () => clock.t,
  });
  assert.equal((await est.estimate({ jobId: "me", state: "queued" }))?.queuePosition, 1);
  clock.t += 31_000;
  assert.equal((await est.estimate({ jobId: "me", state: "queued" }))?.queuePosition, 1, "served from the old snapshot while the scan is pending");
  assert.equal(scans, 2);
  release();
});

test("the first request waits at most firstWaitMs for a slow scan", async () => {
  const est = createQueueEstimator({ list: () => new Promise(() => {}), get: async () => q("me", 1, 590), firstWaitMs: 20 });
  const started = Date.now();
  assert.deepEqual(await est.estimate({ jobId: "me", state: "queued" }), { queuePosition: null, etaSeconds: null, etaSecondsMin: null, etaSecondsMax: null });
  assert.ok(Date.now() - started < 1000);
});

suite("queue estimate: full-family time (Dec 22)");

test("default per-song time is the measured full family (88-156 s)", async () => {
  const at = T0 + 600_000;
  const est = createQueueEstimator({ list: async () => [q("bs", 1, 590, { provider: "beatsaver" })], now: () => at });
  const e = await est.estimate({ jobId: "bs", state: "queued", item: q("bs", 1, 590, { provider: "beatsaver" }) });
  assert.equal(e?.etaSecondsMin, 88);
  assert.equal(e?.etaSecondsMax, 156);
});

test("a queued estimate does not depend on snapshot age (same answer in every container)", async () => {
  const rows = [q("a", 1, 1, { provider: "beatsaver" }), q("me", 1, 2, { provider: "beatsaver" })];
  const f = fixture(rows);
  const first = await f.est.estimate({ jobId: "me", state: "queued" });
  f.clock.t += 20_000; // same snapshot, 20 s later
  const later = await f.est.estimate({ jobId: "me", state: "queued" });
  assert.equal(f.scans(), 1);
  assert.deepEqual(later, first);
});

test("a snapshot older than maxAge waits for the refresh instead of answering null", async () => {
  const clock = { t: T0 + 600_000 }; let scans = 0;
  const est = createQueueEstimator({
    list: async () => { scans++; return [q("me", 1, 590)]; },
    get: async () => q("me", 1, 590), now: () => clock.t, firstWaitMs: 1000,
  });
  assert.equal((await est.estimate({ jobId: "me", state: "queued" }))?.queuePosition, 1);
  clock.t += 200_000; // container was frozen; snapshot is past maxAge
  assert.equal((await est.estimate({ jobId: "me", state: "queued" }))?.queuePosition, 1);
  assert.equal(scans, 2);
});
