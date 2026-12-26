// @ts-check
// Local catalog store: one JSON file. Adequate for a corpus of thousands; the real
// corpus needs the table-backed AWS implementation, which must match this contract.

import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";

/**
 * @param {{root: string}} options
 */
export function createLocalCatalogStore({ root }) {
  const file = join(root, "catalog.json");

  /** @returns {Promise<Record<string, any>>} */
  async function load() {
    try {
      return JSON.parse(await readFile(file, "utf8"));
    } catch (error) {
      if (/** @type {{code?: string}} */ (error).code === "ENOENT") return {};
      throw error;
    }
  }

  /** @param {Record<string, any>} data */
  async function save(data) {
    await mkdir(dirname(file), { recursive: true });
    // Write-then-rename so a crash mid-write cannot leave a truncated catalog.
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2));
    await rename(tmp, file);
  }

  return {
    /** @param {string} chartKey */
    async getChart(chartKey) {
      const data = await load();
      return data[chartKey] ?? null;
    },

    /** @param {any} record */
    async putChart(record) {
      const data = await load();
      data[record.chartKey] = record;
      await save(data);
    },

    /** @param {string} chartKey @param {{inputDigest:string, sourceVersionHash:string, sourceDownloadUrl:string, sourceVersionVerifiedAt:string}} association */
    async associateSourceVersion(chartKey, { inputDigest, sourceVersionHash, sourceDownloadUrl, sourceVersionVerifiedAt }) {
      const data = await load();
      const record = data[chartKey];
      if (!record || record.inputDigest !== inputDigest) return null;
      Object.assign(record, { sourceVersionHash, sourceDownloadUrl, sourceVersionVerifiedAt });
      await save(data);
      return record;
    },

    /** @param {string} intermediateKey */
    async listByIntermediate(intermediateKey) {
      const data = await load();
      return Object.values(data).filter((r) => r.intermediateKey === intermediateKey);
    },

    /** @param {string} provider @param {string} mapId */
    async listByMap(provider, mapId) {
      const data = await load();
      return Object.values(data).filter((r) => r.provider === provider && r.mapId === mapId);
    },

    /** @param {string} chartKey */
    async deleteChart(chartKey) {
      const data = await load();
      if (!(chartKey in data)) return;
      delete data[chartKey];
      await save(data);
    },
  };
}