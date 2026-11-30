// @ts-check
// Admission and queue behaviour.
//
// The queue tests are the interesting ones: leases must make abandoned work
// recoverable without ever letting two workers both publish a result. The fence is
// the part that is easy to get wrong and impossible to notice until it corrupts a
// cache entry.

import assert from "node:assert/strict";
import { suite, test, expectCode } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TIERS, admitColdGeneration, principalFromClaims, quotaCost } from "../src/domain/admission.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";

/** @returns {Promise<string>} */
async function tempRoot() {
  return mkdtemp(join(tmpdir(), "aerobeat-queue-"));
}

suite("admission");

test("guests cannot start a cold generation", async () => {
  const r = admitColdGeneration(null, { kind: "single", items: 1, usedToday: 0 });
  assert.equal(r.admitted, false);
  assert.equal(/** @type {{code:string}} */ (r).code, "unauthenticated");
});
test("every signed-in tier can request at least one cold generation", () => {
  for (const tier of /** @type {("free"|"paid"|"admin")[]} */ (["free", "paid", "admin"])) {
    const r = admitColdGeneration({ subject: "u", tier, verified: true }, { kind: "single", items: 1, usedToday: 0 });
    assert.equal(r.admitted, true, `${tier} must be able to request`);
  }
});
test("free and paid are bounded, admin is not", () => {
  const free = admitColdGeneration(
    { subject: "u", tier: "free", verified: true },
    { kind: "single", items: 1, usedToday: TIERS.free.coldQuota },
  );
  assert.equal(free.admitted, false);
  assert.equal(/** @type {{code:string}} */ (free).code, "quota_exhausted");

  const admin = admitColdGeneration(
    { subject: "u", tier: "admin", verified: true },
    { kind: "single", items: 1, usedToday: 999999 },
  );
  assert.equal(admin.admitted, true);
});
test("a playlist is charged per song, so one click can exhaust a day", () => {
  assert.equal(quotaCost("playlist", 40), 40);
  const r = admitColdGeneration(
    { subject: "u", tier: "paid", verified: true },
    { kind: "playlist", items: 100, usedToday: 0 },
  );
  assert.equal(r.admitted, false);
  assert.equal(/** @type {{code:string}} */ (r).code, "quota_exhausted");
});
test("playlists and batch are paid-only", () => {
  const freePlaylist = admitColdGeneration(
    { subject: "u", tier: "free", verified: true },
    { kind: "playlist", items: 5, usedToday: 0 },
  );
  assert.equal(/** @type {{code:string}} */ (freePlaylist).code, "forbidden_tier");
  const paidPlaylist = admitColdGeneration(
    { subject: "u", tier: "paid", verified: true },
    { kind: "playlist", items: 5, usedToday: 0 },
  );
  assert.equal(paidPlaylist.admitted, true);
});

test("identity claims map onto tiers, and unknown tiers are rejected", async () => {
  assert.equal(principalFromClaims(null), null);
  const p = principalFromClaims({ subject: "abc", tier: "paid", verified: true });
  assert.equal(p?.tier, "paid");
  await expectCode(
    () => principalFromClaims({ subject: "abc", tier: "platinum", verified: true }),
    "invalid_request",
    "unknown tier",
  );
});

suite("queue leases");

test("enqueue is idempotent on the cache key", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  const spec = { intermediateKey: "k1", provider: "beatsaver", mapId: "5aa2", inputDigest: "d", priority: 1 };
  const a = await q.enqueue(spec);
  const b = await q.enqueue(spec);
  assert.equal(a.id, b.id, "a duplicate request must not create a second run");
  assert.equal((await q.list()).length, 1);
});

test("claim hands out the highest priority item first", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  await q.enqueue({ intermediateKey: "low", provider: "beatsaver", mapId: "a", inputDigest: "d", priority: 1 });
  await q.enqueue({ intermediateKey: "high", provider: "beatsaver", mapId: "b", inputDigest: "d", priority: 3 });
  const first = await q.claim({ leaseMs: 1000 });
  assert.equal(first?.intermediateKey, "high");
});

test("equal priority serves the oldest request first", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  const a = await q.enqueue({ intermediateKey: "a", provider: "beatsaver", mapId: "a", inputDigest: "d", priority: 1 });
  await new Promise((r) => setTimeout(r, 5));
  await q.enqueue({ intermediateKey: "b", provider: "beatsaver", mapId: "b", inputDigest: "d", priority: 1 });
  const claimed = await q.claim({ leaseMs: 1000 });
  assert.equal(claimed?.id, a.id, "oldest first prevents starvation within a tier");
});

test("a leased item is not handed to a second worker", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  await q.enqueue({ intermediateKey: "k", provider: "beatsaver", mapId: "a", inputDigest: "d", priority: 1 });
  const first = await q.claim({ leaseMs: 10_000 });
  assert.ok(first);
  const second = await q.claim({ leaseMs: 10_000 });
  assert.equal(second, null, "a live lease must block a second claim");
});

test("an expired lease makes the work recoverable", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  await q.enqueue({ intermediateKey: "k", provider: "beatsaver", mapId: "a", inputDigest: "d", priority: 1 });
  const t0 = Date.now();
  const first = await q.claim({ leaseMs: 1000, now: t0 });
  assert.ok(first);
  // Time passes without a heartbeat: the worker died.
  const reclaimed = await q.claim({ leaseMs: 1000, now: t0 + 5000 });
  assert.ok(reclaimed, "an abandoned lease must be recoverable");
  assert.equal(reclaimed.id, first.id);
  assert.notEqual(reclaimed.leaseId, first.leaseId, "reclaim issues a new fence");
  assert.equal(reclaimed.attempts, 2);
});

test("a stale lease cannot complete the item (the fence)", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  await q.enqueue({ intermediateKey: "k", provider: "beatsaver", mapId: "a", inputDigest: "d", priority: 1 });
  const t0 = Date.now();
  const first = await q.claim({ leaseMs: 1000, now: t0 });
  assert.ok(first);
  const reclaimed = await q.claim({ leaseMs: 1000, now: t0 + 5000 });
  assert.ok(reclaimed);

  // The first worker finishes late and tries to publish. Without this fence, two
  // runs of the same map could both land and one would silently overwrite the other.
  await expectCode(
    () => q.complete(first.id, /** @type {string} */ (first.leaseId)),
    "stale_lease",
    "late worker publishing after losing its lease",
  );
  // The rightful owner still succeeds.
  await q.complete(reclaimed.id, /** @type {string} */ (reclaimed.leaseId));
  assert.equal((await q.get(reclaimed.id))?.state, "done");
});

test("a stale lease cannot record a failure either", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  await q.enqueue({ intermediateKey: "k", provider: "beatsaver", mapId: "a", inputDigest: "d", priority: 1 });
  const t0 = Date.now();
  const first = await q.claim({ leaseMs: 1000, now: t0 });
  assert.ok(first);
  await q.claim({ leaseMs: 1000, now: t0 + 5000 });
  await expectCode(
    () => q.fail(first.id, /** @type {string} */ (first.leaseId), "boom"),
    "stale_lease",
    "late worker failing after losing its lease",
  );
});

test("heartbeat extends a live lease but cannot resurrect a lapsed one", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  await q.enqueue({ intermediateKey: "k", provider: "beatsaver", mapId: "a", inputDigest: "d", priority: 1 });
  const t0 = Date.now();
  const claimed = await q.claim({ leaseMs: 1000, now: t0 });
  assert.ok(claimed);

  const extended = await q.heartbeat(claimed.id, 5000, t0 + 500);
  assert.ok(extended, "a live lease can be extended");
  // After extension the item is still ours at a time the original lease would have died.
  const blocked = await q.claim({ leaseMs: 1000, now: t0 + 3000 });
  assert.equal(blocked, null, "an extended lease still blocks others");

  // Past the extended expiry, heartbeat must fail rather than quietly take ownership.
  const tooLate = await q.heartbeat(claimed.id, 5000, t0 + 20_000);
  assert.equal(tooLate, null, "a lapsed lease must not be resurrected by heartbeat");
});

test("a completed item is not re-claimable", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  await q.enqueue({ intermediateKey: "k", provider: "beatsaver", mapId: "a", inputDigest: "d", priority: 1 });
  const claimed = await q.claim({ leaseMs: 1000 });
  assert.ok(claimed);
  await q.complete(claimed.id, /** @type {string} */ (claimed.leaseId));
  assert.equal(await q.claim({ leaseMs: 1000 }), null);
});
test("minPriority lets paid GPUs skip backfill items", async () => {
  const { createLocalQueueStore } = await import("../src/local/queue-store.js");
  const { mkdtemp } = await import("node:fs/promises"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  const q = createLocalQueueStore({ root: await mkdtemp(join(tmpdir(), "q-")) });
  await q.enqueue({ intermediateKey: "b", provider: "beatsaver", mapId: "b", inputDigest: "d", priority: 0 });
  assert.equal(await q.claim({ leaseMs: 1000, minPriority: 1 }), null, "AWS skips backfill");
  await q.enqueue({ intermediateKey: "a", provider: "beatsaver", mapId: "a", inputDigest: "d", priority: 1 });
  assert.equal((await q.claim({ leaseMs: 1000, minPriority: 1 }))?.mapId, "a");
  assert.equal((await q.claim({ leaseMs: 1000 }))?.mapId, "b", "Sparks take backfill");
});
