// @ts-check
// Tombstones for removed maps, plus an append-only audit log.
//
// A tombstone is what stops a removed map from coming straight back: without it,
// deleting the cache entry just means the next request regenerates it. Tombstones
// are keyed per map (provider + mapId), covering every version tier.

import { mkdir, readFile, writeFile, rename, appendFile } from "node:fs/promises";
import { dirname, join } from "node:path";

/**
 * @typedef {object} Tombstone
 * @property {string} provider
 * @property {string} mapId
 * @property {string} reason
 * @property {string} actor
 * @property {string} createdAt
 */

/** @param {{root: string}} options */
export function createLocalTakedownStore({ root }) {
  const file = join(root, "tombstones.json");
  const audit = join(root, "takedown-audit.jsonl");
  /** @param {string} p @param {string} m */
  const key = (p, m) => `${p}\u0000${m}`;

  /** @returns {Promise<Record<string, Tombstone>>} */
  async function load() {
    try {
      return JSON.parse(await readFile(file, "utf8"));
    } catch (error) {
      if (/** @type {{code?: string}} */ (error).code === "ENOENT") return {};
      throw error;
    }
  }
  /** @param {Record<string, Tombstone>} data */
  async function save(data) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(data, null, 2));
    await rename(`${file}.tmp`, file);
  }
  /** @param {Record<string, unknown>} event */
  async function log(event) {
    await mkdir(dirname(audit), { recursive: true });
    await appendFile(audit, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`);
  }

  return {
    /** @param {string} provider @param {string} mapId */
    async get(provider, mapId) {
      return (await load())[key(provider, mapId)] ?? null;
    },
    /** @param {Tombstone} stone @param {Record<string, unknown>} details */
    async put(stone, details = {}) {
      const data = await load();
      data[key(stone.provider, stone.mapId)] = stone;
      await save(data);
      await log({ action: "takedown", ...stone, ...details });
    },
    /** @param {string} provider @param {string} mapId @param {string} actor @param {string} reason */
    async lift(provider, mapId, actor, reason) {
      const data = await load();
      const existing = data[key(provider, mapId)];
      if (!existing) return false;
      delete data[key(provider, mapId)];
      await save(data);
      await log({ action: "lift", provider, mapId, actor, reason });
      return true;
    },
    async auditLog() {
      try {
        return (await readFile(audit, "utf8")).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
      } catch {
        return [];
      }
    },
  };
}
