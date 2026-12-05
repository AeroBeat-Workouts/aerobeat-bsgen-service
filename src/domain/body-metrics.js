// @ts-check
import { ServiceError } from "./errors.js";

/**
 * Account measurements in metres, not device calibration or tracking data.
 * @typedef {{schemaVersion: 1, heightM: number, reachM: number, shoulderWidthM: number}} BodyMetrics
 */

const MEASUREMENTS = ["heightM", "reachM", "shoulderWidthM"];
const FIELDS = ["schemaVersion", ...MEASUREMENTS];

/**
 * Validate a complete replacement profile; null explicitly clears saved metrics.
 * Omitted preferences must be handled by the caller, not passed as undefined.
 * Values are retained exactly: no unit conversion, rounding or inferred measurements.
 * @param {unknown} value
 * @returns {BodyMetrics | null}
 */
export function normalizeBodyMetrics(value) {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ServiceError("invalid_request", "bodyMetrics must be an object or null");
  }
  const metrics = /** @type {Record<string, unknown>} */ (value);
  if (Object.keys(metrics).some(key => !FIELDS.includes(key)) ||
      FIELDS.some(key => !Object.hasOwn(metrics, key))) {
    throw new ServiceError("invalid_request", "bodyMetrics requires exactly schemaVersion, heightM, reachM and shoulderWidthM");
  }
  if (metrics.schemaVersion !== 1) {
    throw new ServiceError("invalid_request", "bodyMetrics schemaVersion must be 1");
  }
  for (const key of MEASUREMENTS) {
    const measurement = metrics[key];
    if (typeof measurement !== "number" || !Number.isFinite(measurement) || measurement <= 0 || measurement > 5) {
      throw new ServiceError("invalid_request", "bodyMetrics measurements must be finite positive numbers in metres, at most 5");
    }
  }
  return {
    schemaVersion: 1,
    heightM: /** @type {number} */ (metrics.heightM),
    reachM: /** @type {number} */ (metrics.reachM),
    shoulderWidthM: /** @type {number} */ (metrics.shoulderWidthM),
  };
}
