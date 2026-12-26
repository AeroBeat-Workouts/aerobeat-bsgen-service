// @ts-check
// What a failed conversion job tells the player (l18vb).
// `retryable` answers "can pressing Retry help?", which is not always the HTTP
// meaning: input_stale is final for the old job, but a new request makes a new one.
// Codes not listed here, and failures from before codes were stored, give null:
// unknown, never permanent.

/** Automatic reclaims after an expired lease before the job is failed as worker_lost. */
export const MAX_RECLAIMS = 2;

const RETRY = Object.freeze({
  // The song itself is the problem; the same input fails the same way.
  provider_payload: false, archive_invalid: false, unsupported_format: false,
  audio_unavailable: false, audio_mismatch: false, provider_not_found: false, taken_down: false,
  // Worth another try.
  input_stale: true, generation_failed: true, internal: true, compute_unavailable: true,
  provider_unavailable: true, rate_limited: true, worker_lost: true,
});

/** The code to store for a failure, or null when it is not a known one. @param {unknown} error */
export function failureCode(error) {
  const code = /** @type {any} */ (error)?.code;
  return typeof code === "string" && Object.hasOwn(RETRY, code) ? code : null;
}

/** @param {string | null | undefined} code @returns {boolean | null} */
export function failureRetryable(code) {
  return code && Object.hasOwn(RETRY, code) ? /** @type {any} */ (RETRY)[code] : null;
}
