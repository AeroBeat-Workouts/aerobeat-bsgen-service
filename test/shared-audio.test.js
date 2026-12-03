// Shared original audio through the real HTTP handler, pipeline and filesystem stores.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { zipSync, strToU8 } from "fflate";
import { suite, test, expectCode } from "../scripts/run-tests.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalTakedownStore } from "../src/local/takedown-store.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createApi } from "../src/api/handler.js";
import { normalizeRecipe, generatorFingerprint, converterFingerprint, bsIntermediateKey, chartKey } from "../src/domain/identity.js";

const recipe = normalizeRecipe({ bsgenVersion: "1.5.3", weightsHash: "a".repeat(64) });
const converter = { converterVersion: "1.0.0", profileHash: "test" };
const audioBytes = strToU8("OggS original source audio");
const digest = "b".repeat(64);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function harness(options = { sharedSongAudio: true }) {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-shared-audio-"));
  const blobs = createLocalBlobStore({ root: join(root, "blobs") });
  const catalog = createLocalCatalogStore({ root: join(root, "catalog") });
  const takedowns = createLocalTakedownStore({ root: join(root, "takedowns") });
  let upstream = true, sourceBytes = audioBytes, downloads = 0;
  const provider = {
    async resolve(ref) { if (!upstream) throw Error("upstream offline"); return { ref, archiveDigest: digest }; },
    async audio() {
      if (!upstream) throw Error("upstream offline");
      downloads++;
      const path = join(root, `archive-${downloads}.zip`);
      await writeFile(path, zipSync({ "Info.dat": strToU8(JSON.stringify({ _songFilename: "song.ogg" })), "song.ogg": sourceBytes }));
      return { path, sha256: digest, dispose: () => rm(path, { force: true }) };
    },
  };
  const pipeline = createPipeline({ blobs, catalog, queue: createLocalQueueStore({ root: join(root, "queue") }), takedowns,
    compute: {}, providers: { beatsaver: provider }, gate: {}, workDir: join(root, "work"), converter, ...options });
  const ref = { provider: "beatsaver", mapId: "5aa2" };
  const intermediateKey = bsIntermediateKey(recipe, ref, digest);
  const key = chartKey(intermediateKey, converterFingerprint(converter));
  const packageBlobKey = `converted/${key}.json.gz`;
  const bundle = { audioManifest: { source: { ...ref, serverDelivered: false }, verify: { kind: "sha256", sha256: sha(audioBytes) } }, packages: [] };
  const stored = await blobs.put(packageBlobKey, gzipSync(JSON.stringify(bundle)));
  const record = { ...ref, chartKey: key, intermediateKey, inputDigest: digest, generatorFingerprint: generatorFingerprint(recipe), converterFingerprint: converterFingerprint(converter),
    packageBlobKey, manifestBlobKey: packageBlobKey, packageSha256: stored.sha256, createdAt: new Date().toISOString(), bsgenVersion: recipe.bsgenVersion, modes: recipe.modes, stars: recipe.stars };
  await catalog.putChart(record);
  return { root, blobs, catalog, takedowns, pipeline, ref, record, get downloads() { return downloads; }, offline() { upstream = false; }, replaceAudio() { sourceBytes = strToU8("OggS changed song"); } };
}

suite("shared server audio");
test("default OFF leaves BeatSaver playback upstream and never ingests shared audio", async () => {
  const h = await harness({});
  try {
    const pkg = JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage(h.record)));
    assert.equal(pkg.audioManifest.source.serverDelivered, false);
    assert.equal(await h.pipeline.deliveredAudioKey(h.record), null);
    assert.equal(await h.pipeline.fetchDeliveredAudio(h.record), null);
    assert.equal(h.downloads, 0);
    assert.equal((await h.blobs.list("song-audio/")).length, 0);
  } finally { await rm(h.root, { recursive: true, force: true }); }
});
test("first-use ingestion is shared by recipes, survives upstream outage, and central takedown blocks stale readers", async () => {
  const h = await harness();
  try {
    const pkg = JSON.parse(new TextDecoder().decode(await h.pipeline.fetchPackage(h.record)));
    assert.equal(pkg.audioManifest.source.serverDelivered, true);
    assert.equal(h.downloads, 1);
    const sibling = { ...h.record, chartKey: "other-recipe", generatorFingerprint: "other" };
    await h.catalog.putChart(sibling);
    assert.deepEqual(await h.pipeline.fetchDeliveredAudio(sibling), audioBytes);
    assert.equal(h.downloads, 1);
    assert.equal((await h.blobs.list("song-audio/")).length, 1);
    h.offline();
    assert.equal((await h.pipeline.lookup(h.ref, recipe)).hit, true);
    assert.deepEqual(await h.pipeline.fetchDeliveredAudio(h.record), audioBytes);
    const removed = await h.pipeline.takedown(h.ref, { actor: "test", reason: "notice" });
    assert.equal(removed.removed, 2);
    assert.equal((await h.blobs.list("song-audio/")).length, 0);
    await expectCode(() => h.pipeline.fetchDeliveredAudio(h.record), "taken_down");
    await expectCode(() => h.pipeline.fetchPackage(h.record), "taken_down");
    await expectCode(() => h.pipeline.lookup(h.ref, recipe), "taken_down");
  } finally { await rm(h.root, { recursive: true, force: true }); }
});

test("a changed source cannot replace the original song behind stored charts", async () => {
  const h = await harness();
  try {
    h.replaceAudio();
    await expectCode(() => h.pipeline.fetchPackage(h.record), "input_stale");
    assert.equal((await h.blobs.list("song-audio/")).length, 0);
  } finally { await rm(h.root, { recursive: true, force: true }); }
});

test("real local HTTP package and audio routes deliver server audio then return 410 after removal", async () => {
  const h = await harness();
  const api = createApi({ pipeline: h.pipeline, captures: { presignGet: async (key) => `https://private.example/${key}` } });
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://local");
      const result = await api.handle({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: {} });
      res.writeHead(result.status, result.headers ?? {});
      res.end(result.body instanceof Uint8Array ? result.body : JSON.stringify(result.body));
    } catch (e) { res.writeHead(500); res.end(e.message); }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}/v1/maps/beatsaver/5aa2`;
  const query = `bsgenVersion=1.5.3&weightsHash=${"a".repeat(64)}`;
  try {
    let r = await fetch(`${base}/package?${query}`);
    assert.equal(r.status, 200);
    assert.equal((await r.json()).audioManifest.source.serverDelivered, true);
    h.offline();
    r = await fetch(`${base}/audio?${query}`);
    assert.equal(r.status, 200);
    assert.deepEqual(new Uint8Array(await r.arrayBuffer()), audioBytes);
    r = await fetch(`${base}/audio?${query}&as=url`);
    assert.equal(r.status, 200);
    assert.match((await r.json()).url, /^https:\/\/private\.example\/song-audio\/beatsaver\/5aa2\//);
    await h.pipeline.takedown(h.ref, { actor: "test", reason: "notice" });
    assert.equal((await fetch(`${base}/audio?${query}`)).status, 410);
    assert.equal((await fetch(`${base}/package?${query}`)).status, 410);
  } finally { await new Promise((resolve) => server.close(resolve)); await rm(h.root, { recursive: true, force: true }); }
});
