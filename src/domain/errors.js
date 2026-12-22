// @ts-check
// Service error taxonomy.
//
// Mirrors the published client contract in aerobeat-e2e-testing/src/error-codes.js.
// That repo owns the contract; this module produces errors carrying those codes.
// The check-seams script asserts the two lists match, so they cannot drift.

/**
 * @typedef {object} ServiceErrorShape
 * @property {string} code
 * @property {number} httpStatus
 * @property {boolean} retryable
 */

/** @type {Readonly<Record<string, {httpStatus: number, retryable: boolean}>>} */
export const CODES = Object.freeze({
  invalid_request: { httpStatus: 400, retryable: false },
  unauthenticated: { httpStatus: 401, retryable: false },
  forbidden_tier: { httpStatus: 403, retryable: false },
  quota_exhausted: { httpStatus: 429, retryable: false },
  rate_limited: { httpStatus: 429, retryable: true },
  // A finished job was restarted too often; details.retryAt says when it may be again.
  restart_limited: { httpStatus: 429, retryable: true },
  // A job's worker stopped (lease expired) more often than the reclaim cap allows.
  worker_lost: { httpStatus: 503, retryable: true },
  provider_payload: { httpStatus: 422, retryable: false },
  archive_invalid: { httpStatus: 422, retryable: false },
  unsupported_format: { httpStatus: 422, retryable: false },
  provider_not_found: { httpStatus: 404, retryable: false },
  provider_unavailable: { httpStatus: 502, retryable: true },
  audio_unavailable: { httpStatus: 422, retryable: false },
  compute_unavailable: { httpStatus: 503, retryable: true },
  generation_failed: { httpStatus: 500, retryable: true },
  input_stale: { httpStatus: 409, retryable: false },
  taken_down: { httpStatus: 410, retryable: false },
  version_unavailable: { httpStatus: 400, retryable: false },
  audio_mismatch: { httpStatus: 422, retryable: false },
  internal: { httpStatus: 500, retryable: true },
  // Device-code sign-in (RFC 8628 names).
  authorization_pending: { httpStatus: 400, retryable: true },
  expired_token: { httpStatus: 400, retryable: false },
  // Friends: the athlete must answer the age step (birth month and year) first.
  age_required: { httpStatus: 403, retryable: false },
  // My Music: uploads are off after repeated copyright notices (DMCA repeat-infringer policy).
  uploads_disabled: { httpStatus: 403, retryable: false },
});

export class ServiceError extends Error {
  /**
   * @param {keyof typeof CODES} code
   * @param {string} message
   * @param {Record<string, unknown>} [details]
   */
  constructor(code, message, details) {
    super(message);
    this.name = "ServiceError";
    const spec = CODES[/** @type {keyof typeof CODES} */ (code)];
    // Never throw while building an error. A thrown constructor here would replace
    // the real failure with a confusing "unknown code" and lose the original cause.
    // An unrecognized code from a lower layer is promoted to `internal`, which is
    // the honest classification: something produced a code we do not publish.
    if (!spec) {
      this.code = "internal";
      this.httpStatus = 500;
      this.retryable = true;
      this.details = { ...(details ?? {}), unrecognizedCode: String(code) };
      return;
    }
    this.code = code;
    this.httpStatus = spec.httpStatus;
    this.retryable = spec.retryable;
    if (details) this.details = details;
  }
}

/**
 * @param {unknown} error
 * @returns {ServiceErrorShape & {message: string, details?: Record<string, unknown>}}
 */
export function toClientError(error) {
  // Vendors and providers throw plain errors carrying a published code (they must not
  // depend on this module). A known code is honoured; anything else is `internal`.
  const code = /** @type {{code?: unknown}} */ (error)?.code;
  if (!(error instanceof ServiceError) && typeof code === "string" && code in CODES) {
    error = new ServiceError(/** @type {keyof typeof CODES} */ (code), /** @type {Error} */ (error).message);
  }
  if (error instanceof ServiceError) {
    return {
      code: error.code,
      httpStatus: error.httpStatus,
      retryable: error.retryable,
      message: error.message,
      ...(error.details ? { details: /** @type {Record<string, unknown>} */ (error.details) } : {}),
    };
  }
  return {
    code: "internal",
    httpStatus: 500,
    retryable: true,
    message: /** @type {Error} */ (error)?.message ?? "unexpected failure",
  };
}

/**
 * Wrap a non-ServiceError as `internal`, preserving the original as the cause.
 * @param {unknown} error
 * @returns {ServiceError}
 */
export function asInternal(error) {
  if (error instanceof ServiceError) return error;
  const wrapped = new ServiceError("internal", /** @type {Error} */ (error)?.message ?? "unexpected failure");
  wrapped.cause = error;
  return wrapped;
}