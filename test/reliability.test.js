// @ts-check
// Reliability and recovery tests.
//
// The failure modes that matter for a durable cache are not "does it work when
// everything works". They are: does a crashed worker leave work stuck, does a
// duplicate request double-charge compute, does a partial write corrupt the catalog.
//
// These run against the real local stores, which is the point — a mock would not
// reproduce the write-then-rename behaviour that protects the catalog file.

import assert from "node:assert/strict";
import { suite, test, expectCode } from "../scripts/run-tests.js";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";

/** @returns {Promise<string>} */
async function tempRoot() {
  return mkdtemp(join(tmpdir(), "aerobeat-reliability-"));
}

suite("catalog durability");

test("the catalog survives a torn write", async () => {
  // The store writes to a temp file and renames. If it wrote in place, a crash
  // mid-write would leave unparseable JSON and lose every entry.
  const root = await tempRoot();
  const catalog = createLocalCatalogStore({ root });
  await catalog.putChart({ chartKey: "k1", provider: "beatsaver", mapId: "a", intermediateKey: "i1" });
  await catalog.putChart({ chartKey: "k2", provider: "beatsaver", mapId: "b", intermediateKey: "i2" });

  // A temp file left behind by an interrupted previous write must not affect reads.
  await writeFile(join(root, "catalog.json.tmp"), "{ this is not valid json");

  const entry = await catalog.getChart("k1");
  assert.equal(entry?.chartKey, "k1", "a stale temp file must not corrupt reads");
  assert.equal((await catalog.listByMap("beatsaver", "a")).length, 1);
});

test("deleting a chart removes only that chart", async () => {
  const root = await tempRoot();
  const catalog = createLocalCatalogStore({ root });
  await catalog.putChart({ chartKey: "k1", provider: "p", mapId: "a", intermediateKey: "i1" });
  await catalog.putChart({ chartKey: "k2", provider: "p", mapId: "b", intermediateKey: "i2" });
  await catalog.deleteChart("k1");
  assert.equal(await catalog.getChart("k1"), null);
  assert.ok(await catalog.getChart("k2"));
});

test("deleting an unknown chart is a no-op, not an error", async () => {
  const root = await tempRoot();
  const catalog = createLocalCatalogStore({ root });
  await catalog.deleteChart("never-existed");
  assert.equal((await catalog.listByMap("p", "a")).length, 0);
});

test("listByIntermediate finds every converter variant of one run", async () => {
  const root = await tempRoot();
  const catalog = createLocalCatalogStore({ root });
  await catalog.putChart({ chartKey: "c1", intermediateKey: "same", provider: "p", mapId: "a" });
  await catalog.putChart({ chartKey: "c2", intermediateKey: "same", provider: "p", mapId: "a" });
  await catalog.putChart({ chartKey: "c3", intermediateKey: "other", provider: "p", mapId: "b" });
  const found = await catalog.listByIntermediate("same");
  assert.equal(found.length, 2, "both converter variants share one intermediate");
});

suite("blob store safety");

test("a blob key cannot escape the store root", async () => {
  // Blob keys derive partly from provider input. Without this check, a crafted key
  // is an arbitrary file write.
  const root = await tempRoot();
  const blobs = createLocalBlobStore({ root });
  for (const bad of ["../escape.txt", "../../etc/passwd", "packages/../../out.txt"]) {
    await assert.rejects(
      () => blobs.put(bad, new Uint8Array([1])),
      /escapes the store root/,
      `key ${bad} must be rejected`,
    );
  }
});

test("reading a missing blob returns null rather than throwing", async () => {
  const blobs = createLocalBlobStore({ root: await tempRoot() });
  assert.equal(await blobs.get("packages/nothing.zip"), null);
  assert.equal(await blobs.has("packages/nothing.zip"), false);
});

test("put returns a digest that matches the bytes", async () => {
  const blobs = createLocalBlobStore({ root: await tempRoot() });
  const body = new Uint8Array([1, 2, 3, 4, 5]);
  const stored = await blobs.put("packages/a.zip", body);
  assert.equal(stored.bytes, 5);
  assert.match(stored.sha256, /^[0-9a-f]{64}$/);
  const roundTrip = await blobs.get("packages/a.zip");
  assert.deepEqual(Array.from(/** @type {Uint8Array} */ (roundTrip)), [1, 2, 3, 4, 5]);
});

test("list filters by prefix across nested keys", async () => {
  const root = await tempRoot();
  const blobs = createLocalBlobStore({ root });
  await blobs.put("packages/a.zip", new Uint8Array([1]));
  await blobs.put("packages/b.zip", new Uint8Array([2]));
  await blobs.put("other/c.zip", new Uint8Array([3]));
  const packages = await blobs.list("packages/");
  assert.equal(packages.length, 2);
  assert.ok(packages.every((p) => p.key.startsWith("packages/")));
});

suite("queue recovery");

test("a worker that never heartbeats loses its claim and the work returns", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  const item = await q.enqueue({
    intermediateKey: "k",
    provider: "beatsaver",
    mapId: "a",
    inputDigest: "d",
    priority: 1,
  });
  const t0 = Date.now();
  const claim = await q.claim({ leaseMs: 60_000, now: t0 });
  assert.ok(claim);

  // The worker process died. Time passes, nobody heartbeats.
  const later = await q.claim({ leaseMs: 60_000, now: t0 + 120_000 });
  assert.ok(later, "the abandoned item must be claimable again");
  assert.equal(later.id, item.id);
  assert.equal(later.attempts, 2, "the attempt count records the retry");
});

test("repeated reclaim keeps incrementing attempts so a poison item is visible", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  const item = await q.enqueue({
    intermediateKey: "k",
    provider: "beatsaver",
    mapId: "a",
    inputDigest: "d",
    priority: 1,
  });
  let now = Date.now();
  for (let i = 0; i < 3; i += 1) {
    await q.claim({ leaseMs: 1000, now });
    now += 5000;
  }
  const final = await q.get(item.id);
  assert.equal(final?.attempts, 3, "a repeatedly failing item accumulates attempts for diagnosis");
});

test("a failed item is not picked up again automatically", async () => {
  const q = createLocalQueueStore({ root: await tempRoot() });
  const item = await q.enqueue({
    intermediateKey: "k",
    provider: "beatsaver",
    mapId: "a",
    inputDigest: "d",
    priority: 1,
  });
  const claim = await q.claim({ leaseMs: 1000 });
  assert.ok(claim);
  await q.fail(item.id, /** @type {string} */ (claim.leaseId), "permanent failure");
  assert.equal(await q.claim({ leaseMs: 1000 }), null, "a failed item must not silently retry forever");
  const stored = await q.get(item.id);
  assert.equal(stored?.state, "failed");
  assert.equal(stored?.lastError, "permanent failure");
});

test("queue state is durable across store instances", async () => {
  // Two store instances over the same root model two processes sharing a filesystem
  // mount, which is the local approximation of two Lambda invocations.
  const root = await tempRoot();
  const a = createLocalQueueStore({ root });
  await a.enqueue({ intermediateKey: "k", provider: "beatsaver", mapId: "a", inputDigest: "d", priority: 1 });

  const b = createLocalQueueStore({ root });
  const claimed = await b.claim({ leaseMs: 1000 });
  assert.ok(claimed, "a second process must see work enqueued by the first");
  assert.equal(claimed.intermediateKey, "k");
});

test("a failed item is re-queued when requested again, not stranded", async () => {
  // Without this, a map whose run failed once returns compute_unavailable forever.
  const q = createLocalQueueStore({ root: await tempRoot() });
  const spec = { intermediateKey: "k", provider: "beatsaver", mapId: "a", inputDigest: "d", priority: 1 };
  const item = await q.enqueue(spec);
  const claim = await q.claim({ leaseMs: 1000 });
  await q.fail(item.id, /** @type {string} */ (claim?.leaseId), "transient");
  const again = await q.enqueue(spec);
  assert.equal(again.id, item.id, "same item, not a duplicate");
  assert.equal(again.state, "queued");
  const reclaim = await q.claim({ leaseMs: 1000 });
  assert.equal(reclaim?.id, item.id);
  assert.equal(reclaim?.attempts, 2, "the attempt history is kept");
});
