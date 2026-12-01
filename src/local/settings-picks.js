// @ts-check
// Local SettingsStore and PickStore (JSON files). Same contracts as the DynamoDB ones.
//
// Settings: server-side knobs (tier caps, playlist sizes, schedule), read with defaults.
// Picks: the first time an athlete picks a song; replays are free, so only firsts count.

import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";

/** Defaults (Derrick, 2026-11-30). Overridden per key by stored settings. */
export const DEFAULT_SETTINGS = Object.freeze({
  "tiers.free.dailyNewSongs": 0,
  "tiers.paid.dailyNewSongs": 12,
  "tiers.admin.dailyNewSongs": 1_000_000,
  "daily.enabled": true,
  "daily.size": 8,
  "daily.releaseHourUtc": 5,
  "recommended.count": 3,
  "recommended.size": 10,
  "youtube.paidPerHour": 10,
});

/** @param {string} file */
const loader = (file) => ({
  async load() { try { return JSON.parse(await readFile(file, "utf8")); } catch { return {}; } },
  /** @param {object} d */
  async save(d) { await mkdir(dirname(file), { recursive: true }); await writeFile(`${file}.tmp`, JSON.stringify(d)); await rename(`${file}.tmp`, file); },
});

/** @param {{root: string}} o */
export function createLocalSettingsStore({ root }) {
  const f = loader(join(root, "settings.json"));
  return {
    /** @returns {Promise<Record<string, unknown>>} */
    async all() { return { ...DEFAULT_SETTINGS, ...(await f.load()) }; },
    /** @param {Record<string, unknown>} changes */
    async set(changes) { await f.save({ ...(await f.load()), ...changes }); },
  };
}

/** @param {{root: string, now?: () => number}} o */
export function createLocalPickStore({ root, now = Date.now }) {
  const f = loader(join(root, "picks.json"));
  const day = (/** @type {number} */ t) => new Date(t).toISOString().slice(0, 10);
  return {
    /** @param {string} athleteId @param {string} song */
    async has(athleteId, song) { return Boolean((await f.load())[`${athleteId}|${song}`]); },
    /** @param {string} athleteId @param {string} song @param {string} via */
    async add(athleteId, song, via) {
      const d = await f.load(); const k = `${athleteId}|${song}`;
      if (d[k]) return false;
      d[k] = { at: now(), day: day(now()), via }; await f.save(d); return true;
    },
    /** Library: every song this athlete has added. @param {string} athleteId */
    async list(athleteId) {
      return Object.entries(await f.load()).filter(([k]) => k.startsWith(`${athleteId}|`)).map(([k, v]) => ({ song: k.slice(athleteId.length + 1), addedAt: new Date(v.at).toISOString(), via: v.via }));
    },
    /** Counted (non-free) picks today. @param {string} athleteId */
    async countedToday(athleteId) {
      const today = day(now());
      return Object.entries(await f.load()).filter(([k, v]) => k.startsWith(`${athleteId}|`) && v.day === today && v.via === "pick").length;
    },
  };
}

/** Local PlaylistStore. @param {{root: string}} o */
export function createLocalPlaylistStore({ root }) {
  const f = loader(join(root, "playlists.json"));
  return {
    /** @param {any} p */
    async put(p) { const d = await f.load(); d[`p:${p.id}`] = p; await f.save(d); },
    /** @param {string} id */
    async get(id) { return (await f.load())[`p:${id}`] ?? null; },
    async all() { return Object.entries(await f.load()).filter(([k]) => k.startsWith("p:")).map(([, v]) => v); },
    /** @param {string} date @param {string | null} id */
    async setDay(date, id) { const d = await f.load(); if (id) d[`d:${date}`] = id; else delete d[`d:${date}`]; await f.save(d); },
    /** @param {string} date */
    async getDay(date) { return (await f.load())[`d:${date}`] ?? null; },
  };
}
