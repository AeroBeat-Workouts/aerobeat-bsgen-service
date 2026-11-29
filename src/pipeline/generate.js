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
import { MANIFEST_ENTRY } from "../client/assemble.js";
import { readFile, rm, mkdir } from "node:fs/promises";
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
        const packageKey = `charts/${key}.zip`;
        const stored = await blobs.put(packageKey, chartsZip);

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

    /** @returns {Promise<Uint8Array | null>} */
    async fetchPackage(record) {
      return blobs.get(record.packageBlobKey);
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