// @ts-check
// Vendor seams.
//
// The service never imports an AWS SDK. It talks to these four interfaces. An
// `aerobeat-vendor-aws` package supplies concrete implementations; the local
// implementations in ../local/ supply the same contract for laptops and tests.
//
// That gives two things at once: a portable product, and a local implementation
// that acts as the contract test the AWS adapter must satisfy.
//
// Judgement that matters here: the seams are shaped by the product's needs, not by
// AWS's. No seam takes an ARN, a region, or a partition key. If a seam starts to
// look like thin AWS types, the projection is wrong.

/**
 * @typedef {object} BlobRef
 * @property {string} key
 * @property {number} bytes
 * @property {string} sha256
 */

/**
 * Content-addressed object storage.
 * @typedef {object} BlobStore
 * @property {(key: string) => Promise<Uint8Array | null>} get
 * @property {(key: string, body: Uint8Array) => Promise<BlobRef>} put
 * @property {(key: string) => Promise<boolean>} has
 * @property {(prefix: string) => Promise<BlobRef[]>} list
 * @property {(key: string) => Promise<void>} delete   Takedown only. A CDN purge belongs in the AWS adapter.
 */

/**
 * @typedef {object} ArtifactRecord
 * @property {string} chartKey
 * @property {string} intermediateKey
 * @property {string} provider
 * @property {string} mapId
 * @property {string} inputDigest      Digest of the provider archive used.
 * @property {string} [sourceVersionHash] Published provider version; NOT the archive SHA256.
 * @property {string} [sourceDownloadUrl]
 * @property {string} [sourceVersionVerifiedAt] Last full-archive verification, never renewed by a metadata-only hit.
 * @property {string} generatorFingerprint
 * @property {string} converterFingerprint
 * @property {string} packageBlobKey   Charts-only zip with aerobeat-generation.json. No song.
 * @property {string} packageSha256
 * @property {string} manifestBlobKey
 * @property {string} createdAt        ISO 8601
 * @property {Record<string, unknown>} [recipe]  Full generation recipe (seed, weights, format, stars...).
 * @property {string} [converterVersion]
 * @property {string} [rawChartsKey]    Raw bsgen charts (no song), for converter-only re-runs.
 * @property {string[]} [difficulties]   Converted difficulties in the bundle.
 * @property {Array<{difficulty: string, sourceDifficultyPath: string, droppedNotes: number, charts: Array<{chartId: string, mode: string, droppedNotes: number}>}>} [flowChainFilter] Source notes removed before conversion, per difficulty and bound derived chart (not native Boxing punch counts).
 * @property {string} [audioBlobKey]   Server-delivered audio (final BeatSaver Ogg or existing provider source), transient.
 * @property {string} [audioExpiresAt] ISO 8601; audio is unavailable after this.
 * @property {string} bsgenVersion
 * @property {string[]} modes
 * @property {number[]} stars
 */

/**
 * Durable index of generated artifacts. This is the "map database".
 * @typedef {object} CatalogStore
 * @property {(chartKey: string) => Promise<ArtifactRecord | null>} getChart
 * @property {(record: ArtifactRecord) => Promise<void>} putChart
 * @property {(intermediateKey: string) => Promise<ArtifactRecord[]>} listByIntermediate
 * @property {(provider: string, mapId: string) => Promise<ArtifactRecord[]>} listByMap
 * @property {(chartKey: string, association: {inputDigest: string, sourceVersionHash: string, sourceDownloadUrl: string, sourceVersionVerifiedAt: string}) => Promise<ArtifactRecord | null>} [associateSourceVersion]
 * @property {(chartKey: string) => Promise<void>} deleteChart
 */

/**
 * @typedef {"queued" | "leased" | "done" | "failed"} WorkState
 */

/**
 * @typedef {object} WorkItem
 * @property {string} id
 * @property {string} intermediateKey
 * @property {string} provider
 * @property {string} mapId
 * @property {string} inputDigest
 * @property {number} priority
 * @property {WorkState} state
 * @property {number} attempts
 * @property {string | null} leaseId     Fencing token. A stale worker's writes must be rejected.
 * @property {number} leaseExpiresAt     Epoch milliseconds.
 * @property {string} enqueuedAt         ISO 8601
 * @property {string | null} lastError
 * @property {Record<string, unknown>} [payload]  What the worker needs: recipe, chartKey, purpose.
 * @property {string | null} [lastErrorCode]  Known failure code, if the failure had one.
 * @property {number} [reclaims]       Claims of this run after an expired lease.
 * @property {number[]} [restarts]     When players started this finished job again (epoch ms).
 */

/**
 * Durable work queue with leases. Leases exist because generation takes minutes,
 * so a worker can die mid-run and the item must be recoverable without two workers
 * both publishing a result.
 * @typedef {object} QueueStore
 * @property {(existing: WorkItem, priority: number) => Promise<WorkItem | null>} joinLive Raise priority only; never replace a lease or requeue a terminal row.
 * @property {(item: {intermediateKey: string, provider: string, mapId: string, inputDigest: string, priority: number, restartLimit?: () => Promise<number>}) => Promise<WorkItem>} enqueue With restartLimit, starting a finished row again is counted atomically and can throw restart_limited. Joining live work never counts.
 * @property {(id: string) => Promise<WorkItem | null>} resetRestarts Forget the restart count; does not start the job.
 * @property {(options: {leaseMs?: number, now?: number, minPriority?: number, maxPriority?: number, provider?: string, purpose?: string}) => Promise<WorkItem | null>} claim An expired lease is reclaimed at most MAX_RECLAIMS times per run; after that the job fails as worker_lost.
 * @property {(id: string, leaseId: string) => Promise<void>} complete
 * @property {(id: string, leaseId: string, error: string, code?: string | null) => Promise<void>} fail Stores the code, or clears an older one.
 * @property {(id: string, leaseMs: number, now?: number) => Promise<WorkItem | null>} heartbeat
 * @property {(intermediateKey: string) => Promise<WorkItem | null>} findByKey
 * @property {(id: string) => Promise<WorkItem | null>} get
 * @property {() => Promise<WorkItem[]>} list
 */

/**
 * @typedef {object} GenerationRequest
 * @property {string} audioPath
 * @property {number[]} stars
 * @property {number} seed
 * @property {string} outDir
 * @property {string | null} bpmOverride
 * @property {number} offsetMs
 * @property {string} format
 */

/**
 * @typedef {object} GenerationResult
 * @property {string} packagePath
 * @property {string} [log]          bsgen stdout; carries the audio edits it made
 * @property {number} elapsedMs
 * @property {string} bsgenVersion
 */

/**
 * Runs bsgen. Deliberately narrow: the pipeline decides what to generate, the
 * runner only executes one run. Anything about queueing, retries, or caching
 * belongs above this seam.
 * @typedef {object} ComputeRunner
 * @property {(request: GenerationRequest) => Promise<GenerationResult>} run
 * @property {(request: {audioPath: string, outDir: string}) => Promise<any>} [analyzeAudio] Required for musicalAnalysisVersion 1.0.0; original PCM, zero lead, no inferred beats.
 * @property {() => Promise<{available: boolean, devices: number, reason?: string}>} capacity
 * @property {() => Promise<string>} weightsHash
 */

/**
 * Structural contract checks. Cheap, and they catch the common seam mistake of
 * building a local implementation that quietly diverges from what AWS must supply.
 * @param {Record<string, unknown>} impl
 * @param {string[]} methods
 * @param {string} label
 */
export function assertImplements(impl, methods, label) {
  for (const method of methods) {
    if (typeof impl[method] !== "function") {
      throw new Error(`${label} is missing required method: ${method}`);
    }
  }
}

/** @type {Readonly<Record<string, string[]>>} */
export const SEAM_METHODS = Object.freeze({
  BlobStore: ["get", "put", "has", "list", "delete"],
  CatalogStore: ["getChart", "putChart", "listByIntermediate", "listByMap", "deleteChart"],
  QueueStore: ["enqueue", "claim", "complete", "fail", "heartbeat", "findByKey", "get", "list"],
  ComputeRunner: ["run", "capacity", "weightsHash"],
});

/**
 * @param {Record<string, Record<string, unknown>>} impls
 */
export function assertSeamBundle(impls) {
  for (const [name, methods] of Object.entries(SEAM_METHODS)) {
    const impl = impls[name];
    if (!impl) throw new Error(`seam bundle is missing ${name}`);
    assertImplements(impl, methods, name);
  }
}