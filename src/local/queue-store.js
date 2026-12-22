// @ts-check
// Local queue store with leases and fencing tokens.
//
// Why leases: generation takes minutes. A worker can die mid-run. Without a lease
// the work is stuck forever; with a naive lease, two workers can both believe they
// own the item and both publish. The fence is what makes the second one's write
// rejectable.
//
// Semantics the AWS implementation must match:
// - enqueue is idempotent per intermediateKey: the cache key IS the idempotency key
// - claim picks the highest priority item whose lease has expired or was never taken
// - complete/fail require the exact current leaseId; a stale one is rejected
// - heartbeat extends a lease and returns null if ownership was lost

import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { admitRestart } from "../domain/restart-limit.js";
import { MAX_RECLAIMS } from "../domain/job-failure.js";
import { mutateStore } from "./store-mutation.js";

/**
 * @typedef {import("../seams/contracts.js").WorkItem} WorkItem
 */

/**
 * @param {{root: string, defaultLeaseMs?: number}} options
 */
export function createLocalQueueStore({ root, defaultLeaseMs = 120_000 }) {
  const file = join(root, "queue.json");

  /** @returns {Promise<Record<string, WorkItem>>} */
  async function load() {
    try {
      return JSON.parse(await readFile(file, "utf8"));
    } catch (error) {
      if (/** @type {{code?: string}} */ (error).code === "ENOENT") return {};
      throw error;
    }
  }

  /** @param {Record<string, WorkItem>} data */
  async function save(data) {
    await mkdir(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2));
    await rename(tmp, file);
  }

  async function promote(data, item, priority) {
    if (item && (item.state === "leased" || (item.state === "queued" && !item.leaseId)) && priority > item.priority) {
      item.priority = priority;
      await save(data);
    }
    return item ?? null;
  }

  const store = {
    async joinLive(existing, priority) {
      const data = await load();
      return promote(data, data[existing.id], priority);
    },
    /**
     * @param {{intermediateKey: string, provider: string, mapId: string, inputDigest: string, priority: number, payload?: Record<string, unknown>, restartLimit?: () => Promise<number>}} spec
     * @returns {Promise<WorkItem>}
     */
    async enqueue(spec) {
      const data = await load();
      // Idempotent on the cache key. A second request for the same work joins the
      // existing item instead of queueing a duplicate run.
      const existing = Object.values(data).find((i) => i.intermediateKey === spec.intermediateKey);
      // Join live work. Finished work is only re-queued when asked for again, which
      // means its result is gone (taken down and restored, or lost) or it failed:
      // returning the old finished item would strand the request forever.
      if (existing && (existing.state === "queued" || existing.state === "leased")) {
        return promote(data, existing, spec.priority);
      }
      if (existing) {
        if (spec.restartLimit) existing.restarts = admitRestart(existing, await spec.restartLimit());
        existing.state = "queued";
        delete existing.lastErrorCode; delete existing.reclaims;
        existing.leaseId = null;
        existing.leaseExpiresAt = 0;
        existing.priority = Math.max(existing.priority, spec.priority);
        existing.inputDigest = spec.inputDigest;
        if (spec.payload) existing.payload = spec.payload;
        existing.lastError = null;
        await save(data);
        return existing;
      }

      /** @type {WorkItem} */
      const item = {
        id: randomUUID(),
        intermediateKey: spec.intermediateKey,
        provider: spec.provider,
        mapId: spec.mapId,
        inputDigest: spec.inputDigest,
        priority: spec.priority,
        state: "queued",
        attempts: 0,
        leaseId: null,
        leaseExpiresAt: 0,
        enqueuedAt: new Date().toISOString(),
        lastError: null,
        ...(spec.payload ? { payload: spec.payload } : {}),
      };
      data[item.id] = item;
      await save(data);
      return item;
    },

    /**
     * @param {{leaseMs?: number, now?: number, minPriority?: number, maxPriority?: number, provider?: string, purpose?: string}} [options]
     * @returns {Promise<WorkItem | null>}
     */
    async claim({ leaseMs = defaultLeaseMs, now = Date.now(), minPriority = -Infinity, maxPriority = Infinity, provider, purpose } = {}) {
      const data = await load();
      /** @type {WorkItem[]} */
      const eligible = Object.values(data).filter(
        (i) =>
          (i.state === "queued" && i.leaseId === null) ||
          (i.state === "leased" && i.leaseExpiresAt <= now),
      ).filter((i) => (i.priority ?? 0) >= minPriority && (i.priority ?? 0) <= maxPriority &&
        (provider === undefined || i.provider === provider) && (purpose === undefined || i.payload?.purpose === purpose));
      if (eligible.length === 0) return null;

      // Highest priority first, then oldest. Ties on priority resolve to whoever
      // waited longest, so a busy paid tier cannot starve free requests forever.
      eligible.sort((a, b) => b.priority - a.priority || a.enqueuedAt.localeCompare(b.enqueuedAt));

      // A run whose worker keeps disappearing is failed instead of reclaimed forever.
      for (const lost of eligible.filter((i) => i.state === "leased" && (i.reclaims ?? 0) >= MAX_RECLAIMS)) {
        Object.assign(lost, { state: "failed", leaseId: null, leaseExpiresAt: 0, lastError: "the worker stopped too many times while preparing this song", lastErrorCode: "worker_lost" });
      }
      const live = eligible.filter((i) => i.state !== "failed");
      if (live.length < eligible.length) await save(data);
      if (live.length === 0) return null;
      const winner = live[0];
      if (winner.state === "leased") winner.reclaims = (winner.reclaims ?? 0) + 1;
      winner.state = "leased";
      winner.leaseId = randomUUID();
      winner.leaseExpiresAt = now + leaseMs;
      winner.attempts += 1;
      data[winner.id] = winner;
      await save(data);
      return winner;
    },

    /** @param {string} id @param {string} leaseId */
    async complete(id, leaseId) {
      const data = await load();
      const item = data[id];
      if (!item) throw new Error(`no such work item: ${id}`);
      if (item.leaseId !== leaseId) {
        // The fence. A worker whose lease expired and was reissued must not be able
        // to publish a result, or two runs of the same map could both land.
        throw Object.assign(new Error(`stale lease for work item ${id}; ownership was reassigned`), {
          code: "stale_lease",
        });
      }
      item.state = "done";
      item.leaseId = null;
      item.leaseExpiresAt = 0;
      data[id] = item;
      await save(data);
    },

    /** @param {string} id @param {string} leaseId @param {string} error @param {string | null} [code] */
    async fail(id, leaseId, error, code = null) {
      const data = await load();
      const item = data[id];
      if (!item) throw new Error(`no such work item: ${id}`);
      if (item.leaseId !== leaseId) {
        throw Object.assign(new Error(`stale lease for work item ${id}; ownership was reassigned`), {
          code: "stale_lease",
        });
      }
      item.state = "failed";
      item.leaseId = null;
      item.leaseExpiresAt = 0;
      item.lastError = error;
      if (code) item.lastErrorCode = code; else delete item.lastErrorCode;
      data[id] = item;
      await save(data);
    },

    /** @param {string} id @param {number} leaseMs @param {number} [now] */
    async heartbeat(id, leaseMs = defaultLeaseMs, now = Date.now()) {
      const data = await load();
      const item = data[id];
      if (!item || item.state !== "leased") return null;
      if (item.leaseExpiresAt <= now) return null; // already lapsed; do not resurrect
      item.leaseExpiresAt = now + leaseMs;
      data[id] = item;
      await save(data);
      return item;
    },

    /** Forget a job's restarts, e.g. after an outage. Does not start it. @param {string} id */
    async resetRestarts(id) {
      const data = await load();
      if (!data[id]) return null;
      delete data[id].restarts;
      await save(data);
      return data[id];
    },

    /** @param {string} intermediateKey */
    async findByKey(intermediateKey) {
      const data = await load();
      return Object.values(data).find((i) => i.intermediateKey === intermediateKey) ?? null;
    },

    /** @param {string} id */
    async get(id) {
      const data = await load();
      return data[id] ?? null;
    },

    async list() {
      const data = await load();
      return Object.values(data);
    },
  };
  for (const method of ["enqueue", "joinLive", "claim", "complete", "fail", "heartbeat", "resetRestarts"]) {
    const action = store[method];
    store[method] = (...args) => mutateStore(file, () => action(...args));
  }
  return store;
}