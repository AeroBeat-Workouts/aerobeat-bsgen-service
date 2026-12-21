// @ts-check
// Local athlete store (one JSON file). Same contract as the DynamoDB store.
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";

/** @param {{root: string, now?: () => number}} o @returns {import("../seams/accounts.js").AthleteStore} */
export function createLocalAthleteStore({ root, now = Date.now }) {
  const file = join(root, "athletes.json");
  /** @returns {Promise<Record<string, import("../seams/accounts.js").Athlete>>} */
  const load = async () => { try { return JSON.parse(await readFile(file, "utf8")); } catch { return {}; } };
  /** @param {object} d */
  const save = async (d) => { await mkdir(dirname(file), { recursive: true }); await writeFile(`${file}.tmp`, JSON.stringify(d)); await rename(`${file}.tmp`, file); };
  const iso = () => new Date(now()).toISOString();
  /** @param {string} id @param {(a: any) => void} fn */
  async function update(id, fn) {
    const d = await load();
    if (!d[id]) throw Object.assign(new Error("no such athlete"), { code: "provider_not_found" });
    fn(d[id]); d[id].updatedAt = iso(); await save(d);
  }
  return {
    async findByIdentity(identity) {
      return Object.values(await load()).find(a => a.identities.includes(identity)) ?? null;
    },
    async findOrCreateByIdentity(identity, email) {
      const d = await load();
      const hit = Object.values(d).find((a) => a.identities.includes(identity));
      if (hit) return hit;
      const a = { athleteId: randomUUID(), tier: /** @type {const} */ ("free"), identities: [identity], ...(email ? { email } : {}), createdAt: iso(), updatedAt: iso() };
      d[a.athleteId] = a; await save(d); return a;
    },
    async get(id) { return (await load())[id] ?? null; },
    async setTier(id, tier) { await update(id, (a) => { a.tier = tier; }); },
    async setPrefs(id, prefs) { await update(id, (a) => { a.prefs = { ...(a.prefs ?? {}), ...prefs }; }); },
    async setRoles(id, roles) { await update(id, (a) => { a.roles = roles; }); },
    async setBillingRef(id, ref) { await update(id, (a) => { a.billingRef = ref; }); },
    /** Remove an athlete (under-13 at the age step). @param {string} id */
    async remove(id) { const d = await load(); delete d[id]; await save(d); },
    async findByEmail(email) { return Object.values(await load()).find((a) => a.email?.toLowerCase() === email.toLowerCase()) ?? null; },
  };
}
