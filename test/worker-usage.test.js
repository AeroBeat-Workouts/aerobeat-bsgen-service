// @ts-check
// Queued path, worker, job status, and usage accounting through the real API.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { silentWav } from "./helpers/silent-wav.js";
const { suite, test } = process.argv[1]?.endsWith("/worker-usage.test.js")
  ? { suite() {}, test: (await import("node:test")).test }
  : await import("../scripts/run-tests.js");
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFakePackage, fakeOriginalAnalysis } from "./helpers/fake-package.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalUsageStore } from "../src/local/usage-store.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createPermissiveGate } from "../src/pipeline/gate.js";
import { createApi } from "../src/api/handler.js";

const run = promisify(execFile);
const RECIPE = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [4], seed: 42 };

async function harness({ failCompute = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-worker-"));
  const runs = { count: 0 };
  const audioFor = async (/** @type {any} */ ref) => {
    const dir = join(root, "audio", ref.mapId); await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "Info.dat"), JSON.stringify({ _songFilename: "song.egg" })); await writeFile(join(dir, "song.egg"), silentWav());
    const zip = join(root, "audio", `${ref.mapId}.zip`); await run("zip", ["-qr", zip, "Info.dat", "song.egg"], { cwd: dir });
    return { path: zip, entry: "song.egg", sha256: "c".repeat(64), async dispose() {} };
  };
  const provider = { async resolve(ref) { return { ref, title: "T", artist: "A", bpm: 120, durationSeconds: 60, difficulties: [],
    archiveDigest: createHash("sha256").update(`fixture:${ref.mapId}`).digest("hex"), sourceVersionHash: "e".repeat(40),
    sourceDownloadUrl: "https://cdn.test/worker-fixture.zip", sourceVersionVerifiedAt: "2026-12-10T21:00:00.000Z" }; }, audio: audioFor };
  const youtube = { async resolve(ref) { return { ref, title: "Y", artist: "A", bpm: null, durationSeconds: 60, difficulties: [], archiveDigest: `y-${ref.mapId}`.padEnd(64, "0") }; },
    async audio(ref) { const h = await audioFor(ref); return h; } };
  const pipeline = createPipeline({
    blobs: createLocalBlobStore({ root: join(root, "b") }), catalog: createLocalCatalogStore({ root: join(root, "c") }), queue: createLocalQueueStore({ root: join(root, "q") }),
    compute: { async analyzeAudio() { return fakeOriginalAnalysis(); }, async run() { runs.count += 1; if (failCompute) throw Object.assign(new Error("gpu fell over"), { code: "generation_failed" }); return { packagePath: await writeFakePackage(join(root, "out"), `p${runs.count}`), elapsedMs: 1, bsgenVersion: "1.5.3" }; },
      async capacity() { return { available: true, devices: 1 }; }, async weightsHash() { return "a".repeat(64); } },
    providers: { beatsaver: provider, youtube }, gate: createPermissiveGate(), workDir: join(root, "w"), converter: { converterVersion: "1.0.0", profileHash: "p" },
  });
  const usage = createLocalUsageStore({ root: join(root, "u") });
  const api = createApi({ pipeline, usage, resolveIdentity: async (t) => (t ? { subject: `u-${t.split(":")[1] ?? t}`, tier: t.split(":")[0], verified: true } : null) });
  const post = (/** @type {string} */ who, /** @type {string} */ mapId, provider = "beatsaver") =>
    api.handle({ method: "POST", path: "/v1/requests", headers: { authorization: `Bearer ${who}` }, body: { provider, mapId, recipe: RECIPE } });
  return { api, pipeline, usage, runs, post, root };
}

suite("queued generation");

test("a cold request returns 202 and a job; the worker finishes it; status reports done", async () => {
  const { api, pipeline, runs, post } = await harness();
  const res = await post("free:a", "a1");
  assert.equal(res.status, 202);
  const jobId = /** @type {any} */ (res.body).jobId;
  assert.equal(runs.count, 0, "nothing runs inside the request");
  assert.equal(/** @type {any} */ ((await api.handle({ method: "GET", path: `/v1/requests/${jobId}` })).body).state, "queued");
  const out = await pipeline.processNext({ leaseMs: 60_000 });
  assert.equal(out?.ok, true);
  const status = /** @type {any} */ ((await api.handle({ method: "GET", path: `/v1/requests/${jobId}` })).body);
  assert.equal(status.state, "done");
  assert.ok(status.chartKey);
  const again = await post("free:a", "a1");
  assert.equal(again.status, 200, "once done, the same request is a cache hit");
  assert.equal(await pipeline.processNext(), null, "queue is empty");
});

test("a failed job reports failed with the error; a new request re-queues it", async () => {
  const { api, pipeline, post } = await harness({ failCompute: true });
  const jobId = /** @type {any} */ ((await post("paid:a", "a1")).body).jobId;
  const out = await pipeline.processNext({ leaseMs: 60_000 });
  assert.equal(out?.ok, false);
  const status = /** @type {any} */ ((await api.handle({ method: "GET", path: `/v1/requests/${jobId}` })).body);
  assert.equal(status.state, "failed");
  assert.match(status.error, /gpu fell over/);
  assert.equal(/** @type {any} */ ((await post("paid:a", "a1")).body).state, "queued");
});

test("an unknown job id is a 404", async () => {
  const { api } = await harness();
  assert.equal((await api.handle({ method: "GET", path: "/v1/requests/nope" })).status, 404);
});

suite("usage accounting");

test("public Flow does not enforce cold daily subscription quotas", async () => {
  const { post, usage } = await harness();
  await usage.charge("u-a", { cold: 99, youtube: 99 });
  for (const m of ["a1", "a2", "a3", "a4"]) assert.equal((await post("free:a", m)).status, 202);
  assert.equal((await usage.read("u-a")).coldToday, 99);
});

test("joining work someone else queued is free", async () => {
  const { post, usage } = await harness();
  await post("free:a", "a1");
  await post("free:b", "a1");
  assert.equal((await usage.read("u-a")).coldToday, 0);
  assert.equal((await usage.read("u-b")).coldToday, 0, "the second athlete joined queued work");
});

test("public YouTube Flow is not monetized by provider or identity counters", async () => {
  const { post, usage } = await harness();
  assert.equal((await post("free:a", "dQw4w9WgXcQ", "youtube")).status, 202);
  for (let i = 0; i < 11; i += 1) assert.equal((await post("paid:a", `vid${String(i).padStart(8, "0")}`, "youtube")).status, 202);
  assert.equal((await usage.read("u-a")).youtubeThisHour, 0);
});

test("real HTTP guest uncached pick/request/poll/package and legacy admission have no pick/usage identity access", async () => {
  const { pipeline, runs } = await harness();
  const forbidden = async () => { throw new Error("public Flow touched private identity state"); };
  const identities = { free: { subject: "free", tier: "free", verified: true }, paid: { subject: "paid", tier: "paid", verified: true } };
  const historyWrites = [];
  const addHistory = async (athlete, song, via) => { assert.ok(athlete === "free" || athlete === "paid"); historyWrites.push({ athlete, song, via }); return true; };
  let legacy = false;
  let freshInfo = { available: true, nsfw: false };
  const makeApi = () => createApi({ pipeline,
    // Catalog rows may refresh before getSongInfo contains the new public song.
    // Fresh provider metadata is intentionally not persisted by this seam.
    catalogMaps: async () => [{ provider: "beatsaver", mapId: "abc" }], isKnownPublicSong: async () => false,
    fetchSongInfo: async () => freshInfo,
    resolveIdentity: async token => identities[token] ?? null,
    usage: { read: forbidden, charge: forbidden },
    ...(!legacy ? { picks: { has: forbidden, add: addHistory, countedToday: forbidden, list: forbidden }, settings: { all: forbidden, set: forbidden } } : {}),
  });
  let api = makeApi();
  const server = createServer(async (req, res) => {
    let raw = ""; for await (const chunk of req) raw += chunk;
    const url = new URL(req.url, "http://localhost");
    const result = await api.handle({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body: raw ? JSON.parse(raw) : undefined });
    res.writeHead(result.status, { "content-type": "application/json", ...result.headers });
    res.end(result.body instanceof Uint8Array ? result.body : JSON.stringify(result.body));
  });
  try {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const call = async (method, path, token, body) => {
      const response = await fetch(origin + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, location: response.headers.get("location"), body: await response.json() };
    };
    const body = { provider: "beatsaver", mapId: "abc", recipe: RECIPE };
    const first = await call("POST", "/v1/picks", undefined, body);
    assert.equal(first.status, 202); assert.equal(first.body.counted, false);
    assert.deepEqual(historyWrites, [], "guest creates no identity pick history");
    const joined = await call("POST", "/v1/requests", "free", body);
    assert.equal(joined.status, 202); assert.equal(joined.body.jobId, first.body.jobId);
    assert.deepEqual(historyWrites, [{ athlete: "free", song: "beatsaver:abc", via: "pick" }], "authenticated joined request preserves only its own history");
    assert.equal((await call("GET", first.location)).body.state, "queued");
    assert.equal(await pipeline.processNext({ minPriority: 2 }), null, "public Flow must not receive paid queue priority");
    assert.equal((await pipeline.processNext())?.ok, true);
    assert.equal((await call("GET", first.location)).body.state, "done");
    const query = new URLSearchParams({ stars: "4", bsgenVersion: "1.5.3", weightsHash: "a".repeat(64) });
    const pkg = await call("GET", `/v1/maps/beatsaver/abc/package?${query}`);
    assert.equal(pkg.status, 200); assert.ok(pkg.body.packages.length > 0);
    assert.equal((await call("POST", "/v1/picks", undefined, body)).status, 200);
    assert.equal(historyWrites.length, 1, "guest cached replay does not write authenticated history");
    assert.equal((await call("POST", "/v1/picks", "paid", body)).status, 200);
    assert.deepEqual(historyWrites.at(-1), { athlete: "paid", song: "beatsaver:abc", via: "pick" }, "authenticated cached pick retains own history");
    assert.equal(runs.count, 1, "cache and concurrent joins reuse the existing job");
    assert.deepEqual((await call("GET", "/v1/library")).body.songs, [{ song: "beatsaver:abc", via: "catalog" }], "fresh safe metadata admits catalog-present cached-false songs");
    for (const unsafe of [{ available: false, nsfw: false }, { available: true, nsfw: true }]) {
      freshInfo = unsafe;
      assert.equal((await call("POST", "/v1/picks", undefined, body)).status, 403);
      assert.equal((await call("GET", `/v1/maps/beatsaver/abc/package?${query}`)).status, 403);
      assert.deepEqual((await call("GET", "/v1/library")).body.songs, []);
    }
    freshInfo = { available: true, nsfw: false };
    for (const token of [undefined, "free"]) {
      for (const musicalVariants of [{
        version: "1.0.0", variants: ["mixed"],
        policy: { cueLeadMs: 500, recoveryMs: 500, maximumShiftMs: 2000, minimumSpacingMs: 8000, beatStep: 0.25 },
        lateJudgementMs: 1000, activityIntervalsMs: [] },
        { profile: "selected-v1", mode: "flow", lane: "off", knees: true },
        { profile: "selected-v1", mode: "mixed", lane: "off", knees: false }]) {
        const recipe = { ...RECIPE, musicalAnalysisVersion: "1.0.0", musicalVariants };
        assert.equal((await call("POST", "/v1/requests", token, { ...body, recipe })).status, 403);
        assert.equal((await call("GET", `/v1/maps/beatsaver/abc/package?${query}&musicalAnalysisVersion=1.0.0&musicalVariants=${encodeURIComponent(JSON.stringify(recipe.musicalVariants))}`, token)).status, 403);
        assert.equal((await call("GET", `${first.location}?musicalAnalysisVersion=1.0.0&musicalVariants=${encodeURIComponent(JSON.stringify(recipe.musicalVariants))}`, token)).status, 403);
      }
    }
    assert.equal((await call("GET", `/v1/maps/beatsaver/abc/package?${query}&modes=boxing`)).status, 403);
    assert.equal((await call("GET", `/v1/maps/beatsaver/abc/package?${query}&modes=flow,boxing`)).status, 200, "explicit default bundle is not a paid gameplay selection");
    const legacySelection = { version: "1.0.0", variants: ["mixed"],
      policy: { cueLeadMs: 500, recoveryMs: 500, maximumShiftMs: 2000, minimumSpacingMs: 8000, beatStep: 0.25 },
      lateJudgementMs: 1000, activityIntervalsMs: [] };
    assert.equal((await call("GET", `${first.location}?musicalAnalysisVersion=1.0.0&musicalVariants=${encodeURIComponent(JSON.stringify(legacySelection))}`, "paid")).body.state, "done", "legacy full-selection query retains existing base-job polling behavior");
    legacy = true; api = makeApi();
    assert.equal((await call("POST", "/v1/requests", undefined, { ...body, mapId: "def" })).status, 202);
    assert.equal((await call("POST", "/v1/requests", "free", { ...body, mapId: "123" })).status, 202);
    console.log("ACTUAL guest Flow HTTP: uncached pick/request → shared poll → synthetic worker → package/cache, legacy and Premium denials passed; zero guest pick IO or usage calls; authenticated own-history retained.");
  } finally {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
});

test("usage resets on a new UTC day", async () => {
  let t = Date.parse("2026-11-29T23:59:00Z");
  const u = createLocalUsageStore({ root: await mkdtemp(join(tmpdir(), "usage-")), now: () => t });
  await u.charge("x", { cold: 3, youtube: 0 });
  assert.equal((await u.read("x")).coldToday, 3);
  t = Date.parse("2026-11-30T00:01:00Z");
  assert.equal((await u.read("x")).coldToday, 0);
});
