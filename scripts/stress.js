// @ts-check
// Stress run: generate many maps from the local corpus.
//
// Stage-1 proved five maps end to end. This proves the plumbing holds at volume and
// surfaces the failure distribution, which is the thing worth knowing before wiring
// AWS: a 3% failure rate on popular maps is a product problem, and a 30% rate on
// obscure ones is expected.
//
// Maps are selected by catalog popularity rather than at random, because the corpus
// skews toward maps that will never be requested, and a failure there tells us
// nothing actionable.
//
// Usage:
//   node scripts/stress.js --corpus /mnt/bsarchive/aerobeat-beatsaver-20261016 \
//     --bsgen-root ~/bsgen-gpu/src --vendor-repo ~/aerobeat-web-vendor-beatsaver \
//     --count 50

import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalComputeRunner } from "../src/local/compute-runner.js";
import { createCorpusProvider } from "../src/providers/corpus.js";
import { createAeroBeatGate } from "../src/pipeline/beatsaver-gate.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { ServiceError } from "../src/domain/errors.js";

const run = promisify(execFile);

/** @param {string} flag */
function arg(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const corpusRoot = arg("--corpus") ?? "/mnt/bsarchive/aerobeat-beatsaver-20261016";
const bsgenRoot = arg("--bsgen-root") ?? process.env.BSGEN_ROOT;
const python = arg("--python") ?? process.env.BSGEN_PYTHON ?? "python3";
const vendorRepo = arg("--vendor-repo") ?? process.env.AEROBEAT_VENDOR;
const count = Number(arg("--count") ?? 50);
const stars = (arg("--stars") ?? "2,3,4,5,6").split(",").map(Number);
const outJson = arg("--json");

if (!bsgenRoot || !vendorRepo) {
  console.error("required: --bsgen-root and --vendor-repo");
  process.exit(2);
}

const sqlite = join(corpusRoot, "catalog", "beatsaver-metadata.sqlite");

/**
 * Select the most-downloaded maps. Popularity is the honest signal for "maps people
 * will actually request", and it is already in the corpus.
 * @param {number} limit
 * @returns {Promise<{mapId: string, score: number, upvotes: number}[]>}
 */
async function selectMaps(limit) {
  const query = `SELECT id, score, upvotes FROM map_snapshot
    WHERE score IS NOT NULL AND id IS NOT NULL
    ORDER BY score DESC LIMIT ${Number(limit)};`;
  const { stdout } = await run("sqlite3", ["-json", sqlite, query], { maxBuffer: 64 * 1024 * 1024 });
  const rows = JSON.parse(stdout || "[]");
  return rows.map((/** @type {any} */ r) => ({
    mapId: String(r.id),
    score: Number(r.score ?? 0),
    upvotes: Number(r.upvotes ?? 0),
  }));
}

/**
 * The corpus files are named by version hash, so map id to file needs the archive
 * table. Where the link is absent, skip the map rather than guessing.
 * @returns {Promise<Map<string, string>>}
 */
async function buildIndex() {
  const query = `SELECT a.relative_path FROM archive a LIMIT 0;`;
  void query;
  // The archive table keys on version_hash; map_snapshot holds the raw JSON with the
  // version hashes. Resolve through whichever link exists, else fall back to scanning.
  /** @type {Map<string, string>} */
  const index = new Map();
  try {
    const q = `SELECT id, raw_json FROM map_snapshot WHERE raw_json IS NOT NULL LIMIT 50000;`;
    const { stdout } = await run("sqlite3", ["-json", sqlite, q], { maxBuffer: 512 * 1024 * 1024 });
    const rows = JSON.parse(stdout || "[]");
    for (const row of rows) {
      try {
        const raw = JSON.parse(row.raw_json);
        const hash = raw?.versions?.[0]?.hash;
        if (typeof hash === "string" && hash.length > 0) {
          index.set(String(row.id), `${hash}.zip`);
        }
      } catch {
        /* skip malformed rows */
      }
    }
  } catch (error) {
    console.error(`warning: could not build archive index: ${/** @type {Error} */ (error).message}`);
  }
  return index;
}

const root = await mkdtemp(join(tmpdir(), "aerobeat-stress-"));
const compute = createLocalComputeRunner({ bsgenRoot, python, device: "cuda" });
const capacity = await compute.capacity();
if (!capacity.available) {
  console.error("no GPU available; refusing to run (CPU output is not equivalent)");
  process.exit(2);
}
const weightsHash = await compute.weightsHash();

console.log(`corpus: ${corpusRoot}`);
console.log(`selecting top ${count} maps by score`);

// --index <file.json> {order:[ids], index:{id: file}} replaces the sqlite catalog, so
// a benchmark can run on a host with only a copied subset of archives.
const indexFile = arg("--index");
/** @type {Map<string, string>} */
let mapIndex;
/** @type {{mapId: string}[]} */
let candidates;
if (indexFile) {
  const parsed = JSON.parse(await readFile(indexFile, "utf8"));
  mapIndex = new Map(Object.entries(parsed.index));
  candidates = parsed.order.map((/** @type {string} */ mapId) => ({ mapId }));
} else {
  mapIndex = await buildIndex();
  candidates = await selectMaps(count * 2);
}
console.log(`archive index: ${mapIndex.size} maps resolved`);

// --shard i/n runs every n-th map starting at i, so n processes can split one list
// for a concurrency test without overlapping.
const shard = arg("--shard");
let selected = candidates.filter((m) => mapIndex.has(m.mapId)).slice(0, count);
if (shard) {
  const [i, n] = shard.split("/").map(Number);
  selected = selected.filter((_, k) => k % n === i);
}
console.log(`selected: ${selected.length} maps with a known archive`);

const pipeline = createPipeline({
  blobs: createLocalBlobStore({ root: join(root, "blobs") }),
  catalog: createLocalCatalogStore({ root: join(root, "catalog") }),
  queue: createLocalQueueStore({ root: join(root, "queue") }),
  compute,
  providers: { beatsaver: createCorpusProvider({ corpusRoot, mapIndex }) },
  gate: createAeroBeatGate({ vendorRepoPath: vendorRepo }),
  workDir: join(root, "work"),
  converter: { converterVersion: "1.0.0", profileHash: "default" },
});

const recipe = { bsgenVersion: "1.5.3", weightsHash, stars, seed: 42 };

/** @type {{mapId: string, ok: boolean, code?: string, ms: number, message?: string}[]} */
const results = [];
const startedAll = Date.now();

for (const [i, map] of selected.entries()) {
  const started = Date.now();
  try {
    await pipeline.generate({ provider: "beatsaver", mapId: map.mapId }, recipe);
    const ms = Date.now() - started;
    results.push({ mapId: map.mapId, ok: true, ms });
    console.log(`  [${i + 1}/${selected.length}] ok   ${map.mapId}  ${(ms / 1000).toFixed(1)}s`);
  } catch (error) {
    const ms = Date.now() - started;
    const code = error instanceof ServiceError ? error.code : "internal";
    const message = error instanceof Error ? error.message : String(error);
    results.push({ mapId: map.mapId, ok: false, code, ms, message });
    console.log(`  [${i + 1}/${selected.length}] FAIL ${map.mapId}  ${code}  ${(ms / 1000).toFixed(1)}s`);
  }
}

const passed = results.filter((r) => r.ok).length;
const totalMs = Date.now() - startedAll;

console.log(`\n${passed}/${results.length} maps produced a playable package`);
console.log(`total ${(totalMs / 60000).toFixed(1)} min, mean ${(totalMs / results.length / 1000).toFixed(1)}s per map`);

if (passed < results.length) {
  console.log("\nfailures by code:");
  /** @type {Record<string, number>} */
  const byCode = {};
  for (const r of results) if (!r.ok && r.code) byCode[r.code] = (byCode[r.code] ?? 0) + 1;
  for (const [code, n] of Object.entries(byCode)) console.log(`  ${code}: ${n}`);
  console.log("\nfailed maps:");
  for (const r of results.filter((x) => !x.ok).slice(0, 20)) {
    console.log(`  ${r.mapId}  ${r.code}  ${(r.message ?? "").slice(0, 100)}`);
  }
}

if (outJson) {
  const { writeFile } = await import("node:fs/promises");
  await writeFile(outJson, JSON.stringify({ corpusRoot, count, stars, results, passed, totalMs }, null, 2));
  console.log(`\nwrote ${outJson}`);
}

await rm(root, { recursive: true, force: true });
process.exit(0);