// @ts-check
// Per-athlete usage counts: cold generations per UTC day, and YouTube requests per
// rolling hour (Derrick, 2026-11-29: YouTube is capped per athlete and overall).
//
// Only work that actually costs compute is charged. A cache hit, a join onto work
// already queued, or a converter-only re-run is free.

import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";

/** @param {number} t */
const utcDay = (t) => new Date(t).toISOString().slice(0, 10);

/** @param {{root: string, now?: () => number}} options */
export function createLocalUsageStore({ root, now = Date.now }) {
  const file = join(root, "usage.json");
  /** @returns {Promise<Record<string, {day: string, cold: number, youtube: number[]}>>} */
  async function load() {
    try { return JSON.parse(await readFile(file, "utf8")); } catch { return {}; }
  }
  /** @param {Record<string, unknown>} data */
  async function save(data) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, JSON.stringify(data));
    await rename(`${file}.tmp`, file);
  }
  /** @param {any} row @param {number} t */
  const fresh = (row, t) => ({ day: utcDay(t), cold: row?.day === utcDay(t) ? row.cold : 0, youtube: (row?.youtube ?? []).filter((x) => t - x < 3_600_000) });

  return {
    /** Raw owned usage, including previous-day data. @param {string} subject */
    async export(subject) { return (await load())[subject] ?? null; },
    /** @param {string} subject */
    async remove(subject) { const d = await load(); delete d[subject]; await save(d); },
    /** @param {string} subject */
    async read(subject) {
      const t = now();
      const r = fresh((await load())[subject], t);
      return { coldToday: r.cold, youtubeThisHour: r.youtube.length };
    },
    /** @param {string} subject @param {{cold: number, youtube: number}} cost */
    async charge(subject, cost) {
      const t = now();
      const data = await load();
      const r = fresh(data[subject], t);
      r.cold += cost.cold;
      for (let i = 0; i < cost.youtube; i += 1) r.youtube.push(t);
      data[subject] = r;
      await save(data);
    },
  };
}
