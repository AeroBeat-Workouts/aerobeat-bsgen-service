// BeatSaver catalog watchdog for Spark pre-baking. CPU only; never loads a model.
//
// Every cycle (default 10 minutes):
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
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";

const env = process.env, SRC = String(env.SRC), HOME = String(env.HOME);
const STATE = env.STATE ?? `${HOME}/aerobeat-prebake/watchdog-state.json`;
const IDS = env.IDS ?? `${HOME}/aerobeat-prebake/backfill-ids.txt`;
const BATCH = Number(env.BATCH ?? 100), PROCS = Number(env.PROCS ?? 4), CYCLE_MS = Number(env.CYCLE_MINUTES ?? 10) * 60_000;
const MAX_SECONDS = 480, API = "https://api.beatsaver.com";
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
const save = () => writeFileSync(STATE, JSON.stringify(state));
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

const eligible = (d) => !d.nsfw && !d.deletedAt && (d.metadata?.duration ?? 0) > 0 && d.metadata.duration <= MAX_SECONDS
  && d.versions?.some((v) => v.state === "Published");

async function enqueue(mapId) {
  try {
    const r = await pipeline.submit({ provider: "beatsaver", mapId }, { musicalAnalysisVersion: "1.0.0" }, { priority: 0, purpose: "backfill" });
    if (!state.baked.includes(mapId)) state.baked.push(mapId);
    return r.state === "done" ? "done" : r.fresh === false ? "joined" : "queued";
  } catch (e) { return `failed:${e?.code ?? "error"}`; }
}

async function discoverNew() {
  let added = 0, before = null, newest = state.cursor;
  for (let page = 0; page < 20; page++) {
    const q = `/maps/latest?sort=FIRST_PUBLISHED&pageSize=100${before ? `&before=${encodeURIComponent(before)}` : ""}`;
    const docs = (await get(q))?.docs ?? [];
    const fresh = docs.filter((d) => (d.lastPublishedAt ?? d.createdAt) > state.cursor);
    for (const d of fresh) {
      const at = d.lastPublishedAt ?? d.createdAt;
      if (at > newest) newest = at;
      if (eligible(d)) { await enqueue(d.id.toLowerCase()); added++; }
    }
    if (fresh.length < docs.length || !docs.length) break;
    before = docs.at(-1).lastPublishedAt ?? docs.at(-1).createdAt;
  }
  state.cursor = newest;
  return added;
}

async function popularBatch() {
  const ids = readFileSync(IDS, "utf8").split("\n").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const slice = ids.slice(state.popularOffset, state.popularOffset + BATCH);
  const counts = {};
  for (const id of slice) { const k = await enqueue(id); counts[k] = (counts[k] ?? 0) + 1; await sleep(250); }
  state.popularOffset += slice.length;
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

async function ensureWorkers() {
  const queued = (await stores.queue.list()).filter((j) => j.state === "queued" && (j.priority ?? 0) === 0 && j.payload?.purpose === "backfill").length;
  let running = 0;
  try { running = Number(execFileSync("pgrep", ["-fc", "^node src/worker.js"]).toString().trim()); } catch { running = 0; }
  for (let i = running; queued > 0 && i < PROCS; i++) {
    spawn("bash", [`${HOME}/aerobeat-prebake/start-worker.sh`, `w${Date.now()}-${i}`], { detached: true, stdio: "ignore" }).unref();
  }
  return { queued, running };
}

for (;;) {
  try {
    const added = await discoverNew(); save();
    // Only feed the popular backlog when the Spark queue is nearly drained.
    const before = await ensureWorkers();
    const popular = before.queued < BATCH / 2 && state.popularOffset < 1e9 ? await popularBatch() : {};
    save();
    const removed = await checkRemovals(); save();
    const after = await ensureWorkers();
    log(`cycle new=${added} popular=${JSON.stringify(popular)} offset=${state.popularOffset} removed=${removed} queued=${after.queued} workers=${after.running} baked=${state.baked.length}`);
  } catch (e) { log(`cycle error ${e?.code ?? ""} ${e?.message ?? e}`); }
  if (env.ONCE === "1") break;
  await sleep(CYCLE_MS);
}
