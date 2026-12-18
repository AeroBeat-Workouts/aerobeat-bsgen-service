// @ts-check
// Local development server.
//
// Runs the real API handler over node:http against local stores, so the whole service
// can be exercised without AWS. This is the laptop mode the plan promised: iterate in
// seconds instead of deploying to find out the route is wrong.
//
// Usage:
//   node scripts/serve.js --port 8080
//
// Generation still needs a GPU and a bsgen checkout; without them the service serves
// cache reads and returns compute_unavailable for cold requests, which is itself a
// useful thing to be able to test.

import { createServer } from "node:http";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalComputeRunner } from "../src/local/compute-runner.js";
import { createBeatSaverProvider } from "../src/providers/beatsaver.js";
import { createAeroBeatGate } from "../src/pipeline/beatsaver-gate.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createApi } from "../src/api/handler.js";
import { createLeaderboard } from "../src/domain/leaderboard.js";
import { createPlaylists } from "../src/domain/playlists.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createLocalActivityStore, createLocalPlaylistStore, createLocalSettingsStore, createLocalSocialStore } from "../src/local/settings-picks.js";

/** @param {string} flag */
function arg(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const port = Number(arg("--port") ?? 8080);
const dataDir = arg("--data") ?? join(process.cwd(), ".work");
const bsgenRoot = arg("--bsgen-root") ?? "";
const vendorRepo = arg("--vendor-repo") ?? "";

await mkdir(dataDir, { recursive: true });

const compute = createLocalComputeRunner({
  bsgenRoot: bsgenRoot || dataDir,
  python: arg("--python") ?? "python3",
  device: /** @type {"cuda" | "cpu"} */ (arg("--device") ?? "cuda"),
});

const pipeline = createPipeline({
  blobs: createLocalBlobStore({ root: join(dataDir, "blobs") }),
  catalog: createLocalCatalogStore({ root: join(dataDir, "catalog") }),
  queue: createLocalQueueStore({ root: join(dataDir, "queue") }),
  compute,
  providers: { beatsaver: createBeatSaverProvider() },
  // Without a vendor checkout the gate rejects everything, which is correct: an
  // unverified package must never be stored.
  gate: vendorRepo
    ? createAeroBeatGate({ vendorRepoPath: vendorRepo })
    : { async inspect() { return { ok: false, code: "internal", message: "no acceptance gate configured" }; } },
  workDir: join(dataDir, "work"),
  converter: { converterVersion: "1.0.0", profileHash: "local" },
});

const local = { root: dataDir };
const api = createApi({
  pipeline,
  activity: createLocalActivityStore(local),
  leaderboard: createLeaderboard({
    social: createLocalSocialStore(local),
    athletes: createLocalAthleteStore(local),
    playlists: createPlaylists({ store: createLocalPlaylistStore(local), settings: createLocalSettingsStore(local) }),
  }),
  // Local mode trusts a header rather than a real token. This must never ship: the
  // AWS adapter supplies real identity.
  resolveIdentity: async (token) => {
    if (!token) return null;
    const tier = /** @type {any} */ (arg("--trust-tier") ?? "paid");
    return { subject: token, tier, verified: true };
  },
  usedToday: async () => 0,
});

const server = createServer(async (req, res) => {
  /** @type {Record<string, string>} */
  const headers = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === "string") headers[key] = value;
  }

  const url = new URL(req.url ?? "/", `http://localhost:${port}`);
  /** @type {Record<string, string>} */
  const query = {};
  for (const [k, v] of url.searchParams.entries()) query[k] = v;

  /** @type {unknown} */
  let body;
  if (req.method === "POST" || req.method === "PUT") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      body = undefined; // let the handler report invalid_request
    }
  }

  const result = await api.handle({
    method: req.method ?? "GET",
    path: url.pathname,
    query,
    headers,
    body,
  });

  res.statusCode = result.status;
  for (const [k, v] of Object.entries(result.headers ?? {})) res.setHeader(k, v);
  if (result.body instanceof Uint8Array) {
    res.setHeader("content-length", String(result.body.byteLength));
    res.end(Buffer.from(result.body));
  } else {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(result.body));
  }
});

server.listen(port, () => {
  console.log(`aerobeat-bsgen-service listening on http://localhost:${port}`);
  console.log(`data: ${dataDir}`);
  console.log(vendorRepo ? `gate: ${vendorRepo}` : "gate: NONE (cold generation will fail acceptance)");
  console.log(`compute: ${bsgenRoot || "(not configured)"}`);
});