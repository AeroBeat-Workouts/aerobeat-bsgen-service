// @ts-check
// Stage-1 precompute: run the real pipeline over a small set of real maps.
//
// Purpose is to prove the plumbing end to end, not to fill a corpus. Five maps is
// enough to catch packaging, audio extraction, gate, and storage problems. Stress
// runs at a few hundred maps come after this passes.
//
// Usage (on a GPU host):
//   node scripts/precompute.js --bsgen-root ~/bsgen-gpu/src --ids 5aa2,25f
//
// It prints one line per map with the real outcome, and a summary at the end. A
// failed map does not abort the run: the point is to see which failures exist.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalComputeRunner } from "../src/local/compute-runner.js";
import { createBeatSaverProvider } from "../src/providers/beatsaver.js";
import { createAeroBeatGate } from "../src/pipeline/beatsaver-gate.js";
import { converterIdentity } from "../src/pipeline/convert.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { ServiceError } from "../src/domain/errors.js";

/** @param {string} flag */
function arg(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const bsgenRoot = arg("--bsgen-root") ?? process.env.BSGEN_ROOT;
const python = arg("--python") ?? process.env.BSGEN_PYTHON ?? "python3";
const vendorRepo = arg("--vendor-repo") ?? process.env.AEROBEAT_VENDOR;
const ids = (arg("--ids") ?? "5aa2,25f,2b7f,4e0,1e1").split(",").map((s) => s.trim()).filter(Boolean);
const stars = (arg("--stars") ?? "2,3,4,5,6").split(",").map(Number);
const keep = process.argv.includes("--keep");

if (!bsgenRoot || !vendorRepo) {
  console.error("required: --bsgen-root <path to bsgen src> and --vendor-repo <path to aerobeat-web-vendor-beatsaver>");
  process.exit(2);
}

const root = await mkdtemp(join(tmpdir(), "aerobeat-precompute-"));
console.log(`workdir: ${root}`);
console.log(`maps: ${ids.join(", ")}  stars: ${stars.join(",")}`);

const compute = createLocalComputeRunner({ bsgenRoot, python, device: "cuda" });
const capacity = await compute.capacity();
if (!capacity.available) {
  console.error("no GPU available; refusing to run (CPU output is not equivalent)");
  process.exit(2);
}
const weightsHash = await compute.weightsHash();
console.log(`weights: ${weightsHash.slice(0, 16)}…`);

const pipeline = createPipeline({
  blobs: createLocalBlobStore({ root: join(root, "blobs") }),
  catalog: createLocalCatalogStore({ root: join(root, "catalog") }),
  queue: createLocalQueueStore({ root: join(root, "queue") }),
  compute,
  providers: { beatsaver: createBeatSaverProvider() },
  gate: createAeroBeatGate({ vendorRepoPath: vendorRepo }),
  workDir: join(root, "work"),
  // Same identity the API and workers compute, so precomputed charts are cache hits.
  converter: await converterIdentity(),
});

const recipe = {
  bsgenVersion: "1.5.3",
  weightsHash,
  stars,
  seed: 42,
};

/** @type {{id: string, ok: boolean, code?: string, ms: number, skipped?: boolean, message?: string}[]} */
const results = [];

for (const mapId of ids) {
  const started = Date.now();
  try {
    const out = await pipeline.generate({ provider: "beatsaver", mapId }, recipe);
    const elapsed = Date.now() - started;
    results.push({ id: mapId, ok: true, ms: elapsed, skipped: out.skipped });
    console.log(
      `  ok   ${mapId}  ${out.skipped ? "cached" : "generated"}  ${(elapsed / 1000).toFixed(1)}s  pkg=${out.record.packageSha256.slice(0, 12)}`,
    );
  } catch (error) {
    const elapsed = Date.now() - started;
    const code = error instanceof ServiceError ? error.code : "internal";
    const message = error instanceof Error ? error.message : String(error);
    results.push({ id: mapId, ok: false, code, ms: elapsed, message });
    console.log(`  FAIL ${mapId}  ${code}  ${(elapsed / 1000).toFixed(1)}s  ${message.slice(0, 120)}`);
  }
}

const passed = results.filter((r) => r.ok).length;
const generated = results.filter((r) => r.ok && !r.skipped).length;
console.log(`\n${passed}/${results.length} maps produced a playable package (${generated} newly generated)`);
if (passed < results.length) {
  console.log("\nfailures by code:");
  /** @type {Record<string, number>} */
  const byCode = {};
  for (const r of results) if (!r.ok && r.code) byCode[r.code] = (byCode[r.code] ?? 0) + 1;
  for (const [code, n] of Object.entries(byCode)) console.log(`  ${code}: ${n}`);
}

if (!keep) await rm(root, { recursive: true, force: true });
else console.log(`\nkept workdir: ${root}`);

process.exit(passed === results.length ? 0 : 1);