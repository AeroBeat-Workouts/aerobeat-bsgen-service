// @ts-check
// GPU worker: drain the generation queue, one job at a time per process.
//
//   node scripts/worker.js --data .work --bsgen-root ~/aerobeat-worker/bsgen \
//     --python ~/aerobeat-worker/.venv/bin/python --vendor-repo ../aerobeat-web-vendor-beatsaver
//
// Run one process per GPU (or up to 4 per DGX Spark; see docs/stress-results.md).
// Leases and heartbeats make a crash safe: an abandoned job is reclaimed after its
// lease lapses. Ctrl-C finishes the current job, then exits.

import { join } from "node:path";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalComputeRunner } from "../src/local/compute-runner.js";
import { createLocalTakedownStore } from "../src/local/takedown-store.js";
import { createBeatSaverProvider } from "../src/providers/beatsaver.js";
import { createAeroBeatGate } from "../src/pipeline/beatsaver-gate.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { converterIdentity } from "../src/pipeline/convert.js";

/** @param {string} f */
const arg = (f) => { const i = process.argv.indexOf(f); return i >= 0 ? process.argv[i + 1] : undefined; };
const data = arg("--data") ?? join(process.cwd(), ".work");
const bsgenRoot = arg("--bsgen-root");
const vendorRepo = arg("--vendor-repo");
const idleMs = Number(arg("--idle-ms") ?? 5000);
if (!bsgenRoot || !vendorRepo) { console.error("required: --bsgen-root and --vendor-repo"); process.exit(2); }

const providers = { beatsaver: createBeatSaverProvider() };
const youtubeMirror = arg("--youtube-mirror");
if (youtubeMirror || arg("--youtube")) {
  const yt = await import(new URL("../../aerobeat-vendor-youtube/src/index.js", import.meta.url).href);
  Object.assign(providers, { youtube: yt.createYouTubeProvider({ mirror: youtubeMirror ? yt.createYouTubeMirror({ root: youtubeMirror }) : undefined, jsRuntimes: ["node"] }) });
}

const pipeline = createPipeline({
  blobs: createLocalBlobStore({ root: join(data, "blobs") }),
  catalog: createLocalCatalogStore({ root: join(data, "catalog") }),
  queue: createLocalQueueStore({ root: join(data, "queue") }),
  takedowns: createLocalTakedownStore({ root: join(data, "takedowns") }),
  compute: createLocalComputeRunner({ bsgenRoot, python: arg("--python") ?? "python3", device: "cuda" }),
  providers,
  gate: createAeroBeatGate({ vendorRepoPath: vendorRepo }),
  workDir: join(data, "work"),
  converter: await converterIdentity(),
});

let stopping = false;
process.on("SIGINT", () => { stopping = true; console.log("stopping after the current job"); });
process.on("SIGTERM", () => { stopping = true; });

console.log(`worker: data=${data} bsgen=${bsgenRoot}`);
while (!stopping) {
  const out = await pipeline.processNext();
  if (!out) { await new Promise((r) => setTimeout(r, idleMs)); continue; }
  console.log(out.ok ? `done   ${out.jobId}  ${out.record.chartKey.slice(0, 12)}` : `failed ${out.jobId}  ${out.code}`);
}
