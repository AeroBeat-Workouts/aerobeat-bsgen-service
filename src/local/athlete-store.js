// @ts-check
// Local athlete store (one JSON file). Same contract as the DynamoDB store.
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";

// Share the mutation lock across store instances for the same serving process.
const writes = new Map();
/** @param {{root: string, now?: () => number}} o */
export function createLocalAthleteStore({ root, now = Date.now }) {
  const file = resolve(join(root, "athletes.json"));
  const load = async () => { try { return JSON.parse(await readFile(file, "utf8")); } catch (e) { if (e.code === "ENOENT") return {}; throw e; } };
  const save = async d => { await mkdir(dirname(file), { recursive: true }); await writeFile(`${file}.tmp`, JSON.stringify(d)); await rename(`${file}.tmp`, file); };
  const iso = () => new Date(now()).toISOString();
  function mutate(fn) {
    const result = (writes.get(file) ?? Promise.resolve()).then(async () => {
      const d = await load(); const out = await fn(d); await save(d); return out;
    });
    writes.set(file, result.then(() => {}, () => {}));
    return result;
  }
  async function update(id, fn) {
    await mutate(d => {
      if (!d[id] || d[id].deleting) throw Object.assign(new Error("no active athlete"), { code: "provider_not_found" });
      fn(d[id]); d[id].updatedAt = iso();
    });
  }
  return {
    async findOrCreateByIdentity(identity, email) {
      return mutate(d => {
        const hit = Object.values(d).find(a => a.identities.includes(identity));
        if (hit) return hit;
        const a = { athleteId: randomUUID(), tier: "free", identities: [identity], ...(email ? { email } : {}), createdAt: iso(), updatedAt: iso() };
        d[a.athleteId] = a; return a;
      });
    },
    // Called only after the consent domain verifies a current grant. The binding
    // and privacy defaults are in the same serialized write as the new identity.
    async createChildByIdentity(identity, { enrollmentId, parentAthleteId } = {}) {
      if (![identity, enrollmentId, parentAthleteId].every(v => typeof v === "string" && v.trim())) throw Object.assign(new Error("identity, enrollment and parent are required"), { code: "invalid_request" });
      return mutate(d => {
        const hit = Object.values(d).find(a => a.identities.includes(identity));
        if (hit) {
          if (hit.deleting) throw Object.assign(new Error("account removal is pending"), { code: "unauthenticated" });
          if (hit.prefs?.childEnrollmentId !== enrollmentId || hit.prefs?.managingParentId !== parentAthleteId) throw Object.assign(new Error("identity already has another account binding"), { code: "input_stale" });
          return hit;
        }
        const t = iso();
        const a = { athleteId: randomUUID(), tier: "free", identities: [identity], prefs: { childEnrollmentId: enrollmentId, managingParentId: parentAthleteId, captureOptOut: true }, createdAt: t, updatedAt: t };
        d[a.athleteId] = a; return a;
      });
    },
    async get(id) { return (await load())[id] ?? null; },
    async setTier(id, tier) { await update(id, a => { a.tier = tier; }); },
    async setPrefs(id, prefs) { await update(id, a => { a.prefs = { ...(a.prefs ?? {}), ...prefs }; }); },
    async setRoles(id, roles) { await update(id, a => { a.roles = roles; }); },
    async setBillingRef(id, ref) { await update(id, a => { a.billingRef = ref; }); },
    async prepareRemoval(id) {
      return mutate(d => {
        const a = d[id]; if (!a) return null;
        if (a.deleting) return a;
        const t = iso();
        return d[id] = { athleteId: id, tier: "free", identities: [...a.identities], deleting: true, deletionRequestedAt: t, updatedAt: t };
      });
    },
    async pendingRemovals() { return Object.values(await load()).filter(a => a.deleting === true).map(a => a.athleteId); },
    // Read the authoritative athlete file, not consent links: a process may have
    // stopped after atomic child creation but before the consent-side link write.
    async managedChildren() {
      const text = v => typeof v === "string" && v.trim().length > 0;
      return Object.entries(await load()).filter(([id, a]) => a && (a.kind === undefined || a.kind === "athlete") && !a.deleting && id === a.athleteId && text(a.athleteId) && Array.isArray(a.identities) && a.identities.length > 0 && a.identities.every(text) && text(a.prefs?.childEnrollmentId) && text(a.prefs?.managingParentId))
        .map(([, a]) => ({ athleteId: a.athleteId, enrollmentId: a.prefs.childEnrollmentId, parentAthleteId: a.prefs.managingParentId }));
    },
    // Local identities/email lookups live in the account row, not separate aliases;
    // removing this row cannot delete another account's identities or email.
    async remove(id) { await mutate(d => { delete d[id]; }); },
    async findByEmail(email) { return Object.values(await load()).find(a => a.email?.toLowerCase() === email.toLowerCase()) ?? null; },
  };
}
