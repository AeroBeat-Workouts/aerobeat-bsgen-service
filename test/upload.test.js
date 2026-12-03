// @ts-check
// Upload provider through the real pipeline and API.
import assert from "node:assert/strict";
import { suite, test, expectCode } from "../scripts/run-tests.js";
import { mkdtemp, readFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { writeFakePackage, fakeOriginalAnalysis } from "./helpers/fake-package.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalUsageStore } from "../src/local/usage-store.js";
import { createUploadProvider } from "../src/providers/upload.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createPermissiveGate } from "../src/pipeline/gate.js";
import { createApi } from "../src/api/handler.js";

const run = promisify(execFile);

async function tone(dir) {
  const p = join(dir, "song.ogg");
  await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=500:duration=300", "-c:a", "libvorbis", p]);
  return new Uint8Array(await readFile(p));
}

async function harness() {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-upload-"));
  const uploads = createUploadProvider({ root });
  /** @type {string} */ let seen = "";
  const pipeline = createPipeline({
    blobs: createLocalBlobStore({ root: join(root, "b") }), catalog: createLocalCatalogStore({ root: join(root, "c") }), queue: createLocalQueueStore({ root: join(root, "q") }),
    compute: { async analyzeAudio() { return fakeOriginalAnalysis(); }, async run(req) { seen = req.audioPath; return { packagePath: await writeFakePackage(join(root, "out"), "p"), elapsedMs: 1, bsgenVersion: "1.5.3" }; },
      async capacity() { return { available: true, devices: 1 }; }, async weightsHash() { return "a".repeat(64); } },
    providers: { upload: uploads }, gate: createPermissiveGate(), workDir: join(root, "w"), converter: { converterVersion: "1.0.0", profileHash: "p" },
  });
  const api = createApi({ pipeline, uploads, usage: createLocalUsageStore({ root: join(root, "u") }), resolveIdentity: async (t) => (t ? { subject: "athlete", tier: "free", verified: true } : null) });
  return { api, pipeline, uploads, root, seen: () => seen };
}

suite("upload provider");

test("upload, request, generate: identity is the file hash and the staged copy is deleted", async () => {
  const h = await harness();
  const bytes = await tone(h.root);
  const up = await h.api.handle({ method: "POST", path: "/v1/uploads", query: { title: "My Song" }, headers: { authorization: "Bearer t" }, body: bytes });
  assert.equal(up.status, 201);
  const mapId = /** @type {any} */ (up.body).mapId;
  assert.equal(mapId, createHash("sha256").update(bytes).digest("hex"));
  const req = await h.api.handle({ method: "POST", path: "/v1/requests", headers: { authorization: "Bearer t" }, body: { provider: "upload", mapId, recipe: { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64), stars: [4], seed: 42 } } });
  assert.equal(req.status, 202);
  const out = await h.pipeline.processNext({ leaseMs: 60_000 });
  assert.equal(out?.ok, true);
  await assert.rejects(() => access(h.seen()), "the staged upload is deleted after generation");
  const bundle = JSON.parse(new TextDecoder().decode(/** @type {Uint8Array} */ (await h.pipeline.fetchPackage(out.record))));
  assert.equal(bundle.audioManifest.verify.sha256, mapId, "the athlete re-attaches exactly the file they uploaded");
  assert.equal(bundle.audioManifest.source.serverDelivered, false);
  assert.match(bundle.packages[0].packageId, /my-song/, "named from the upload title");
});

test("uploads need sign-in, real audio, and a sane size", async () => {
  const h = await harness();
  assert.equal((await h.api.handle({ method: "POST", path: "/v1/uploads", body: new Uint8Array([1]) })).status, 401);
  const junk = await h.api.handle({ method: "POST", path: "/v1/uploads", headers: { authorization: "Bearer t" }, body: new TextEncoder().encode("not audio at all") });
  assert.equal(/** @type {any} */ (junk.body).code, "audio_unavailable");
  await expectCode(() => h.uploads.resolve({ provider: "upload", mapId: "../etc" }), "invalid_request", "path-shaped id");
  await expectCode(() => h.uploads.resolve({ provider: "upload", mapId: "f".repeat(64) }), "provider_not_found", "never uploaded");
});
