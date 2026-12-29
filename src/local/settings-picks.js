// @ts-check
// Local SettingsStore and PickStore (JSON files). Same contracts as the DynamoDB ones.
//
// Settings: server-side knobs (tier caps, playlist sizes, schedule), read with defaults.
// Picks: the first time an athlete picks a song; replays are free, so only firsts count.

import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

// All playlist mutations for one local file share this process-local seam.
/** @type {Map<string, Promise<void>>} */
const playlistWrites = new Map();

/** Defaults (Derrick, 2026-11-30). Overridden per key by stored settings. */
export const DEFAULT_SETTINGS = Object.freeze({
  "tiers.free.dailyNewSongs": 0,
  "tiers.paid.dailyNewSongs": 12,
  "tiers.admin.dailyNewSongs": 1_000_000,
  "daily.enabled": true,
  "daily.size": 4,
  "daily.minSongs": 3,
  "daily.minMinutes": 15,
  "daily.maxMinutes": 25,
  "curation.derrickBatches": 4,
  "daily.releaseHourUtc": 5,
  "recommended.count": 3,
  "recommended.size": 10,
  "youtube.paidPerHour": 10,
  "conversion.restartsPerDay": 3,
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
  // Same day boundary as the daily playlist (05:00 UTC = midnight ET).
  const day = (/** @type {number} */ t) => new Date(t - 5 * 3_600_000).toISOString().slice(0, 10);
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
    /** Account removal, including its historical pick counters. @param {string} athleteId */
    async remove(athleteId) { const d = await f.load(); for (const k of Object.keys(d)) if (k.startsWith(`${athleteId}|`)) delete d[k]; await f.save(d); },
    /** Counted (non-free) picks today. @param {string} athleteId */
    async countedToday(athleteId) {
      const today = day(now());
      return Object.entries(await f.load()).filter(([k, v]) => k.startsWith(`${athleteId}|`) && v.day === today && v.via === "pick").length;
    },
  };
}

/** Local PlaylistStore. @param {{root: string}} o */
export function createLocalPlaylistStore({ root }) {
  const file = resolve(root, "playlists.json");
  const f = loader(file);
  /** @param {(d: any) => void} change */
  function mutate(change) {
    const result = (playlistWrites.get(file) ?? Promise.resolve()).then(async () => { const d = await f.load(); change(d); await f.save(d); });
    playlistWrites.set(file, result.then(() => {}, () => {}));
    return result;
  }
  return {
    /** @param {any} p */
    async put(p) { await mutate((d) => { d[`p:${p.id}`] = p; }); },
    /** One snapshot-conditional file replacement publishes all three changes together.
     * @param {{candidate: any, original: any, scheduled: any, archived: any, date: string}} change */
    async atomicReplace({ candidate, original, scheduled, archived, date }) {
      await mutate((d) => {
        if (candidate.id === original.id || candidate.status !== "derrick_pending" || candidate.revises !== original.id || original.status !== "scheduled" || candidate.date !== date || original.date !== date || d[`d:${date}`] !== original.id || !isDeepStrictEqual(d[`p:${candidate.id}`], candidate) || !isDeepStrictEqual(d[`p:${original.id}`], original)) throw Object.assign(new Error("stale playlist replacement"), { code: "invalid_request" });
        d[`p:${candidate.id}`] = scheduled;
        d[`p:${original.id}`] = archived;
        d[`d:${date}`] = candidate.id;
      });
    },
    /** @param {string} id */
    async get(id) { return (await f.load())[`p:${id}`] ?? null; },
    async all() { return Object.entries(await f.load()).filter(([k]) => k.startsWith("p:")).map(([, v]) => v); },
    /** @param {string} date @param {string | null} id */
    async setDay(date, id) { await mutate((d) => { if (id) d[`d:${date}`] = id; else delete d[`d:${date}`]; }); },
    /** @param {string} date */
    async getDay(date) { return (await f.load())[`d:${date}`] ?? null; },
  };
}

/** Local ActivityStore + song-info cache. @param {{root: string}} o */
export function createLocalActivityStore({ root }) {
  const f = loader(join(root, "activity.json"));
  const history = loader(join(root, "for-you.json"));
  let writing = Promise.resolve();
  return {
    /** @param {any} e */
    async add(e) { const d = await f.load(); (d.events ??= []).push(e); await f.save(d); },
    /** @param {string} a @param {string} since */
    async recent(a, since) { return ((await f.load()).events ?? []).filter((/** @type {any} */ e) => e.athleteId === a && e.at >= since); },
    /** @param {string} a */
    async remove(a) { const d = await f.load(); d.events = (d.events ?? []).filter((e) => e.athleteId !== a); delete d.forgotten?.[a]; await f.save(d); },
    /** Removed-run tombstone (bfbg.50): a later post of this completionId credits nothing. @param {string} a @param {string} completionId */
    async forgetRunId(a, completionId) { const d = await f.load(); ((d.forgotten ??= {})[a] ??= {})[completionId] = new Date().toISOString(); await f.save(d); },
    /** @param {string} a @param {string} completionId */
    async isRunForgotten(a, completionId) { return Boolean((await f.load()).forgotten?.[a]?.[completionId]); },
    /** One workout-history run (bfbg.50): only these event ids of this athlete. @param {string} a @param {string[]} ids */
    async removeEvents(a, ids) { const drop = new Set(ids); const d = await f.load(); d.events = (d.events ?? []).filter((e) => e.athleteId !== a || !drop.has(e.id)); await f.save(d); },
    /** @param {string} since */
    async since(since) { return ((await f.load()).events ?? []).filter((/** @type {any} */ e) => e.at >= since); },
    /** @param {string} w @param {any[]} rows */
    async putPopularity(w, rows) { const d = await f.load(); (d.pop ??= {})[w] = { at: new Date().toISOString(), rows }; await f.save(d); },
    /** @param {string} w */
    async getPopularity(w) { return (await f.load()).pop?.[w] ?? null; },
    /** @param {string} song */
    async getSongInfo(song) { return (await f.load()).info?.[song] ?? null; },
    /** @param {string} song @param {any} info */
    async putSongInfo(song, info) { const d = await f.load(); (d.info ??= {})[song] = info; await f.save(d); },
    /** @param {string} athlete */
    async getMixes(athlete) { return (await history.load())[`mix:${athlete}`] ?? []; },
    /** @param {string} athlete @param {any[]} mixes @param {string | undefined} previous */
    async saveMixes(athlete, mixes, previous) {
      const save = writing.then(async () => {
        const data = await history.load(), key = `mix:${athlete}`;
        if (data[key]?.[0]?.date !== previous) return false;
        data[key] = mixes;
        await history.save(data);
        return true;
      });
      writing = save.then(() => {}, () => {});
      return save;
    },
  };
}

/** Local rating store. @param {{root: string}} o */
export function createLocalRatingStore({ root }) {
  const f = loader(join(root, "ratings.json"));
  return {
    /** @param {string} a */
    async get(a) { return (await f.load())[a] ?? null; },
    /** @param {string} a @param {any} rec */
    async put(a, rec) { const d = await f.load(); d[a] = rec; await f.save(d); },
    /** @param {string} a */
    async remove(a) { const d = await f.load(); delete d[a]; await f.save(d); },
  };
}

/** Local key-value store with TTL (device codes). @param {{root: string, now?: () => number}} o */
export function createLocalKv({ root, now = Date.now }) {
  const f = loader(join(root, "kv.json"));
  return {
    /** @param {string} k */
    async get(k) { const e = (await f.load())[k]; return e && e.exp > now() ? e.v : null; },
    /** @param {string} k @param {any} v @param {number} ttl */
    async put(k, v, ttl) { const d = await f.load(); d[k] = { v, exp: now() + ttl * 1000 }; await f.save(d); },
    /** @param {string} k */
    async del(k) { const d = await f.load(); delete d[k]; await f.save(d); },
    /** Approved device grants only; never export their codes/tokens. @param {string} a */
    async removeAccount(a) { const d = await f.load(); for (const [k, e] of Object.entries(d)) if (k.startsWith("device#") && e.v?.athleteId === a) { if (e.v.userCode) delete d[`usercode#${e.v.userCode}`]; delete d[k]; } await f.save(d); },
  };
}

/** Local social store (friends profiles and unique keys: codes, handles). @param {{root: string}} o */
export function createLocalSocialStore({ root }) {
  const f = loader(join(root, "social.json"));
  const store = {
    /** @param {string} a */
    async getProfile(a) { return (await f.load()).profiles?.[a] ?? null; },
    /** @param {string} a @param {any} p @param {any} [expected] */
    async putProfile(a, p, expected) {
      const d = await f.load();
      if (expected !== undefined && !isDeepStrictEqual(d.profiles?.[a] ?? null, expected)) return false;
      (d.profiles ??= {})[a] = p;
      await f.save(d);
      return true;
    },
    /** @param {string} a */
    async deleteProfile(a) { const d = await f.load(); delete d.profiles?.[a]; await f.save(d); },
    /** Save the profile and both handle lookups in one serialized file replacement. */
    async saveHandle(a, cur, next) {
      const d = await f.load();
      if (!isDeepStrictEqual(d.profiles?.[a], cur)) return "stale";
      const keys = d.keys ??= {};
      if (next?.handle) {
        const base = next.handle.toLowerCase();
        const name = `name#${base}`, full = `handle#${base}#${next.number}`;
        const retained = cur.handle?.toLowerCase() === base;
        if ((keys[name] && (!retained || keys[name] !== a)) ||
            (keys[full] && (!retained || keys[full] !== a))) return "taken";
        keys[name] = keys[full] = a;
      }
      if (cur.handle && cur.handle.toLowerCase() !== next?.handle?.toLowerCase()) {
        const base = cur.handle.toLowerCase();
        for (const key of [`name#${base}`, `handle#${base}#${cur.number}`]) {
          if (keys[key] === a) delete keys[key];
        }
      }
      if (next) d.profiles[a] = next;
      else delete d.profiles[a];
      await f.save(d);
      return "saved";
    },
    /** Claim a unique key; false if taken. @param {string} k @param {string} a */
    async claim(k, a) { const d = await f.load(); d.keys ??= {}; if (d.keys[k]) return false; d.keys[k] = a; await f.save(d); return true; },
    /** @param {string} k */
    async release(k) { const d = await f.load(); delete d.keys?.[k]; await f.save(d); },
    /** @param {string} k */
    async owner(k) { return (await f.load()).keys?.[k] ?? null; },
    async recordSong(board, athleteId, completionId, points, achievedAt, epoch, details = {}) {
      const x = await f.load();
      const items = x.items ??= {};
      const finishes = items[`song-finish#${athleteId}`] ??= {};
      const finish = `run#${completionId}`;
      if (finishes[finish]) return false;
      // The finish row keeps what this run wrote, so a history removal can rebuild the board.
      finishes[finish] = { d: { board, points, achievedAt, epoch, ...details } };
      const scores = items[board] ??= {};
      const best = `best#${athleteId}`, latest = `latest#${athleteId}`, global = `global#${athleteId}`;
      const row = sk => ({ d: { athleteId, points, achievedAt, epoch, sk, ...(sk === best ? details : {}) } });
      if (!scores[best] || points > scores[best].d.points) scores[best] = row(best);
      if (!scores[latest] || achievedAt >= scores[latest].d.achievedAt) scores[latest] = row(latest);
      if (epoch && (scores[global]?.d.epoch !== epoch || points > scores[global].d.points)) scores[global] = row(global);
      await f.save(x);
      return true;
    },
    async recordGlobal(board, athleteId, completionId, points, epoch) {
      const x = await f.load();
      const items = x.items ??= {};
      const finishes = items[`global-finish#${athleteId}`] ??= {};
      if (Object.hasOwn(finishes, completionId)) return false;
      Object.defineProperty(finishes, completionId, { value: { d: { board, points, epoch } }, enumerable: true, configurable: true });
      const scores = items[board] ??= {};
      const key = `best#${athleteId}#${epoch}`;
      const improved = !scores[key] || points > scores[key].d.points;
      if (improved) scores[key] = { d: { athleteId, points, epoch } };
      await f.save(x);
      return improved;
    },
    /** Leaderboard finishes of one athlete (bfbg.50 history removal). Older rows have only the id.
     * @param {"song"|"global"} kind @param {string} athleteId */
    async listFinishes(kind, athleteId) {
      const rows = (await f.load()).items?.[`${kind}-finish#${athleteId}`] ?? {};
      return Object.entries(rows).map(([sk, v]) => ({ ...(v?.d ?? {}), completionId: kind === "song" ? sk.slice(4) : sk }));
    },
    /** @param {"song"|"global"} kind @param {string} athleteId @param {string} completionId */
    async removeFinish(kind, athleteId, completionId) {
      const x = await f.load();
      delete x.items?.[`${kind}-finish#${athleteId}`]?.[kind === "song" ? `run#${completionId}` : completionId];
      await f.save(x);
    },
    // Generic items (friend graph): pk/sk with data and an optional expiry (epoch seconds).
    /** @param {string} pk @param {string} sk @param {any} d @param {number} [exp] */
    async put(pk, sk, d, exp) { const x = await f.load(); ((x.items ??= {})[pk] ??= {})[sk] = { d, ...(exp ? { exp } : {}) }; await f.save(x); },
    /** @param {string} pk @param {string} sk */
    async get(pk, sk) { const it = (await f.load()).items?.[pk]?.[sk]; return it && (!it.exp || it.exp * 1000 > Date.now()) ? it.d : null; },
    /** First write wins, including its original server timestamp. */
    async putIfAbsent(pk, sk, d) { const x = await f.load(); const items = ((x.items ??= {})[pk] ??= {}); if (items[sk]) return false; items[sk] = { d }; await f.save(x); return true; },
    /** @param {string} pk @param {string} sk */
    async del(pk, sk) { const x = await f.load(); delete x.items?.[pk]?.[sk]; await f.save(x); },
    /** @param {string} pk @param {string} prefix */
    async query(pk, prefix, { includeExpired = false } = {}) { return Object.entries((await f.load()).items?.[pk] ?? {}).filter(([k, v]) => k.startsWith(prefix) && (includeExpired || !v.exp || v.exp * 1000 > Date.now())).map(([sk, v]) => ({ sk, ...v.d, ...(v.exp ? { exp: v.exp } : {}) })); },
    /** Include historical reset handles, not only the current profile's keys. @param {string} a */
    async keysFor(a) { return Object.entries((await f.load()).keys ?? {}).filter(([key, owner]) => { if (owner === a || key.startsWith(`moderation-strike#${a}#`)) return true; if (!key.startsWith("moderation-report#")) return false; const decision = JSON.parse(owner); return decision.target === a || decision.reporter === a; }).map(([key]) => key); },
    /** @param {string} a */
    async clearCounters(a) { const d = await f.load(); for (const key of Object.keys(d.counters ?? {})) if (["report", "reacts", "smsstart", "smsday", "look", "req"].some(p => key.startsWith(`${p}#${a}#`))) delete d.counters[key]; await f.save(d); },
    /** All items whose pk starts with prefix (admin lists). @param {string} prefix */
    async scan(prefix) { return Object.entries((await f.load()).items ?? {}).filter(([k]) => k.startsWith(prefix)).flatMap(([pk, m]) => Object.entries(m).map(([sk, v]) => ({ pk, sk, ...v.d }))); },
    /** Count within a window (rate limits). @param {string} k @param {number} ttlSec */
    async bump(k, ttlSec) { const x = await f.load(); const c = (x.counters ??= {})[k]; const n = c && c.exp > Date.now() ? c.n + 1 : 1; x.counters[k] = { n, exp: c && c.exp > Date.now() ? c.exp : Date.now() + ttlSec * 1000 }; await f.save(x); return n; },
  };
  // These read/modify/write operations share one file. Serialize them so concurrent
  // HTTP decisions have the same conditional-claim behavior as the Dynamo store,
  // without losing items or racing the temporary-file rename.
  let tail = Promise.resolve();
  for (const name of ["putProfile", "deleteProfile", "saveHandle", "claim", "release", "put", "putIfAbsent", "recordSong", "recordGlobal", "removeFinish", "del", "bump", "clearCounters"]) {
    const operation = store[name];
    store[name] = (...args) => {
      const result = tail.then(() => operation(...args));
      tail = result.then(() => {}, () => {});
      return result;
    };
  }
  return store;
}
