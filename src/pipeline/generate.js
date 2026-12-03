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
import { trimPastAudio } from "../domain/chart-sanity.js";
import { unzipSync, zipSync } from "fflate";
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
 * @property {boolean} [sharedSongAudio] Default false until legal clearance.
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
  const { blobs, catalog, queue, compute, providers, gate, workDir, converter, takedowns, versions, sharedSongAudio = false } = deps;

  /**
   * Run one claimed item to completion: audio, bsgen, gate, convert, store.
   * Heartbeats keep the lease alive during the minutes bsgen takes.
   * @param {import("../seams/contracts.js").WorkItem} claimed
   * @param {{recipe: any, ref: {provider: string, mapId: string}, meta: any, intermediate: string, key: string, cfp: string, provider: any, leaseMs: number}} ctx
   */
  async function runClaimed(claimed, ctx) {
    const { recipe, ref, meta, intermediate, key, cfp, provider, leaseMs } = ctx;
    const beat = setInterval(() => { queue.heartbeat(claimed.id, leaseMs).catch(() => {}); }, Math.max(1000, Math.floor(leaseMs / 3)));
    try {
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
              serverDelivered: (sharedSongAudio && ref.provider === "beatsaver") || Boolean(audio?.deliverAudio),
            });
            return { [MANIFEST_ENTRY]: JSON.stringify(manifest, null, 2) };
          });
          // Raw bsgen charts are kept so a converter change re-runs conversion only.
          const rawKey = `raw/${intermediate}.zip`;
          await blobs.put(rawKey, chartsZip);

          // Convert on the server (standard for every provider): the client only attaches
          // the song. The same manifest describes the song for the converted packages.
          const converted = await convertGeneratedPackage(new Uint8Array(await readFile(generated.packagePath)), {
            provider: ref.provider, mapId: ref.mapId, sourceVersionHash: meta.archiveDigest.slice(0, 40), title: meta.title !== "unknown" ? meta.title : undefined, converterVersion: converter.converterVersion,
          });
          const manifestJson = JSON.parse((await run("unzip", ["-p", join(runDir, "charts.zip"), MANIFEST_ENTRY])).stdout);
          const { audioContentHash: _bsgenSongHash, ...convertedCharts } = converted;
          const bundle = { ...convertedCharts, audioManifest: manifestJson, rawChartsKey: rawKey };
          // Small overshoots past the audio end are trimmed; anything still wrong is refused
          // (the song could never finish, or a difficulty would be empty).
          const sane = trimPastAudio(bundle);
          if (!sane.ok) throw new ServiceError("generation_failed", `chart failed sanity: ${sane.problems.slice(0, 2).join("; ")}`);
          const packageKey = `converted/${key}.json.gz`;
          const stored = await blobs.put(packageKey, new Uint8Array(gzipSync(Buffer.from(JSON.stringify(bundle)), { level: 9 })));

          // One original audio object per provider song/version, shared by every recipe
          // and playlist. Private uploads already have their content-addressed library copy.
          /** @type {{audioBlobKey: string, audioExpiresAt?: string} | Record<string, never>} */
          let delivered = {};
          if (((sharedSongAudio && ref.provider === "beatsaver") || audio.deliverAudio) && /** @type {any} */ (audio).keepCopy !== false) {
            const audioBlobKey = sharedSongAudio ? sharedAudioKey({ ...ref, inputDigest: meta.archiveDigest }) : `transient-audio/${key}`;
            await assertNotTakenDown(ref);
            if (!(await blobs.has(audioBlobKey))) await blobs.put(audioBlobKey, new Uint8Array(await readFile(audioPath)));
            delivered = { audioBlobKey, ...(!sharedSongAudio ? { audioExpiresAt: new Date(Date.now() + AUDIO_RETENTION_MS).toISOString() } : {}) };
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
            // Full recipe, so a stored chart says exactly how it was made.
            recipe: { bsgenVersion: recipe.bsgenVersion, weightsHash: recipe.weightsHash, stars: recipe.stars, seed: recipe.seed, format: recipe.format, modes: recipe.modes, bpmOverride: recipe.bpmOverride, offsetMs: recipe.offsetMs },
            converterVersion: converter.converterVersion,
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

    } finally {
      clearInterval(beat);
    }
  }

  /**
   * Resolve identity and check caches. Shared by inline and queued paths.
   * @param {{provider: string, mapId: string}} rawRef
   * @param {Partial<import("../domain/identity.js").Recipe>} recipeInput
   * @param {"cold" | "backfill"} purpose
   */
  async function prepare(rawRef, recipeInput, purpose) {
    const recipe = normalizeRecipe(applyVersion(recipeInput, purpose));
    await assertNotTakenDown(earlyRef(rawRef));
    const provider = providerFor(rawRef.provider);
    const meta = await provider.resolve({ provider: rawRef.provider, mapId: rawRef.mapId });
    // The provider's normalized ref is the identity: a URL and a bare id for the
    // same video must be one cache entry, and takedowns must match either form.
    const ref = { provider: meta.ref.provider, mapId: meta.ref.mapId };
    await assertNotTakenDown(ref);
    const intermediate = bsIntermediateKey(recipe, ref, meta.archiveDigest);
    const cfp = converterFingerprint(converter);
    const key = chartKey(intermediate, cfp);
    return { recipe, provider, meta, ref, intermediate, cfp, key };
  }

  /** @param {Awaited<ReturnType<typeof prepare>>} p */
  async function cachedOrReconverted(p) {
    const cached = await catalog.getChart(p.key);
    if (cached) return { skipped: true, record: cached };
    // Same generation, different converter: re-run conversion on the stored raw bsgen
    // charts. CPU only, about a second; never touches the GPU or the song.
    const sibling = (await catalog.listByIntermediate(p.intermediate)).find((r) => r.rawChartsKey);
    if (sibling) return { skipped: false, reconverted: true, record: await reconvert(sibling, p.key, p.cfp) };
    return null;
  }

  /** @param {Awaited<ReturnType<typeof prepare>>} p @param {number} priority @param {string} purpose */
  function enqueueFor(p, priority, purpose) {
    return queue.enqueue({
      intermediateKey: p.intermediate, provider: p.ref.provider, mapId: p.ref.mapId, inputDigest: p.meta.archiveDigest, priority,
      payload: { recipe: p.recipe, chartKey: p.key, purpose },
    });
  }

  /**
   * @param {import("../seams/contracts.js").ArtifactRecord} sibling
   * @param {string} key
   * @param {string} cfp
   */
  async function reconvert(sibling, key, cfp) {
    const raw = await blobs.get(/** @type {string} */ (sibling.rawChartsKey));
    if (!raw) throw new ServiceError("internal", "raw charts are missing for a stored generation");
    const prior = await fetchBundle(sibling);
    // In memory (no zip/unzip binaries): this path runs inside the API on AWS Lambda.
    // The converter never reads audio, but intake requires the declared song file to
    // exist; a placeholder gives byte-identical packages (verified 2026-11-29).
    const entries = unzipSync(raw);
    delete entries[MANIFEST_ENTRY];
    entries[prior.songFilename] = new TextEncoder().encode("placeholder");
    const converted = await convertGeneratedPackage(zipSync(entries), {
      provider: sibling.provider, mapId: sibling.mapId, sourceVersionHash: sibling.inputDigest.slice(0, 40),
      converterVersion: converter.converterVersion,
    });
    const { audioContentHash: _placeholder, ...convertedCharts } = converted;
    const bundle = { ...convertedCharts, audioManifest: prior.audioManifest, rawChartsKey: sibling.rawChartsKey };
    // Small overshoots past the audio end are trimmed; anything still wrong is refused
    // (the song could never finish, or a difficulty would be empty).
    const sane = trimPastAudio(bundle);
    if (!sane.ok) throw new ServiceError("generation_failed", `chart failed sanity: ${sane.problems.slice(0, 2).join("; ")}`);
    const packageKey = `converted/${key}.json.gz`;
    const stored = await blobs.put(packageKey, new Uint8Array(gzipSync(Buffer.from(JSON.stringify(bundle)), { level: 9 })));
    const record = {
      ...sibling, chartKey: key, converterFingerprint: cfp, converterVersion: converter.converterVersion, packageBlobKey: packageKey, manifestBlobKey: packageKey,
      packageSha256: stored.sha256, difficulties: converted.packages.map((p) => p.difficulty), createdAt: new Date().toISOString(),
    };
    await catalog.putChart(record);
    return record;
  }

  /** Audio identity is independent of difficulty, generator and converter versions.
   * @param {{provider: string, mapId: string, inputDigest: string}} record */
  const sharedAudioKey = (record) => `song-audio/${record.provider}/${encodeURIComponent(record.mapId)}/${record.inputDigest}`;

  /** Bring an existing BeatSaver chart into the shared store on first playback.
   * Verify the original manifest hash before keeping anything; never attach a replacement
   * upload to charts built against different audio.
   * @param {import("../seams/contracts.js").ArtifactRecord} record */
  async function ensureStoredAudio(record) {
    await assertNotTakenDown(record);
    if (!sharedSongAudio && (record.provider === "beatsaver" || record.audioBlobKey?.startsWith("song-audio/"))) return null;
    if (record.provider !== "beatsaver") return record.audioExpiresAt && Date.parse(record.audioExpiresAt) <= Date.now() ? null : record.audioBlobKey ?? null;
    const key = sharedAudioKey(record);
    if (!(await blobs.has(key))) {
      await mkdir(workDir, { recursive: true });
      const dir = await (await import("node:fs/promises")).mkdtemp(join(workDir, "song-"));
      let audio;
      try {
        audio = await providerFor(record.provider).audio(record);
        const path = audio.kind === "audio" ? audio.path : await (await import("./extract-audio.js")).extractAudio(audio.path, dir);
        const bytes = new Uint8Array(await readFile(path));
        const bundle = await fetchBundle(record);
        const verify = bundle.audioManifest?.verify;
        if (verify?.kind !== "sha256" || createHash("sha256").update(bytes).digest("hex") !== verify.sha256) {
          throw new ServiceError("input_stale", "the source audio changed; the stored charts require the original song version");
        }
        await assertNotTakenDown(record);
        await blobs.put(key, bytes);
      } finally {
        if (audio) await audio.dispose();
        await rm(dir, { recursive: true, force: true });
      }
    }
    // This pointer is only a cache index; the original manifest and chart timing stay intact.
    if (record.audioBlobKey !== key || record.audioExpiresAt) {
      record.audioBlobKey = key;
      delete record.audioExpiresAt;
      await catalog.putChart(record);
    }
    await assertNotTakenDown(record);
    return key;
  }

  /** @param {import("../seams/contracts.js").ArtifactRecord} record */
  async function fetchBundle(record) {
    const bytes = await blobs.get(record.packageBlobKey);
    if (!bytes) throw new ServiceError("internal", "converted bundle is missing");
    return JSON.parse(gunzipSync(bytes).toString("utf8"));
  }

  /** The ref as tombstones store it (BeatSaver and upload ids lowercase), before provider resolution. @param {{provider: string, mapId: string}} r */
  const earlyRef = (r) => ({ provider: r.provider, mapId: r.provider === "beatsaver" || r.provider === "upload" ? String(r.mapId).toLowerCase() : String(r.mapId) });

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
    sharedSongAudio,
    /**
     * Cheap cache lookup. Returns the artifact if a valid one exists.
     * @param {{provider: string, mapId: string}} ref
     * @param {Partial<import("../domain/identity.js").Recipe>} recipeInput
     */
    async lookup(rawRef, recipeInput) {
      const recipe = safeRecipe(applyVersion(recipeInput, "lookup"));
      // A tombstone answers 410 before any provider call (the provider may not even exist here).
      await assertNotTakenDown(earlyRef(rawRef));
      // Once ingested, our version is authoritative for playback. An upstream outage
      // or expired relay must not break a playlist whose audio and charts we hold.
      if (sharedSongAudio && (rawRef.provider === "beatsaver" || rawRef.provider === "youtube")) {
        const candidates = await catalog.listByMap(rawRef.provider, earlyRef(rawRef).mapId);
        const stored = candidates.filter((r) => r.audioBlobKey?.startsWith("song-audio/")
          && r.generatorFingerprint === generatorFingerprint(recipe)
          && r.converterFingerprint === converterFingerprint(converter))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        for (const record of stored) if (await blobs.has(record.audioBlobKey)) return { hit: true, record };
      }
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
      const p = await prepare(rawRef, recipeInput, options.purpose ?? "cold");
      const hit = await cachedOrReconverted(p);
      if (hit) return hit;
      // Idempotent on the cache key: a duplicate request joins the existing work.
      const item = await enqueueFor(p, options.priority ?? 1, options.purpose ?? "cold");
      if (item.state === "done") {
        const done = await catalog.getChart(p.key);
        if (done) return { skipped: true, record: done };
      }
      const leaseMs = options.leaseMs ?? 900_000;
      const claimed = await queue.claim({ leaseMs });
      if (!claimed) {
        throw new ServiceError("compute_unavailable", "no worker available; the request is queued");
      }
      // Another worker may have claimed sibling work. Only proceed with our own item;
      // otherwise leave the assignment to its owner.
      if (claimed.id !== item.id && claimed.intermediateKey !== p.intermediate) {
        await queue.fail(claimed.id, /** @type {string} */ (claimed.leaseId), "unexpected claim in single-request path").catch(() => {});
        throw new ServiceError("compute_unavailable", "queue busy; the request is queued");
      }
      return runClaimed(claimed, { ...p, leaseMs });
    },

    /**
     * Queued path: cache hit returns at once; otherwise enqueue and return the job.
     * A worker (`processNext`) does the generation.
     * @param {{provider: string, mapId: string}} rawRef
     * @param {Partial<import("../domain/identity.js").Recipe>} recipeInput
     * @param {{priority?: number, purpose?: "cold" | "backfill"}} [options]
     * @returns {Promise<{state: "done", record: any} | {state: "queued" | "leased" | "failed", jobId: string, chartKey: string, fresh: boolean}>}
     */
    async submit(rawRef, recipeInput, options = {}) {
      const p = await prepare(rawRef, recipeInput, options.purpose ?? "cold");
      const hit = await cachedOrReconverted(p);
      if (hit) return { state: "done", record: hit.record };
      const before = await queue.findByKey(p.intermediate);
      const item = await enqueueFor(p, options.priority ?? 1, options.purpose ?? "cold");
      if (item.state === "done") {
        const done = await catalog.getChart(p.key);
        if (done) return { state: "done", record: done };
      }
      // fresh: this call created or re-queued the work, rather than joining live work.
      const fresh = !before || (before.state !== "queued" && before.state !== "leased");
      return { state: /** @type {any} */ (item.state), jobId: item.id, chartKey: p.key, fresh };
    },

    /**
     * Worker step: claim the highest-priority item and run it. Returns null when the
     * queue is empty. Errors are recorded on the item, not thrown.
     * @param {{leaseMs?: number, minPriority?: number, jobIds?: string[]}} [options]
     */
    async processNext(options = {}) {
      const leaseMs = options.leaseMs ?? 900_000;
      // minPriority lets paid GPUs skip backfill (priority 0), which only home GPUs run.
      const claimed = await queue.claim({ leaseMs, ...(options.minPriority !== undefined ? { minPriority: options.minPriority } : {}), ...(options.jobIds !== undefined ? { jobIds: options.jobIds } : {}) });
      if (!claimed) return null;
      const payload = /** @type {any} */ (claimed).payload;
      try {
        if (!payload?.recipe) throw new ServiceError("internal", "work item has no recipe");
        const provider = providerFor(claimed.provider);
        const meta = await provider.resolve({ provider: claimed.provider, mapId: claimed.mapId });
        if (meta.archiveDigest !== claimed.inputDigest) {
          throw new ServiceError("input_stale", "the source changed after this request was queued");
        }
        const ref = { provider: meta.ref.provider, mapId: meta.ref.mapId };
        await assertNotTakenDown(ref);
        const recipe = payload.recipe;
        const intermediate = claimed.intermediateKey;
        const cfp = converterFingerprint(converter);
        const key = chartKey(intermediate, cfp);
        const result = await runClaimed(claimed, { recipe, ref, meta, intermediate, key, cfp, provider, leaseMs });
        return { jobId: claimed.id, ok: true, record: result.record };
      } catch (error) {
        await queue.fail(claimed.id, /** @type {string} */ (claimed.leaseId), error instanceof Error ? error.message : String(error)).catch(() => {});
        return { jobId: claimed.id, ok: false, code: error instanceof ServiceError ? error.code : "generation_failed" };
      }
    },

    /**
     * @param {string} jobId
     * @returns {Promise<null | {jobId: string, state: string, attempts: number, error: string | null, chartKey: string | null, record: any}>}
     */
    async jobStatus(jobId) {
      const item = await queue.get(jobId);
      if (!item) return null;
      const chartKeyValue = /** @type {any} */ (item).payload?.chartKey ?? null;
      const record = item.state === "done" && chartKeyValue ? await catalog.getChart(chartKeyValue) : null;
      return { jobId: item.id, state: item.state, attempts: item.attempts, error: item.lastError, chartKey: chartKeyValue, record };
    },

    /**
     * Remove every cached chart for a map, across all version tiers, and tombstone it
     * so it is never regenerated. Needs a takedown store.
     * @param {{provider: string, mapId: string}} ref
     * @param {{actor: string, reason: string}} by
     */
    async takedown(ref, by) {
      if (!takedowns) throw new ServiceError("internal", "takedown store is not configured");
      ref = earlyRef(ref);
      const records = await catalog.listByMap(ref.provider, ref.mapId);
      // Block every reader and worker before removing bytes (including lazy ingestion).
      await takedowns.put(
        { provider: ref.provider, mapId: ref.mapId, reason: by.reason, actor: by.actor, createdAt: new Date().toISOString() },
        { removedCharts: records.map((r) => r.chartKey) },
      );
      for (const record of records) {
        await blobs.delete(record.packageBlobKey);
        if (record.audioBlobKey) await blobs.delete(record.audioBlobKey);
        if (record.rawChartsKey) await blobs.delete(record.rawChartsKey);
        await catalog.deleteChart(record.chartKey);
      }
      // Include unindexed audio from an interrupted generation or first-use migration.
      for (const blob of await blobs.list(`song-audio/${ref.provider}/${encodeURIComponent(ref.mapId)}/`)) await blobs.delete(blob.key);
      return { removed: records.length };
    },

    /** @param {{provider: string, mapId: string}} ref */
    async isTakenDown(ref) { return Boolean(takedowns && await takedowns.get(ref.provider, ref.mapId)); },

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
      const key = await ensureStoredAudio(record);
      if (!key || (record.audioExpiresAt && Date.parse(record.audioExpiresAt) <= now)) return null;
      return blobs.get(key);
    },

    /** A private signed URL avoids sending full songs through Lambda's response limit. */
    deliveredAudioKey: ensureStoredAudio,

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
      await assertNotTakenDown(record);
      const bytes = await blobs.get(record.packageBlobKey);
      if (!bytes) return null;
      const plain = record.packageBlobKey.endsWith(".gz") ? new Uint8Array(gunzipSync(bytes)) : bytes;
      if (record.provider !== "beatsaver") return plain;
      if (sharedSongAudio) await ensureStoredAudio(record);
      const bundle = JSON.parse(new TextDecoder().decode(plain));
      bundle.audioManifest.source.serverDelivered = sharedSongAudio;
      return new TextEncoder().encode(JSON.stringify(bundle));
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