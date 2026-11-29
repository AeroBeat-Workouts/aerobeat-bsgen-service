// @ts-check
// The generation pipeline: lookup, enqueue, run, gate, store.
//
// Shape of one cold request:
//   resolve metadata (archive digest) -> compute identity -> cache lookup
//     hit  -> return artifact, no compute
//     miss -> enqueue (idempotent on the key) -> claim -> generate -> gate -> store
//
// The gate is not optional. An artifact that does not pass AeroBeat intake is never
// stored, because storing it would create a cache entry that can only ever fail.

import { createHash } from "node:crypto";
import { parseAudioEdits, stripSong, buildManifest } from "./manifest.js";
import { convertGeneratedPackage } from "./convert.js";
import { gzipSync, gunzipSync } from "node:zlib";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
import { MANIFEST_ENTRY } from "../client/assemble.js";
import { readFile, rm, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ServiceError } from "../domain/errors.js";
import { resolveVersion, assertGenerationAllowed } from "../domain/versions.js";

/** Server-delivered audio is kept at most 24 hours (Derrick, 2026-11-29). */
export const AUDIO_RETENTION_MS = 24 * 60 * 60 * 1000;
import {
  bsIntermediateKey,
  chartKey,
  converterFingerprint,
  generatorFingerprint,
  normalizeRecipe,
  checkFreshness,
} from "../domain/identity.js";

/**
 * @typedef {import("../seams/contracts.js").QueueStore} QueueStore
 * @typedef {import("../seams/contracts.js").CatalogStore} CatalogStore
 * @typedef {import("../seams/contracts.js").BlobStore} BlobStore
 * @typedef {import("../seams/contracts.js").ComputeRunner} ComputeRunner
 * @typedef {import("../seams/provider.js").Provider} Provider
 * @typedef {import("./gate.js").AcceptanceGate} AcceptanceGate
 */

/**
 * @typedef {object} PipelineDeps
 * @property {BlobStore} blobs
 * @property {CatalogStore} catalog
 * @property {QueueStore} queue
 * @property {ComputeRunner} compute
 * @property {Record<string, Provider>} providers
 * @property {AcceptanceGate} gate
 * @property {string} workDir
 * @property {{converterVersion: string, profileHash: string}} converter
 * @property {ReturnType<typeof import("../local/takedown-store.js").createLocalTakedownStore>} [takedowns]
 * @property {import("../domain/versions.js").VersionTable} [versions]
 *   When set, recipes name a version tier (or exact version) instead of pinning
 *   bsgenVersion/weightsHash themselves.
 */

/**
 * @param {PipelineDeps} deps
 */
export function createPipeline(deps) {
  const { blobs, catalog, queue, compute, providers, gate, workDir, converter, takedowns, versions } = deps;

  /**
   * @param {import("../seams/contracts.js").ArtifactRecord} sibling
   * @param {string} key
   * @param {string} cfp
   */
  async function reconvert(sibling, key, cfp) {
    const raw = await blobs.get(/** @type {string} */ (sibling.rawChartsKey));
    if (!raw) throw new ServiceError("internal", "raw charts are missing for a stored generation");
    const prior = await fetchBundle(sibling);
    const dir = join(workDir, `reconvert-${key}`);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    try {
      // The converter never reads audio, but intake requires the declared song file to
      // exist; a placeholder gives byte-identical packages (verified 2026-11-29).
      await writeFile(join(dir, "raw.zip"), raw);
      await run("unzip", ["-q", "-o", "raw.zip", "-d", "x"], { cwd: dir });
      await rm(join(dir, "x", MANIFEST_ENTRY), { force: true });
      await writeFile(join(dir, "x", prior.songFilename), "placeholder");
      const names = (await run("ls", [join(dir, "x")])).stdout.trim().split("\n");
      await run("zip", ["-q", "-X", join(dir, "pkg.zip"), ...names], { cwd: join(dir, "x") });
      const converted = await convertGeneratedPackage(new Uint8Array(await readFile(join(dir, "pkg.zip"))), {
        provider: sibling.provider, mapId: sibling.mapId, sourceVersionHash: sibling.inputDigest.slice(0, 40),
      });
      const { audioContentHash: _placeholder, ...convertedCharts } = converted;
      const bundle = { ...convertedCharts, audioManifest: prior.audioManifest, rawChartsKey: sibling.rawChartsKey };
      const packageKey = `converted/${key}.json.gz`;
      const stored = await blobs.put(packageKey, new Uint8Array(gzipSync(Buffer.from(JSON.stringify(bundle)), { level: 9 })));
      const record = {
        ...sibling, chartKey: key, converterFingerprint: cfp, packageBlobKey: packageKey, manifestBlobKey: packageKey,
        packageSha256: stored.sha256, difficulties: converted.packages.map((p) => p.difficulty), createdAt: new Date().toISOString(),
      };
      await catalog.putChart(record);
      return record;
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  /** @param {import("../seams/contracts.js").ArtifactRecord} record */
  async function fetchBundle(record) {
    const bytes = await blobs.get(record.packageBlobKey);
    if (!bytes) throw new ServiceError("internal", "converted bundle is missing");
    return JSON.parse(gunzipSync(bytes).toString("utf8"));
  }

  /** @param {{provider: string, mapId: string}} ref */
  async function assertNotTakenDown(ref) {
    const stone = takedowns ? await takedowns.get(ref.provider, ref.mapId) : null;
    if (stone) throw new ServiceError("taken_down", "this map has been removed", { removedAt: stone.createdAt });
  }

  /**
   * Fill the pinned version from the tier table, and enforce the tier policy.
   * @param {Record<string, any>} input
   * @param {"lookup" | "cold" | "backfill"} purpose
   */
  function applyVersion(input, purpose) {
    if (!versions) return input;
    let resolved;
    try {
      resolved = resolveVersion(versions, input.version ?? input.bsgenVersion);
      if (purpose !== "lookup") assertGenerationAllowed(resolved.tier, purpose);
    } catch (error) {
      throw new ServiceError("version_unavailable", /** @type {Error} */ (error).message);
    }
    const { version: _drop, ...rest } = input;
    return { ...rest, bsgenVersion: resolved.version, weightsHash: resolved.weightsHash };
  }

  /** @param {string} provider */
  function providerFor(provider) {
    const impl = providers[provider];
    if (!impl) {
      throw new ServiceError("invalid_request", `unknown provider: ${provider}`);
    }
    return impl;
  }

  return {
    /**
     * Cheap cache lookup. Returns the artifact if a valid one exists.
     * @param {{provider: string, mapId: string}} ref
     * @param {Partial<import("../domain/identity.js").Recipe>} recipeInput
     */
    async lookup(rawRef, recipeInput) {
            const recipe = safeRecipe(applyVersion(recipeInput, "lookup"));
      const provider = providerFor(rawRef.provider);
      const meta = await provider.resolve({ provider: rawRef.provider, mapId: rawRef.mapId });
      // The provider's normalized ref is the identity: a URL and a bare id for the
      // same video must be one cache entry, and takedowns must match either form.
      const ref = { provider: meta.ref.provider, mapId: meta.ref.mapId };
      await assertNotTakenDown(ref);

      const intermediate = bsIntermediateKey(recipe, ref, meta.archiveDigest);
      const cfp = converterFingerprint(converter);
      const key = chartKey(intermediate, cfp);
      const record = await catalog.getChart(key);
      if (!record) return { hit: false, reason: "miss" };

      // A stored artifact whose recorded input digest no longer matches the
      // provider's current archive means the mapper replaced the upload. Report it
      // rather than serving charts built from bytes that no longer exist.
      const fresh = checkFreshness({ storedDigest: record.inputDigest, currentDigest: meta.archiveDigest });
      if (!fresh.valid) {
        throw new ServiceError("input_stale", "the map changed since these charts were generated", {
          mapId: ref.mapId,
          storedDigest: record.inputDigest,
          currentDigest: meta.archiveDigest,
        });
      }
      return { hit: true, record };
    },

    /**
     * Full cold path. Assumes the caller already admitted the request.
     * @param {{provider: string, mapId: string}} ref
     * @param {Partial<import("../domain/identity.js").Recipe>} recipeInput
     * @param {{priority?: number, leaseMs?: number, purpose?: "cold" | "backfill"}} [options]
     */
    async generate(rawRef, recipeInput, options = {}) {
            const recipe = normalizeRecipe(applyVersion(recipeInput, options.purpose ?? "cold"));
      const provider = providerFor(rawRef.provider);
      const meta = await provider.resolve({ provider: rawRef.provider, mapId: rawRef.mapId });
      // The provider's normalized ref is the identity: a URL and a bare id for the
      // same video must be one cache entry, and takedowns must match either form.
      const ref = { provider: meta.ref.provider, mapId: meta.ref.mapId };
      await assertNotTakenDown(ref);

      const intermediate = bsIntermediateKey(recipe, ref, meta.archiveDigest);
      const cfp = converterFingerprint(converter);
      const key = chartKey(intermediate, cfp);

      const cached = await catalog.getChart(key);
      if (cached) return { skipped: true, record: cached };

      // Same generation, different converter: re-run conversion on the stored raw bsgen
      // charts. CPU only, about a second; never touches the GPU or the song.
      const sibling = (await catalog.listByIntermediate(intermediate)).find((r) => r.rawChartsKey);
      if (sibling) return { skipped: false, reconverted: true, record: await reconvert(sibling, key, cfp) };

      // Idempotent on the cache key: a duplicate request joins the existing work.
      const item = await queue.enqueue({
        intermediateKey: intermediate,
        provider: ref.provider,
        mapId: ref.mapId,
        inputDigest: meta.archiveDigest,
        priority: options.priority ?? 1,
      });

      if (item.state === "done") {
        const done = await catalog.getChart(key);
        if (done) return { skipped: true, record: done };
      }

      const claimed = await queue.claim({ leaseMs: options.leaseMs ?? 900_000 });
      if (!claimed) {
        throw new ServiceError("compute_unavailable", "no worker available; the request is queued");
      }
      // Another worker may have claimed sibling work. Only proceed with our own item;
      // otherwise leave the assignment to its owner.
      if (claimed.id !== item.id && claimed.intermediateKey !== intermediate) {
        await queue.fail(claimed.id, /** @type {string} */ (claimed.leaseId), "unexpected claim in single-request path").catch(() => {});
        throw new ServiceError("compute_unavailable", "queue busy; the request is queued");
      }

      const leaseId = /** @type {string} */ (claimed.leaseId);
      const runDir = join(workDir, key);
      /** @type {import("../seams/provider.js").AudioHandle | null} */
      let audio = null;

      try {
        await mkdir(runDir, { recursive: true });
        audio = await provider.audio({ provider: ref.provider, mapId: ref.mapId });

        // The provider hands back an archive; bsgen needs a decodable audio file.
        const { extractAudio } = await import("./extract-audio.js");
        const audioPath = audio.kind === "audio" ? audio.path : await extractAudio(audio.path, runDir);

        const generated = await compute.run({
          audioPath,
          stars: recipe.stars,
          seed: recipe.seed,
          outDir: runDir,
          bpmOverride: recipe.bpmOverride,
          offsetMs: recipe.offsetMs,
          format: recipe.format,
        });

        // Gate before storing. Never cache an artifact that cannot be played.
        const verdict = await gate.inspect(generated.packagePath);
        if (!verdict.ok) {
          throw new ServiceError(
            /** @type {any} */ (verdict.code ?? "generation_failed"),
            `generated package failed acceptance: ${verdict.message ?? "unknown reason"}`,
          );
        }

        // Store charts, never the song. The package that passed the gate is split:
        // the song file is dropped and a manifest records how the client rebuilds it.
        const edits = parseAudioEdits(generated.log ?? "");
        const { chartsZip } = await stripSong(generated.packagePath, runDir, async (songFilename) => {
          const manifest = await buildManifest({
            ref,
            archiveSha256: meta.archiveDigest,
            sourceEntry: audioPath,
            sourceAudioPath: audioPath,
            songFilename,
            edits,
            serverDelivered: Boolean(audio?.deliverAudio),
          });
          return { [MANIFEST_ENTRY]: JSON.stringify(manifest, null, 2) };
        });
        // Raw bsgen charts are kept so a converter change re-runs conversion only.
        const rawKey = `raw/${intermediate}.zip`;
        await blobs.put(rawKey, chartsZip);

        // Convert on the server (standard for every provider): the client only attaches
        // the song. The same manifest describes the song for the converted packages.
        const converted = await convertGeneratedPackage(new Uint8Array(await readFile(generated.packagePath)), {
          provider: ref.provider, mapId: ref.mapId, sourceVersionHash: meta.archiveDigest.slice(0, 40), title: meta.title !== "unknown" ? meta.title : undefined,
        });
        const manifestJson = JSON.parse((await run("unzip", ["-p", join(runDir, "charts.zip"), MANIFEST_ENTRY])).stdout);
        const { audioContentHash: _bsgenSongHash, ...convertedCharts } = converted;
        const bundle = { ...convertedCharts, audioManifest: manifestJson, rawChartsKey: rawKey };
        const packageKey = `converted/${key}.json.gz`;
        const stored = await blobs.put(packageKey, new Uint8Array(gzipSync(Buffer.from(JSON.stringify(bundle)), { level: 9 })));

        // Server-delivered audio (YouTube): keep the source audio briefly so it can be
        // sent once with the charts. Expires after 24 h; the sweeper deletes it.
        /** @type {{audioBlobKey: string, audioExpiresAt: string} | Record<string, never>} */
        let delivered = {};
        if (audio.deliverAudio) {
          const audioBlobKey = `transient-audio/${key}`;
          await blobs.put(audioBlobKey, new Uint8Array(await readFile(audioPath)));
          delivered = { audioBlobKey, audioExpiresAt: new Date(Date.now() + AUDIO_RETENTION_MS).toISOString() };
        }

        /** @type {import("../seams/contracts.js").ArtifactRecord} */
        const record = {
          chartKey: key,
          intermediateKey: intermediate,
          provider: ref.provider,
          mapId: ref.mapId,
          inputDigest: meta.archiveDigest,
          generatorFingerprint: generatorFingerprint(recipe),
          converterFingerprint: cfp,
          packageBlobKey: packageKey,
          packageSha256: stored.sha256,
          manifestBlobKey: packageKey,
          rawChartsKey: rawKey,
          difficulties: converted.packages.map((p) => p.difficulty),
          createdAt: new Date().toISOString(),
          bsgenVersion: recipe.bsgenVersion,
          modes: recipe.modes,
          stars: recipe.stars,
          ...delivered,
        };
        await catalog.putChart(record);
        await queue.complete(claimed.id, leaseId);
        return { skipped: false, record };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await queue.fail(claimed.id, leaseId, message).catch(() => {
          // A stale lease here means another worker owns the item now; its result wins.
        });
        if (error instanceof ServiceError) throw error;
        throw new ServiceError("generation_failed", message);
      } finally {
        // Audio is transient. This is the whole reason the corpus stays small.
        if (audio) await audio.dispose();
        await rm(runDir, { recursive: true, force: true }).catch(() => {});
      }
    },

    /**
     * Remove every cached chart for a map, across all version tiers, and tombstone it
     * so it is never regenerated. Needs a takedown store.
     * @param {{provider: string, mapId: string}} ref
     * @param {{actor: string, reason: string}} by
     */
    async takedown(ref, by) {
      if (!takedowns) throw new ServiceError("internal", "takedown store is not configured");
      const records = await catalog.listByMap(ref.provider, ref.mapId);
      for (const record of records) {
        await blobs.delete(record.packageBlobKey);
        if (record.audioBlobKey) await blobs.delete(record.audioBlobKey);
        if (record.rawChartsKey) await blobs.delete(record.rawChartsKey);
        await catalog.deleteChart(record.chartKey);
      }
      await takedowns.put(
        { provider: ref.provider, mapId: ref.mapId, reason: by.reason, actor: by.actor, createdAt: new Date().toISOString() },
        { removedCharts: records.map((r) => r.chartKey) },
      );
      return { removed: records.length };
    },

    /**
     * Lift a tombstone. Charts are not restored; the next request regenerates.
     * @param {{provider: string, mapId: string}} ref
     * @param {{actor: string, reason: string}} by
     */
    async restore(ref, by) {
      if (!takedowns) throw new ServiceError("internal", "takedown store is not configured");
      return { lifted: await takedowns.lift(ref.provider, ref.mapId, by.actor, by.reason) };
    },

    /**
     * Server-delivered audio for a record, if it has not expired.
     * @param {import("../seams/contracts.js").ArtifactRecord} record
     * @returns {Promise<Uint8Array | null>}
     */
    async fetchDeliveredAudio(record, now = Date.now()) {
      if (!record.audioBlobKey || !record.audioExpiresAt) return null;
      if (Date.parse(record.audioExpiresAt) <= now) return null;
      return blobs.get(record.audioBlobKey);
    },

    /**
     * Delete expired transient audio. Run on a timer; the AWS adapter uses an S3
     * lifecycle rule instead.
     * @returns {Promise<{deleted: number}>}
     */
    async sweepTransientAudio(now = Date.now()) {
      let deleted = 0;
      for (const ref of await blobs.list("transient-audio/")) {
        const key = ref.key.slice("transient-audio/".length);
        const record = await catalog.getChart(key);
        if (!record || !record.audioExpiresAt || Date.parse(record.audioExpiresAt) <= now) {
          await blobs.delete(ref.key);
          deleted += 1;
        }
      }
      return { deleted };
    },

    /**
     * The converted bundle (JSON): Flow/Boxing packages per difficulty plus the audio
     * manifest. Stored gzipped; returned as plain JSON bytes.
     * @returns {Promise<Uint8Array | null>}
     */
    async fetchPackage(record) {
      const bytes = await blobs.get(record.packageBlobKey);
      if (!bytes) return null;
      return record.packageBlobKey.endsWith(".gz") ? new Uint8Array(gunzipSync(bytes)) : bytes;
    },
  };
}

/**
 * Recipe normalization can throw invalid_request. Lookup should surface that rather
 * than silently treating a malformed recipe as a miss.
 * @param {Partial<import("../domain/identity.js").Recipe>} input
 */
function safeRecipe(input) {
  return normalizeRecipe(input);
}

/** @param {string} text */
export function sha256Hex(text) {
  return createHash("sha256").update(text).digest("hex");
}