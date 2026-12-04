// @ts-check
// Public surface of the AeroBeat generative map service.

export { CODES, ServiceError, toClientError, asInternal } from "./domain/errors.js";
export {
  RECIPE_FIELDS,
  canonicalJson,
  hashValue,
  normalizeRecipe,
  generatorFingerprint,
  converterFingerprint,
  bsIntermediateKey,
  chartKey,
  describeMapRef,
  checkFreshness,
} from "./domain/identity.js";
export {
  TIERS,
  quotaCost,
  admitColdGeneration,
  canReadCache,
  principalFromClaims,
} from "./domain/admission.js";

export { SEAM_METHODS, assertImplements, assertSeamBundle } from "./seams/contracts.js";
export { assertProvider } from "./seams/provider.js";

export { createLocalBlobStore } from "./local/blob-store.js";
export { createLocalCatalogStore } from "./local/catalog-store.js";
export { createLocalQueueStore } from "./local/queue-store.js";
export { createLocalComputeRunner } from "./local/compute-runner.js";

export { createBeatSaverProvider } from "./providers/beatsaver.js";
export { createUploadProvider } from "./providers/upload.js";
export { createLocalUsageStore } from "./local/usage-store.js";
export { createLocalTakedownStore } from "./local/takedown-store.js";
export { createPermissiveGate, createRejectingGate } from "./pipeline/gate.js";
export { createAeroBeatGate } from "./pipeline/beatsaver-gate.js";
export { createPipeline } from "./pipeline/generate.js";
export { extractAudio } from "./pipeline/extract-audio.js";
export { createGhosts, ghostIdentityKey, GHOST_MAX_BYTES, GHOST_URL_SECONDS } from "./domain/ghosts.js";
export { validateGhostBytes } from "./domain/ghost-format.js";
export { createLocalPrivateFiles } from "./local/private-files.js";
