// BeatSaver catalog watchdog for Spark pre-baking. CPU only; never loads a model.
//
// Every cycle (default 10 minutes; popular backlog fed every FEED_MINUTES):
//  1. New maps: page /maps/latest?sort=FIRST_PUBLISHED newer than the saved cursor,
//     keep eligible ones (not NSFW, <= 8 minutes, Published) and enqueue them.
//  2. Popular backlog: enqueue the next BATCH ids from the popularity list.
//  3. Removals: re-check baked maps 50 at a time via /maps/ids. A map missing there is
//     confirmed with /maps/id/<id>; only a definite 404 is tombstoned (retain: true, so
//     charts stay but are never served or regenerated). Timeouts/429s are "unknown".
//  4. If backfill work is queued and fewer than PROCS workers run, start workers.
//
// State lives in STATE (JSON): cursor, popularity offset, baked ids, removal offset.
// Enqueue uses the deployed STABLE_VERSION; compatible older charts count as ready, so
// a new bsgen release cooks new songs and never replaces existing caches by itself.
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";

const env = process.env, HOME = String(env.HOME);
for (const k of ["SRC", "STABLE_WEIGHTS", "CONVERTER_VERSION"]) if (!env[k]) { console.error(`missing ${k}`); process.exit(2); }
const SRC = String(env.SRC);
const STATE = env.STATE ?? `${HOME}/aerobeat-prebake/watchdog-state.json`;
const LEDGER = env.LEDGER ?? `${HOME}/aerobeat-prebake/ledger.json`;
import { eligible } from './inventory.mjs';
const BATCH = Number(env.BATCH ?? 100), PROCS = Number(env.PROCS ?? 4), CYCLE_MS = Number(env.CYCLE_MINUTES ?? 10) * 60_000;
const API = "https://api.beatsaver.com";
const log = (m) => console.log(`${new Date().toISOString()} ${m}`);

const { createAwsStores } = await import(`${SRC}/aerobeat-vendor-aws/src/index.js`);
const { createPipeline } = await import(`${SRC}/aerobeat-bsgen-service/src/pipeline/generate.js`);
const { createBeatSaverProvider } = await import(`${SRC}/aerobeat-bsgen-service/src/providers/beatsaver.js`);
const WEIGHTS = String(env.STABLE_WEIGHTS);
const stores = await createAwsStores({ bucket: env.BUCKET ?? "aerobeat-charts-843645575621", ensure: false,
  tables: { catalog: "aerobeat-catalog", queue: "aerobeat-queue", takedowns: "aerobeat-takedowns" } });
const unused = async () => { throw new Error("watchdog never generates"); };
const pipeline = createPipeline({ ...stores,
  compute: { run: unused, capacity: async () => ({ available: false, devices: 0 }), weightsHash: async () => WEIGHTS },
  providers: { beatsaver: createBeatSaverProvider() }, gate: { inspect: unused }, workDir: "/tmp/aerobeat-watchdog",
  converter: { converterVersion: String(env.CONVERTER_VERSION), profileHash: "default" },
  versions: { stable: { version: env.STABLE_VERSION ?? "1.5.3", weightsHash: WEIGHTS }, preview: null, legacy: null } });

const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8"))
  : { cursor: new Date().toISOString(), popularOffset: Number(env.POPULAR_OFFSET ?? 0), baked: [], removalOffset: 0 };
state.retry ??= [];
const save = () => { writeFileSync(`${STATE}.tmp`, JSON.stringify(state)); renameSync(`${STATE}.tmp`, STATE); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Polite GET: one request at a time, Retry-After/429/5xx backoff. Returns null on 404. */
async function get(path) {
  for (let attempt = 0; attempt < 5; attempt++) {
    await sleep(500);
    const res = await fetch(`${API}${path}`, { headers: { "user-agent": "AeroBeat-prebake/1 (aerobeat-workouts.com)" } }).catch(() => null);
    if (res?.status === 404) return null;
    if (res?.ok) return res.json();
    const wait = Number(res?.headers.get("retry-after") ?? 0) * 1000 || 2 ** attempt * 5000;
    await sleep(wait + Math.random() * 1000);
  }
  throw Object.assign(new Error(`BeatSaver unavailable: ${path}`), { code: "unknown" });
}

const tracked = new Set(state.baked);
function track(id) {
  if (!tracked.has(id)) { tracked.add(id); state.baked.push(id); }
}

// A daily list supersedes yesterday's cursor. Never requeue terminal failures
// or already submitted maps merely because the count was refreshed.
let ledger;
function refreshLedger() {
  if (!existsSync(LEDGER)) return;
  ledger = JSON.parse(readFileSync(LEDGER, 'utf8'));
  if (state.asOf === ledger.asOf) return;
  for (const [id, status] of Object.entries(ledger.statuses)) {
    if (status === 'ready' || status === 'active') track(id);
  }
  state.retry = state.retry.filter(id => ledger.statuses[id] === 'missing' || !ledger.statuses[id]);
  state.asOf = ledger.asOf;
  state.feedOffset = 0;
}

async function enqueue(mapId) {
  try {
    const r = await pipeline.submit({ provider: "beatsaver", mapId }, { musicalAnalysisVersion: "1.0.0" }, { priority: 0, purpose: "backfill" });
    track(mapId);
    state.retry = state.retry.filter((id) => id !== mapId);
    return r.state === "done" ? "done" : r.fresh === false ? "joined" : "queued";
  } catch (e) {
    // Resolve/provider errors are retried next cycle; never silently skipped.
    if (!state.retry.includes(mapId)) state.retry.push(mapId);
    return `failed:${e?.code ?? "error"}`;
  }
}

async function discoverNew() {
  let added = 0, before = null, newest = state.cursor;
  for (let page = 0; page < 20; page++) {
    const q = `/maps/latest?sort=FIRST_PUBLISHED&automapper=true&pageSize=100${before ? `&before=${encodeURIComponent(before)}` : ""}`;
    const docs = (await get(q))?.docs ?? [];
    const fresh = docs.filter(d => Date.parse(d.uploaded) > Date.parse(state.cursor));
    for (const d of fresh) {
      if (Date.parse(d.uploaded) > Date.parse(newest)) newest = d.uploaded;
      if (eligible(d) && !tracked.has(d.id.toLowerCase())) { await enqueue(d.id.toLowerCase()); added++; }
    }
    if (fresh.length < docs.length || !docs.length) { state.cursor = newest; return added; }
    before = docs.at(-1).uploaded;
  }
  // Backlog larger than 20 pages: keep the old cursor so nothing is skipped; the
  // already-enqueued maps simply join/hit next cycle.
  return added;
}

async function submitEligible(ids) {
  const counts = {};
  for (let i = 0; i < ids.length; i += 50) {
    const group = ids.slice(i, i + 50);
    const found = await get(`/maps/ids/${group.join(',')}`);
    if (!found) throw Error('bulk metadata unavailable');
    const documents = new Map(Object.values(found).filter(Boolean).map(d => [d.id.toLowerCase(), d]));
    for (const id of group) {
      const d = documents.get(id) ?? await get(`/maps/id/${id}`);
      const result = d && eligible(d) && !await pipeline.isTakenDown({ provider: 'beatsaver', mapId: id })
        ? await enqueue(id) : 'excluded';
      if (result === 'excluded') state.retry = state.retry.filter(entry => entry !== id);
      counts[result] = (counts[result] ?? 0) + 1;
      await sleep(250);
    }
  }
  return counts;
}

async function popularBatch() {
  if (!ledger) return {};
  const batch = [];
  let offset = state.feedOffset;
  const end = offset < ledger.popularMissing ? ledger.popularMissing : ledger.missing.length;
  while (offset < end && batch.length < BATCH) {
    const id = ledger.missing[offset++];
    if (!tracked.has(id) && !state.retry.includes(id)) batch.push(id);
  }
  const counts = await submitEligible(batch);
  state.feedOffset = offset;
  return counts;
}

async function checkRemovals() {
  const chunk = state.baked.slice(state.removalOffset, state.removalOffset + 500);
  state.removalOffset = chunk.length < 500 ? 0 : state.removalOffset + 500;
  let removed = 0;
  for (let i = 0; i < chunk.length; i += 50) {
    const ids = chunk.slice(i, i + 50);
    const found = await get(`/maps/ids/${ids.join(",")}`).catch(() => null);
    if (!found) continue; // unknown, not deletion
    for (const id of ids) {
      const d = Object.entries(found).find(([k]) => k.toLowerCase() === id)?.[1];
      if (d && !d.deletedAt && !d.nsfw) continue;
      const single = d ?? await get(`/maps/id/${id}`).catch(() => "unknown");
      if (single === "unknown" || (single && !single.deletedAt && !single.nsfw)) continue;
      if (await pipeline.isTakenDown({ provider: "beatsaver", mapId: id })) continue;
      await pipeline.takedown({ provider: "beatsaver", mapId: id },
        { actor: "spark-prebake-watchdog", reason: single?.nsfw ? "provider-nsfw" : "provider-deleted", retain: true });
      removed++; log(`tombstoned ${id}`);
    }
  }
  return removed;
}

// No queue table scan: top up to PROCS workers; idle workers exit on their own.
function ensureWorkers() {
  let running = 0;
  try { running = Number(execFileSync("pgrep", ["-fc", "^node src/worker-idle[.]js$"]).toString().trim()); } catch { running = 0; }
  for (let i = running; i < PROCS; i++) {
    spawn("bash", [`${HOME}/aerobeat-prebake/start-worker.sh`, `w${i}`], { detached: true, stdio: "ignore" }).unref();
  }
  return { running };
}

async function retryFailed() {
  const ids = state.retry.slice(0, 50);
  const counts = await submitEligible(ids);
  return (counts.done ?? 0) + (counts.joined ?? 0) + (counts.queued ?? 0);
}

// Popular backlog is fed by elapsed time instead of queue depth: about BATCH maps per
// FEED_MINUTES per Spark host running workers (default 100 per 20 minutes = 2 hosts x ~140/h).
let lastFeed = 0;
const FEED_MS = Number(env.FEED_MINUTES ?? 20) * 60_000;

for (;;) {
  try {
    refreshLedger();
    const added = await discoverNew(); save();
    const retried = await retryFailed(); save();
    let popular = {};
    if (Date.now() - lastFeed >= FEED_MS) { popular = await popularBatch(); lastFeed = Date.now(); save(); }
    const removed = await checkRemovals(); save();
    const after = ensureWorkers();
    log(`cycle new=${added} retried=${retried} retry=${state.retry.length} popular=${JSON.stringify(popular)} offset=${state.feedOffset ?? 0} popularMissing=${ledger?.popularMissing ?? 'pending'} removed=${removed} workers=${after.running} baked=${state.baked.length}`);
  } catch (e) { log(`cycle error ${e?.code ?? ""} ${e?.message ?? e}`); }
  if (env.ONCE === "1") break;
  await sleep(CYCLE_MS);
}
