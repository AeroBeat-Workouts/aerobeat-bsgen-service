// @ts-check
import { ServiceError } from "./errors.js";

/** @typedef {{version: 1, units: 'projected_world', shoulderWidthWorldUnits: number, shoulderToWristWorldUnits: {left: number|null, right: number|null}, padding: {left: number, right: number, top: number, bottom: number}}} WebcamMetrics */
/** @typedef {{version: 1, units: 'metres', armSpanM: number, shoulderHeightM: number, eyeToShoulderM: number, spanMeasurement: 'both'|'left-derived'|'right-derived'}} XrMetrics */
/** @typedef {{schemaVersion: 1, profiles: {webcam?: WebcamMetrics, xr?: XrMetrics}}} BodyMetrics */

function invalid(message) {
  throw new ServiceError("invalid_request", `bodyMetrics ${message}`);
}

/** Validate a closed object with explicit required own keys. */
function object(value, allowed, required = allowed) {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("must contain objects, not arrays or scalar values");
  if (Reflect.ownKeys(value).some(key => !allowed.includes(key)) || required.some(key => !Object.hasOwn(value, key))) {
    invalid("has unknown or missing fields");
  }
  return value;
}

function number(value, allowZero = false) {
  if (typeof value !== "number" || !Number.isFinite(value) || (allowZero ? value < 0 : value <= 0)) {
    invalid(allowZero ? "padding must be finite nonnegative numbers" : "measurements must be finite positive numbers");
  }
  return value;
}

/**
 * Validate complete native portable profiles; null explicitly clears them.
 * Source tags describe measurement provenance, never the active input mode.
 * No conversion, rounding, defaults, placement or inferred webcam metres.
 * Caller must preserve omitted preference updates rather than pass undefined.
 * @param {unknown} value
 * @returns {BodyMetrics | null}
 */
export function normalizeBodyMetrics(value) {
  if (value === null) return null;
  let json;
  try { json = JSON.stringify(value); } catch { invalid("must be JSON serializable"); }
  if (typeof json !== "string") invalid("must be an object or null");
  if (Buffer.byteLength(json, "utf8") > 8192) invalid("must not exceed 8192 UTF-8 JSON bytes");
  const envelope = object(value, ["schemaVersion", "profiles"]);
  if (envelope.schemaVersion !== 1) invalid("schemaVersion must be 1");
  const source = object(envelope.profiles, ["webcam", "xr"], []);
  if (!Object.hasOwn(source, "webcam") && !Object.hasOwn(source, "xr")) invalid("requires at least one native profile");
  /** @type {BodyMetrics['profiles']} */
  const profiles = {};
  if (Object.hasOwn(source, "webcam")) {
    const w = object(source.webcam, ["version", "units", "shoulderWidthWorldUnits", "shoulderToWristWorldUnits", "padding"]);
    if (w.version !== 1 || w.units !== "projected_world") invalid("webcam requires version 1 and projected_world units");
    const arms = object(w.shoulderToWristWorldUnits, ["left", "right"]);
    const left = arms.left === null ? null : number(arms.left);
    const right = arms.right === null ? null : number(arms.right);
    if (left === null && right === null) invalid("webcam requires at least one measured arm");
    const padding = object(w.padding, ["left", "right", "top", "bottom"]);
    profiles.webcam = {
      version: 1, units: "projected_world",
      shoulderWidthWorldUnits: number(w.shoulderWidthWorldUnits),
      shoulderToWristWorldUnits: { left, right },
      padding: { left: number(padding.left, true), right: number(padding.right, true), top: number(padding.top, true), bottom: number(padding.bottom, true) },
    };
  }
  if (Object.hasOwn(source, "xr")) {
    const x = object(source.xr, ["version", "units", "armSpanM", "shoulderHeightM", "eyeToShoulderM", "spanMeasurement"]);
    if (x.version !== 1 || x.units !== "metres") invalid("xr requires version 1 and metres units");
    if (!["both", "left-derived", "right-derived"].includes(x.spanMeasurement)) invalid("xr spanMeasurement is unsupported");
    profiles.xr = {
      version: 1, units: "metres", armSpanM: number(x.armSpanM),
      shoulderHeightM: number(x.shoulderHeightM), eyeToShoulderM: number(x.eyeToShoulderM), spanMeasurement: x.spanMeasurement,
    };
    if (!Number.isFinite(profiles.xr.shoulderHeightM + profiles.xr.eyeToShoulderM)) invalid("xr shoulder and eye dimensions must have a finite sum");
  }
  return { schemaVersion: 1, profiles };
}
