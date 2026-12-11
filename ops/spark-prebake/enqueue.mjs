// Enqueue a bounded batch of popular BeatSaver maps for Spark pre-baking.
//
// Runs on a Spark next to the deployed worker code (worker-code/src.tgz extracted to
// SRC). Each map is submitted once with the analyzed base recipe
// (musicalAnalysisVersion 1.0.0). That one model run serves ordinary Flow/Boxing and
// every selected-v1 derivative (CPU only). Jobs are priority 0, purpose "backfill":
// EC2 workers and both launchers ignore them; only WORKER_POOL=spark claims them.
// Maps that already have a compatible ready chart return "done" without a queue row.
//
//   SRC=~/aerobeat-prebake/src AWS_PROFILE=aerobeat-spark-worker \
//   STABLE_WEIGHTS=<hash> CONVERTER_VERSION=<pinned> node enqueue.mjs ids.txt [count] [skip]
import { readFileSync } from "node:fs";

const SRC = process.env.SRC;
const { createAwsStores } = await import(`${SRC}/aerobeat-vendor-aws/src/index.js`);
const { createPipeline } = await import(`${SRC}/aerobeat-bsgen-service/src/pipeline/generate.js`);
const { createBeatSaverProvider } = await import(`${SRC}/aerobeat-bsgen-service/src/providers/beatsaver.js`);

const [file, countArg, skipArg] = process.argv.slice(2);
const want = Number(countArg ?? 200), skip = Number(skipArg ?? 0);
const WEIGHTS = String(process.env.STABLE_WEIGHTS);
const stores = await createAwsStores({ bucket: process.env.BUCKET ?? "aerobeat-charts-843645575621", ensure: false,
  tables: { catalog: "aerobeat-catalog", queue: "aerobeat-queue", takedowns: "aerobeat-takedowns" } });
const unused = async () => { throw new Error("enqueue only"); };
const pipeline = createPipeline({ ...stores,
  compute: { run: unused, capacity: async () => ({ available: false, devices: 0 }), weightsHash: async () => WEIGHTS },
  providers: { beatsaver: createBeatSaverProvider() }, gate: { inspect: unused }, workDir: "/tmp/aerobeat-enqueue",
  converter: { converterVersion: String(process.env.CONVERTER_VERSION), profileHash: "default" },
  versions: { stable: { version: process.env.STABLE_VERSION ?? "1.5.3", weightsHash: WEIGHTS }, preview: null, legacy: null } });

const ids = readFileSync(file, "utf8").split("\n").map((s) => s.trim()).filter(Boolean).slice(skip, skip + want);
const counts = { queued: 0, joined: 0, done: 0, failed: 0 };
for (const mapId of ids) { // One provider request at a time: polite to BeatSaver.
  try {
    const r = await pipeline.submit({ provider: "beatsaver", mapId }, { musicalAnalysisVersion: "1.0.0" }, { priority: 0, purpose: "backfill" });
    const k = r.state === "done" ? "done" : r.fresh === false ? "joined" : "queued";
    counts[k]++;
    console.log(`${mapId} ${k} ${r.jobId ?? ""}`);
  } catch (e) {
    counts.failed++;
    console.log(`${mapId} failed ${e?.code ?? ""} ${e?.message ?? e}`);
  }
  await new Promise((r) => setTimeout(r, 250));
}
console.log(`prebake enqueue: ${JSON.stringify(counts)} of ${ids.length}`);
