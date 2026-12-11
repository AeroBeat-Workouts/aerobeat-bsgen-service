// @ts-check
// Local catalog: accepted artifact keys and bytes stay unchanged across map aliases.
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { canonicalMapId } from "../domain/identity.js";
import { mutateStore } from "./store-mutation.js";

/** @param {{root: string}} options */
export function createLocalCatalogStore({ root }) {
  const file = join(root, "catalog.json");
  /** @returns {Promise<Record<string, any>>} */
  async function load() {
    try { return JSON.parse(await readFile(file, "utf8")); }
    catch (error) {
      if (/** @type {{code?: string}} */ (error).code === "ENOENT") return {};
      throw error;
    }
  }
  async function save(data) {
    await mkdir(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2));
    await rename(tmp, file);
  }
  return {
    async getChart(chartKey) { return (await load())[chartKey] ?? null; },
    async putChart(record) {
      return mutateStore(file, async () => {
        const data = await load();
        data[record.chartKey] = record;
        await save(data);
      });
    },
    async listByIntermediate(intermediateKey) {
      return Object.values(await load()).filter((r) => r.intermediateKey === intermediateKey);
    },
    async listByMap(provider, mapId) {
      const canonical = canonicalMapId(provider, mapId);
      return Object.values(await load()).filter((r) => r.provider === provider && canonicalMapId(provider, r.mapId) === canonical);
    },
    // Metadata-only conditional update: never replace a concurrent audio/package write.
    async associateSourceVersion(chartKey, association) {
      return mutateStore(file, async () => {
        const data = await load(), record = data[chartKey];
        if (!record || record.inputDigest !== association.inputDigest) return null;
        Object.assign(record, {
          sourceVersionHash: association.sourceVersionHash,
          sourceDownloadUrl: association.sourceDownloadUrl,
          sourceVersionVerifiedAt: association.sourceVersionVerifiedAt,
        });
        await save(data);
        return record;
      });
    },
    async deleteChart(chartKey) {
      return mutateStore(file, async () => {
        const data = await load();
        if (!(chartKey in data)) return;
        delete data[chartKey];
        await save(data);
      });
    },
  };
}
