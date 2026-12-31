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
import { alignMusicalAnalysis } from "./musical-analysis.js";
import { annotateScorePackage, attachScores, cachedScores, scoreOnPlay } from "./score-package.js";
import { createBeatSaverSourceDelivery } from "./source-audio-delivery.js";
import { compatibleCandidates, isProducerPinned, recipeForStoredGeneration } from "../domain/ready-chart.js";
import { gzipSync, gunzipSync } from "node:zlib";
import { storedOriginals } from './stored-original.js';
import { ensureSongCovers } from './song-covers.js';
import { trimPastAudio } from "../domain/chart-sanity.js";
import { radioDuration } from "../domain/radio-ready.js";
import { unzipSync, zipSync } from "fflate";
import { MANIFEST_ENTRY } from "../client/assemble.js";
import { readFile, rm, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { RESTART_SETTING, restartLimit } from "../domain/restart-limit.js";
import { failureRetryable } from "../domain/job-failure.js";
import { ServiceError } from "../domain/errors.js";
import { resolveVersion, assertGenerationAllowed } from "../domain/versions.js";

/** Server-delivered audio is kept at most 24 hours (Derrick, 2026-11-29). */
export const AUDIO_RETENTION_MS = 24 * 60 * 60 * 1000;
import {
  bsIntermediateKey,
  legacyBsIntermediateKey,
  chartKey,
  converterFingerprint,
  recipeConverterFingerprint,
  generatorFingerprint,
  normalizeRecipe,
  checkFreshness,
} from "../domain/identity.js";

function radioMetadata(provider, recipe, bundle) {
  return provider === "beatsaver" && !recipe?.musicalVariants
    ? { radioDurationSeconds: radioDuration(bundle) }
    : {};
}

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
 * @property {(bundle:any, selection:any)=>Promise<void>} [annotateMusicalVariants] Defaults to the real normal baker; injected for focused pipeline tests.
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
  const annotate = deps.annotateMusicalVariants ?? annotateScorePackage;
  const sourceAudio = createBeatSaverSourceDelivery({ blobs, catalog, providers });
  const isSelected = recipe => recipe?.musicalVariants?.profile === "selected-v1";
  let selectedConversionTail = Promise.resolve();
  let selectedEnqueueTail = Promise.resolve();
  function selectedMetadata(bundle, recipe) {
    if (!isSelected(recipe)) return {};
    const selection = recipe.musicalVariants, annotations = bundle.musicalVariants;
    const availability = {}, unavailable = [];
    if (selection.knees) {
      availability.kneeStrikesAvailable = Boolean(annotations?.kneePlans?.length && annotations.kneePlans.every(plan => plan.cues.length >= 3));
      if (!availability.kneeStrikesAvailable) unavailable.push("knee strikes");
    }
    if (selection.mode === "mixed") {
      availability.modeSwitchesAvailable = (annotations?.plans?.find(plan => plan.variant === "mixed")?.transitions?.length ?? 0) >= 1;
      if (!availability.modeSwitchesAvailable) unavailable.push("mode switches");
    }
    if (selection.lane !== "off") {
      availability.laneChangesAvailable = Boolean(annotations?.plans?.find(plan => plan.variant === "lane-turns")?.transitions?.length);
      if (!availability.laneChangesAvailable) unavailable.push("lane changes");
    }
    return { selectedMusicalProfile: selection, ...availability,
      ...(unavailable.length ? { message: `Song is too short for ${unavailable.join(", ")}` } : {}) };
  }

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
          audio = await provider.audio({ provider: ref.provider, mapId: ref.mapId }, meta);
          if (ref.provider === 'beatsaver') {
            if (!meta.sourceVersionHash) throw new ServiceError('provider_payload', 'Missing BeatSaver version for cover conversion');
            if (audio.sha256 !== meta.archiveDigest) throw new ServiceError('generation_failed', 'BeatSaver archive changed before cover conversion');
            await ensureSongCovers(blobs, ref.mapId, meta.sourceVersionHash, audio.path);
          }

          // The provider hands back an archive; bsgen needs a decodable audio file.
          const { extractAudio } = await import("./extract-audio.js");
          const audioPath = audio.kind === "audio" ? audio.path : await extractAudio(audio.path, runDir);

          // Analyze the original source before bsgen can pad or normalize it.
          // Legacy queued recipes remain unannotated, under their historical keys.
          let originalAnalysis = null;
          if (recipe.musicalAnalysisVersion != null) {
            if (!compute.analyzeAudio) throw new Error("compute runner lacks original musical analysis support");
            originalAnalysis = await compute.analyzeAudio({ audioPath, outDir: runDir });
          }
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
          const musicalAnalysis = recipe.musicalAnalysisVersion != null ? alignMusicalAnalysis(originalAnalysis, edits) : null;
          const { chartsZip } = await stripSong(generated.packagePath, runDir, async (songFilename) => {
            const manifest = await buildManifest({
              ref,
              archiveSha256: meta.archiveDigest,
              sourceEntry: audio.entry ?? audioPath,
              sourceVersionHash: meta.sourceVersionHash,
              sourceDownloadUrl: meta.sourceDownloadUrl,
              sourceAudioPath: audioPath,
              songFilename,
              edits,
              serverDelivered: Boolean(audio?.deliverAudio),
            });
            if (musicalAnalysis) manifest.musicalAnalysis = musicalAnalysis;
            return { [MANIFEST_ENTRY]: JSON.stringify(manifest, null, 2) };
          }, { stripMedia: ref.provider === "beatsaver" });
          // Raw bsgen charts are kept so a converter change re-runs conversion only.
          const rawKey = `raw/${intermediate}.zip`;
          await blobs.put(rawKey, chartsZip);

          // Keep the historical generated-chart source stamp for native identity.
          // It is NOT the Published provider version: the audio manifest/catalog carry
          // that separately verified real40hex association.
          // Convert on the server; the client renders/attaches the described song.
          const converted = await convertGeneratedPackage(new Uint8Array(await readFile(generated.packagePath)), {
            provider: ref.provider, mapId: ref.mapId, sourceVersionHash: meta.archiveDigest.slice(0, 40), title: meta.title !== "unknown" ? meta.title : undefined, converterVersion: converter.converterVersion,
          });
          const manifestJson = JSON.parse(new TextDecoder().decode(unzipSync(chartsZip)[MANIFEST_ENTRY]));
          const { audioContentHash: _bsgenSongHash, ...convertedCharts } = converted;
          const bundle = { ...convertedCharts, audioManifest: manifestJson, rawChartsKey: rawKey };
          // Small overshoots past the audio end are trimmed; anything still wrong is refused
          // (the song could never finish, or a difficulty would be empty).
          const sane = trimPastAudio(bundle);
          if (!sane.ok) throw new ServiceError("generation_failed", `chart failed sanity: ${sane.problems.slice(0, 2).join("; ")}`);
          await annotate(bundle, recipe.musicalVariants);
          const packageKey = `converted/${key}.json.gz`;
          const stored = await blobs.put(packageKey, new Uint8Array(gzipSync(Buffer.from(JSON.stringify(bundle)), { level: 9 })));

          // BeatSaver uses verified source instructions, never a hosted audio copy.
          let delivered = {};
          if (ref.provider !== "beatsaver" && audio.deliverAudio && /** @type {any} */ (audio).keepCopy !== false) {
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
            ...sourceFields(meta),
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
            recipe: { ...recipe },
            converterVersion: converter.converterVersion,
            modes: recipe.modes,
            stars: recipe.stars,
            ...radioMetadata(ref.provider, recipe, bundle),
            ...selectedMetadata(bundle, recipe),
            ...delivered,
          };
          // Keep the accepted raw/conversion reusable even if audio delivery fails;
          // a retry must not launch the model again just to repair an audio cache.
          await catalog.putChart(record);
          const ready = await sourceAudio.ensure(record, bundle);
          await queue.complete(claimed.id, leaseId);
          return { skipped: false, record: ready };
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

  // Dynamo reads exact index spellings. Query only bounded known aliases; a
  // controlled mapRef backfill supplies arbitrary historical mixed-case coverage.
  async function catalogForMap(rawRef) {
    const ref = earlyRef(rawRef);
    const ids = ref.provider === "beatsaver"
      ? [...new Set([ref.mapId, rawRef.mapId, ref.mapId.toUpperCase()])] : [ref.mapId];
    const pages = await Promise.all(ids.map((mapId) => catalog.listByMap(ref.provider, mapId)));
    const records = new Map();
    for (const record of pages.flat()) if (!records.has(record.chartKey)) records.set(record.chartKey, record);
    return [...records.values()];
  }

  /**
   * Resolve identity and check caches. Shared by inline and queued paths.
   * @param {{provider: string, mapId: string}} rawRef
   * @param {Partial<import("../domain/identity.js").Recipe>} recipeInput
   * @param {"cold" | "backfill"} purpose
   */
  async function prepare(rawRef, recipeInput, purpose) {
    const recipe = safeRecipe(applyVersion(recipeInput, purpose));
    await assertNotTakenDown(earlyRef(rawRef));
    const provider = providerFor(rawRef.provider);
    // Existing verified associations are ZIP digests, not published version hashes.
    const candidates = rawRef.provider === "beatsaver" ? await catalogForMap(rawRef) : [];
    const meta = await provider.resolve({ provider: rawRef.provider, mapId: rawRef.mapId }, { knownArchives: candidates });
    const ref = { provider: meta.ref.provider, mapId: meta.ref.mapId };
    await assertNotTakenDown(ref);
    const intermediate = bsIntermediateKey(recipe, ref, meta.archiveDigest);
    const cfp = recipeConverterFingerprint(converter, recipe);
    const key = chartKey(intermediate, cfp);
    const baseRecipe = isSelected(recipe) ? normalizeRecipe({ ...recipe, musicalVariants: undefined }) : recipe;
    const baseCfp = converterFingerprint(converter), baseKey = chartKey(intermediate, baseCfp);
    return { recipe, provider, meta, ref, rawRef, candidates, pinned: isProducerPinned(recipeInput), intermediate, cfp, key, baseRecipe, baseCfp, baseKey };
  }

  function sourceFields(meta) {
    const { sourceVersionHash, sourceDownloadUrl, sourceVersionVerifiedAt } = meta;
    return sourceVersionHash && sourceDownloadUrl && sourceVersionVerifiedAt
      ? { sourceVersionHash, sourceDownloadUrl, sourceVersionVerifiedAt } : {};
  }

  async function deliver(record, p) {
    if (!checkFreshness({ storedDigest: record.inputDigest, currentDigest: p.meta.archiveDigest }).valid) {
      throw new ServiceError("input_stale", "the map changed since these charts were generated", { mapId: p.ref.mapId, storedDigest: record.inputDigest, currentDigest: p.meta.archiveDigest });
    }
    if (p.readOnly) return record;
    const association = sourceFields(p.meta);
    if (record.provider === "beatsaver" && association.sourceVersionHash && catalog.associateSourceVersion &&
        !Object.entries(association).every(([key, value]) => record[key] === value)) {
      record = await catalog.associateSourceVersion(record.chartKey, { inputDigest: record.inputDigest, ...association }) ?? record;
    }
    return sourceAudio.ensure(record);
  }

  /** Exact current hit first, then compatible READY output, then CPU-only raw reuse. */
  async function cachedOrReconverted(p, { convert = true } = {}) {
    const cached = await catalog.getChart(p.key);
    if (cached) return { skipped: true, record: await deliver(cached, p) };
    const ready = compatibleCandidates(p.candidates, p, converter)[0];
    if (ready) return { skipped: true, record: await deliver(ready.record, p) };
    if (!convert) return null; // GET never creates a converted chart.
    const sibling = (await catalog.listByIntermediate(p.intermediate)).find((r) => r.rawChartsKey);
    if (sibling) return { skipped: false, reconverted: true, record: await deliver(isSelected(p.recipe)
      ? await deriveSelected(sibling, p.key, p.cfp, p.recipe)
      : await reconvert(sibling, p.key, p.cfp, p.recipe), p) };
    const reusable = compatibleCandidates(p.candidates, p, converter, { raw: true })[0];
    if (!reusable) return null;
    const effective = recipeForStoredGeneration(p.recipe, reusable.recipe);
    const cfp = recipeConverterFingerprint(converter, effective);
    const key = chartKey(reusable.record.intermediateKey, cfp);
    const existing = await catalog.getChart(key);
    const record = existing ?? (isSelected(effective)
      ? await deriveSelected(reusable.record, key, cfp, effective)
      : await reconvert(reusable.record, key, cfp, effective));
    return { skipped: false, reconverted: !existing, record: await deliver(record, p) };
  }

  async function findActiveWork(p) {
    const recipes = [p.baseRecipe];
    // An ordinary request can wait for the analyzed unattended base instead of
    // starting a second model run. Explicit producer pins remain exact.
    if (p.ref.provider === "beatsaver" && !p.pinned && !p.recipe.musicalVariants && p.recipe.musicalAnalysisVersion == null) {
      recipes.push(normalizeRecipe({ ...p.baseRecipe, musicalAnalysisVersion: "1.0.0" }));
    }
    const ids = p.ref.provider === "beatsaver" && /^[0-9a-f]+$/i.test(p.ref.mapId)
      ? [...new Set([p.ref.mapId, p.rawRef.mapId, p.ref.mapId.toUpperCase()])] : [p.ref.mapId];
    const keys = new Set([p.intermediate]);
    for (const recipe of recipes) {
      keys.add(bsIntermediateKey(recipe, p.ref, p.meta.archiveDigest));
      for (const mapId of ids) keys.add(legacyBsIntermediateKey(recipe, { ...p.ref, mapId }, p.meta.archiveDigest));
    }
    // Bounded exact-key probes only. Never scan the live queue for aliases.
    for (const key of keys) {
      const item = await queue.findByKey(key);
      if (item && ["queued", "leased"].includes(item.state)) return item;
    }
    return null;
  }

  /** @param {Awaited<ReturnType<typeof prepare>>} p @param {number} priority @param {string} purpose */
  function enqueueFor(p, priority, purpose) {
    const enqueue = async (known = null) => {
      const live = known ?? await findActiveWork(p);
      const item = live ? await queue.joinLive(live, priority) : await queue.enqueue({
        intermediateKey: p.intermediate, provider: p.ref.provider, mapId: p.ref.mapId, inputDigest: p.meta.archiveDigest, priority,
        payload: { recipe: p.baseRecipe, chartKey: isSelected(p.recipe) ? p.baseKey : p.key, purpose },
        // Only the queue knows when a finished row would be restarted.
        ...(purpose === "backfill" ? {} : { restartLimit: async () => restartLimit((await deps.settings?.all())?.[RESTART_SETTING]) }),
      }).catch((e) => {
        if (e?.code !== "restart_limited") throw e;
        const retry = e.retryAt === null ? {} : { retryAt: new Date(e.retryAt).toISOString(), retryAfterSeconds: Math.max(1, Math.ceil((e.retryAt - Date.now()) / 1000)) };
        throw new ServiceError("restart_limited", e.message, { jobId: e.jobId, ...retry });
      });
      if (!item) throw new ServiceError("compute_unavailable", "work disappeared during join");
      if (item.state === "failed") throw new ServiceError("generation_failed", "generation failed during join");
      if (item.state === "done") {
        const base = await catalog.getChart(item.payload?.chartKey ?? p.baseKey);
        if (!base) throw new ServiceError("compute_unavailable", "completed chart unavailable");
        await assertNotTakenDown(base);
        const record = isSelected(p.recipe)
          ? await deriveSelected(base, chartKey(item.intermediateKey, p.cfp), p.cfp, normalizeRecipe({ ...item.payload.recipe, musicalVariants: p.recipe.musicalVariants }))
          : base;
        return { state: "done", record: await sourceAudio.ensure(record), joinedExisting: true };
      }
      return { ...item, joinedExisting: Boolean(live) };
    };
    if (!isSelected(p.recipe)) return enqueue();
    const pending = selectedEnqueueTail.then(async () => {
      const before = await findActiveWork(p);
      if (before) return { ...await enqueue(before), selectedFresh: false };
      // A completed base published during the first lookup must not be requeued.
      if (p.ref.provider === "beatsaver") p.candidates = await catalogForMap(p.rawRef);
      const ready = await cachedOrReconverted(p);
      if (ready) return { state: "done", record: ready.record, selectedFresh: false };
      const item = await enqueue();
      return { ...item, selectedFresh: !item.joinedExisting };
    });
    selectedEnqueueTail = pending.then(() => undefined, () => undefined);
    return pending;
  }

  /**
   * @param {import("../seams/contracts.js").ArtifactRecord} sibling
   * @param {string} key
   * @param {string} cfp
   */
  // Reuse existing CPU conversion; serialize local catalog writes and recheck hits.
  function deriveSelected(sibling, key, cfp, recipe) {
    const pending = selectedConversionTail.then(async () => {
      const cached = await catalog.getChart(key);
      return cached ? sourceAudio.ensure(cached) : reconvert(sibling, key, cfp, recipe);
    });
    selectedConversionTail = pending.then(() => undefined, () => undefined);
    return pending;
  }

  async function reconvert(sibling, key, cfp, requestedRecipe = sibling.recipe) {
    const raw = await blobs.get(/** @type {string} */ (sibling.rawChartsKey));
    if (!raw) throw new ServiceError("internal", "raw charts are missing for a stored generation");
    const prior = await fetchBundle(sibling);
    // In memory (no zip/unzip binaries): this path runs inside the API on AWS Lambda.
    // The converter never reads audio, but intake requires the declared song file to
    // exist; a placeholder gives byte-identical packages (verified 2026-11-29).
    const entries = unzipSync(raw);
    // Legacy server-final delivery may have zero edits; planning always uses the
    // immutable raw manifest so source edits/aligned analysis are never lost or shifted.
    const sourceManifest = JSON.parse(new TextDecoder().decode(entries[MANIFEST_ENTRY]));
    delete entries[MANIFEST_ENTRY];
    entries[prior.songFilename] = new TextEncoder().encode("placeholder");
    const converted = await convertGeneratedPackage(zipSync(entries), {
      provider: sibling.provider, mapId: sibling.mapId, sourceVersionHash: sibling.inputDigest.slice(0, 40),
      converterVersion: converter.converterVersion, chartsOnly: sibling.provider === "beatsaver",
    });
    const { audioContentHash: _placeholder, ...convertedCharts } = converted;
    const bundle = { ...convertedCharts, audioManifest: sourceManifest, rawChartsKey: sibling.rawChartsKey };
    // Small overshoots past the audio end are trimmed; anything still wrong is refused
    // (the song could never finish, or a difficulty would be empty).
    const sane = trimPastAudio(bundle);
    if (!sane.ok) throw new ServiceError("generation_failed", `chart failed sanity: ${sane.problems.slice(0, 2).join("; ")}`);
    if (isSelected(requestedRecipe) && sourceManifest?.musicalAnalysis?.algorithmVersion !== "1.0.0") throw new ServiceError("generation_failed", "selected-v1 requires an analyzed raw base; no automatic backfill");
    await annotate(bundle, requestedRecipe?.musicalVariants);
    const packageKey = `converted/${key}.json.gz`;
    const stored = await blobs.put(packageKey, new Uint8Array(gzipSync(Buffer.from(JSON.stringify(bundle)), { level: 9 })));
    const inherited = { ...sibling };
    delete inherited.selectedMusicalProfile;
    delete inherited.laneChangesAvailable;
    delete inherited.kneeStrikesAvailable;
    delete inherited.modeSwitchesAvailable;
    delete inherited.message;
    delete inherited.radioDurationSeconds;
    const record = {
      ...radioMetadata(sibling.provider, requestedRecipe, bundle),
      ...inherited, chartKey: key, converterFingerprint: cfp, converterVersion: converter.converterVersion, packageBlobKey: packageKey, manifestBlobKey: packageKey,
      packageSha256: stored.sha256, difficulties: converted.packages.map((p) => p.difficulty), createdAt: new Date().toISOString(),
      recipe: { ...requestedRecipe }, ...selectedMetadata(bundle, requestedRecipe),
    };
    await catalog.putChart(record);
    return sourceAudio.ensure(record, bundle);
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
    const normalized = earlyRef(ref);
    const stone = takedowns ? await takedowns.get(normalized.provider, normalized.mapId) : null;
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

  // Search must never enter lookup: even a cache hit can recover audio.
  const readiness = new Map();
  const originals = storedOriginals(blobs);
  const scoresOnPlay = scoreOnPlay({ blobs, catalog, ...(deps.scoreOnPlay ?? {}) });
  return {
    storedOriginalPackage: originals.package,
    /** @param {string} file */
    playlistCover: file => blobs.get(`playlist-covers/${file}`),
    /** @param {string} stem */
    async hasSongCover128(stem) {
      return blobs.has(`playlist-covers/${stem}.128.ktx2`);
    },
    /** @param {string} stem */
    async hasSongCovers(stem) {
      const present = await Promise.all(['256.png', '256.ktx2', '512.ktx2'].map(suffix =>
        blobs.has(`playlist-covers/${stem}.${suffix}`)));
      return present.every(Boolean);
    },
    /** @param {string} mapId @param {string} sourceVersionHash */
    async storedBeatSaverChart(mapId, sourceVersionHash) {
      if (takedowns && await takedowns.get('beatsaver', mapId)) return { ready: false, beatsaverDifficulties: [] };
      const beatsaverDifficulties = await originals.difficulties(mapId, sourceVersionHash);
      const key = `${mapId}:${sourceVersionHash}`;
      const cached = readiness.get(key);
      if (cached && cached.until > Date.now()) return { ready: cached.ready, beatsaverDifficulties };
      const rows = await catalog.listByMap('beatsaver', mapId);
      let ready = false;
      for (const row of rows) {
        if (row.provider !== 'beatsaver' || row.mapId !== mapId ||
            row.sourceVersionHash?.toLowerCase() !== sourceVersionHash ||
            !row.packageBlobKey || !row.difficulties?.length || row.recipe?.musicalVariants) continue;
        if (await blobs.has(row.packageBlobKey)) { ready = true; break; }
      }
      if (readiness.size >= 1024) readiness.delete(readiness.keys().next().value);
      readiness.set(key, { ready, until: Date.now() + 30000 });
      return { ready, beatsaverDifficulties };
    },
    /**
     * Cheap cache lookup. Returns the artifact if a valid one exists.
     * @param {{provider: string, mapId: string}} rawRef
     * @param {Partial<import("../domain/identity.js").Recipe>} recipeInput
     * @param {{readOnly?:boolean}} [options]
     */
    async lookup(rawRef, recipeInput, { readOnly = false } = {}) {
      const p = await prepare(rawRef, recipeInput, "lookup");
      if (p.ref.provider === 'beatsaver' && Object.keys(recipeInput).length === 0) {
        const intermediate = bsIntermediateKey({ ...p.recipe, musicalAnalysisVersion: '1.0.0' }, p.ref, p.meta.archiveDigest);
        const analyzed = await catalog.getChart(chartKey(intermediate, p.cfp));
        if (analyzed) return { hit: true, record: await deliver(analyzed, { ...p, readOnly }) };
      }
      const hit = await cachedOrReconverted({ ...p, readOnly }, { convert: false });
      return hit ? { hit: true, record: hit.record } : { hit: false, reason: "miss" };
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
        const done = item.record ?? await catalog.getChart(p.key);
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
      // A joined analyzed/legacy-case job owns its actual generation identity.
      const workRecipe = claimed.payload?.recipe ?? p.baseRecipe;
      const workCfp = recipeConverterFingerprint(converter, workRecipe);
      const workKey = chartKey(claimed.intermediateKey, workCfp);
      const base = await runClaimed(claimed, { ...p, recipe: workRecipe, intermediate: claimed.intermediateKey, key: workKey, cfp: workCfp, leaseMs });
      if (!isSelected(p.recipe)) return base;
      const selectedRecipe = normalizeRecipe({ ...workRecipe, musicalVariants: p.recipe.musicalVariants });
      return { skipped: false, record: await deriveSelected(base.record, chartKey(claimed.intermediateKey, p.cfp), p.cfp, selectedRecipe) };
    },

    /**
     * Queued path: cache hit returns at once; otherwise enqueue and return the job.
     * A worker (`processNext`) does the generation.
     * @param {{provider: string, mapId: string}} rawRef
     * @param {Partial<import("../domain/identity.js").Recipe>} recipeInput
     * @param {{priority?: number, purpose?: "cold" | "backfill"}} [options]
     * @returns {Promise<{state: "done", record: any} | {state: "queued" | "leased" | "failed", jobId: string, chartKey: string, fresh: boolean, item: any}>}
     */
    async submit(rawRef, recipeInput, options = {}) {
      const p = await prepare(rawRef, recipeInput, options.purpose ?? "cold");
      const hit = await cachedOrReconverted(p);
      if (hit) return { state: "done", record: hit.record };
      const before = await findActiveWork(p);
      const item = await enqueueFor(p, options.priority ?? 1, options.purpose ?? "cold");
      if (item.state === "done") {
        const done = item.record ?? await catalog.getChart(p.key);
        if (done) return { state: "done", record: done };
      }
      // fresh: this call created or re-queued the work, rather than joining live work.
      const fresh = isSelected(p.recipe) ? item.selectedFresh : !before && !item.joinedExisting;
      const pendingKey = isSelected(p.recipe) ? chartKey(item.intermediateKey, p.cfp) : item.payload?.chartKey ?? p.key;
      return { state: /** @type {any} */ (item.state), jobId: item.id, chartKey: pendingKey, fresh, item };
    },

    /**
     * Worker step: claim the highest-priority item and run it. Returns null when the
     * queue is empty. Errors are recorded on the item, not thrown.
     * @param {{leaseMs?: number, minPriority?: number}} [options]
     */
    async processNext(options = {}) {
      const leaseMs = options.leaseMs ?? 900_000;
      // minPriority lets paid GPUs skip backfill (priority 0), which only home GPUs run.
      const filters = Object.fromEntries(["minPriority", "maxPriority", "provider", "purpose"].filter(k => options[k] !== undefined).map(k => [k, options[k]]));
      const claimed = await queue.claim({ leaseMs, ...filters });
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

    /** Operator reset of a job's restart count; it does not start the job. @param {string} jobId */
    async resetRestarts(jobId) {
      const item = await queue.resetRestarts(jobId);
      return item && { jobId: item.id, state: item.state };
    },

    /**
     * @param {string} jobId
     * @returns {Promise<null | {jobId: string, state: string, attempts: number, error: string | null, code: string | null, retryable: boolean | null, chartKey: string | null, record: any, item: any}>}
     */
    async jobStatus(jobId, recipeInput = {}) {
      const item = await queue.get(jobId);
      if (!item) return null;
      const payload = /** @type {any} */ (item).payload;
      let chartKeyValue = payload?.chartKey ?? null;
      let record = item.state === "done" && chartKeyValue ? await catalog.getChart(chartKeyValue) : null;
      if (recipeInput.musicalVariants !== undefined) {
        const requested = normalizeRecipe({ ...payload?.recipe, ...recipeInput });
        if (!isSelected(requested) || generatorFingerprint(requested) !== generatorFingerprint(payload.recipe)) throw new ServiceError("invalid_request", "poll selection does not match this analyzed base job");
        const cfp = recipeConverterFingerprint(converter, requested);
        chartKeyValue = chartKey(item.intermediateKey, cfp);
        if (record) {
          await assertNotTakenDown(record);
          record = await deriveSelected(record, chartKeyValue, cfp, requested);
        }
      }
      if (record) record = await sourceAudio.ensure(record);
      const code = item.state === "failed" ? item.lastErrorCode ?? null : null;
      return { jobId: item.id, state: item.state, attempts: item.attempts, error: item.lastError, code,
        retryable: item.state === "failed" ? failureRetryable(code) : null, chartKey: chartKeyValue, record, item };
    },

    /**
     * Remove every cached chart for a map, across all version tiers, and tombstone it
     * so it is never regenerated. Needs a takedown store.
     * @param {{provider: string, mapId: string}} ref
     * @param {{actor: string, reason: string, retain?: boolean}} by
     */
    async takedown(ref, by) {
      if (!takedowns) throw new ServiceError("internal", "takedown store is not configured");
      const rawRef = ref;
      ref = earlyRef(ref);
      const records = await catalogForMap(rawRef);
      // Block reads/generation before touching content. DMCA retains the exact cached
      // records and bytes; ordinary operator takedowns still delete them.
      const existing = await takedowns.get(ref.provider, ref.mapId);
      if (!existing || !by.retain) await takedowns.put(
        { provider: ref.provider, mapId: ref.mapId, reason: by.reason, actor: by.actor, createdAt: new Date().toISOString() },
        { removedCharts: records.map((r) => r.chartKey), retained: by.retain === true },
      );
      if (!by.retain) for (const record of records) {
        await blobs.delete(record.packageBlobKey);
        // Final delivery publishes immutable versions; remove superseded versions
        // too. The DMCA retain branch above intentionally never enters this loop.
        for (const blob of await blobs.list(`converted/${record.chartKey}.`)) await blobs.delete(blob.key);
        if (record.audioBlobKey) await blobs.delete(record.audioBlobKey);
        for (const blob of await blobs.list(`transient-audio/${record.chartKey}/`)) await blobs.delete(blob.key);
        if (record.rawChartsKey) await blobs.delete(record.rawChartsKey);
        await catalog.deleteChart(record.chartKey);
      }
      return { removed: records.length };
    },

    /** @param {{provider: string, mapId: string}} ref */
    async isTakenDown(ref) { return Boolean(takedowns && await takedowns.get(ref.provider, ref.mapId)); },

    /**
     * Lift a tombstone. Retained records become accessible byte-for-byte; deleted
     * records regenerate on the next request. Caller must resolve all active holds.
     * @param {{provider: string, mapId: string}} ref
     * @param {{actor: string, reason: string}} by
     */
    async restore(ref, by) {
      if (!takedowns) throw new ServiceError("internal", "takedown store is not configured");
      ref = earlyRef(ref);
      return { lifted: await takedowns.lift(ref.provider, ref.mapId, by.actor, by.reason) };
    },

    /**
     * Server-delivered audio for a record, if it has not expired.
     * @param {import("../seams/contracts.js").ArtifactRecord} record
     * @returns {Promise<Uint8Array | null>}
     */
    async fetchDeliveredAudio(record, now = Date.now()) {
      await assertNotTakenDown(record);
      if (record.provider === "beatsaver") return null;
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
        const key = ref.key.slice("transient-audio/".length).split("/")[0];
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
    async fetchPackage(record, { readOnly = false } = {}) {
      await assertNotTakenDown(record);
      if (!readOnly) record = await sourceAudio.ensure(record);
      const bytes = await blobs.get(record.packageBlobKey);
      if (!bytes) return null;
      const plain = record.packageBlobKey.endsWith(".gz") ? new Uint8Array(gunzipSync(bytes)) : bytes;
      if (!record.packageSha256 || sha256Hex(bytes) !== record.packageSha256) return plain;
      const selection = record.selectedMusicalProfile ?? record.recipe?.musicalVariants;
      let scores = await cachedScores(blobs, record.packageSha256, selection, record.basePackageSha256);
      let bundle;
      if (!scores && !readOnly && catalog) {
        const computed = await scoresOnPlay(record, () => JSON.parse(Buffer.from(plain).toString()), selection);
        if (computed) ({ scores, bundle } = computed);
      }
      if (!scores) return plain;
      bundle ??= JSON.parse(Buffer.from(plain).toString());
      attachScores(bundle, scores);
      return Buffer.from(JSON.stringify(bundle));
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

/** @param {string | Uint8Array} text */
export function sha256Hex(text) {
  return createHash("sha256").update(text).digest("hex");
}