// @ts-check
// Opt-in generation-recipe annotation selection, bound to existing queue identity.
// No policy or production defaults.
import { normalizeSelectedMusicalProfile } from "./selected-musical-profile.js";

/**
 * @typedef {"mixed"|"ninety"|"full-circle"} MusicalVariant
 * @typedef {{cueLeadMs: number, recoveryMs: number, maximumShiftMs: number, minimumSpacingMs: number, beatStep: number}} MusicalVariantPolicy
 * @typedef {{startMs: number, endMs: number}} ActivityInterval
 * @typedef {{profiles: Array<Array<'left'|'right'>>, durations: {prepareMs: number, holdMs: number, descentMs: number, recoveryMs: number}}} KneeConfiguration
 * @typedef {{version: "1.0.0"|"2.0.0"|"3.0.0", variants: MusicalVariant[], policy: MusicalVariantPolicy, lateJudgementMs: number, activityIntervalsMs: ActivityInterval[], knees?: KneeConfiguration}} MusicalVariants
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const VARIANTS = /** @type {const} */ (["mixed", "ninety", "full-circle"]);
const POLICY_KEYS = ["cueLeadMs", "recoveryMs", "maximumShiftMs", "minimumSpacingMs", "beatStep"];

// Approved V6 timings, read by typed generation. Stance remains an existing
// explicitly authored 1000ms kind; this generator does not invent stance actions.
export const musicalTransitionCueDurationsMs = Object.freeze({ mode: 2400, turn: 600, stance: 1000 });

/** @param {string} message @returns {never} */
function invalid(message) {
  throw Object.assign(new Error(`recipe.musicalVariants ${message}`), { code: "invalid_request" });
}

/** @param {unknown} value @param {string[]} keys @param {string} name @returns {Record<string, any>} */
function exactObject(value, keys, name) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) {
    return invalid(`${name} must be an object`);
  }
  if (Reflect.ownKeys(value).length !== keys.length || keys.some((key) => !Object.hasOwn(value, key))) {
    return invalid(`${name} must contain exactly ${keys.join(", ")}`);
  }
  return /** @type {Record<string, any>} */ (value);
}

/** @param {unknown} value @param {string} name @param {boolean} [positive] @returns {number} */
function number(value, name, positive = false) {
  if (typeof value !== "number" || !Number.isFinite(value) || value > DAY_MS || (positive ? value <= 0 : value < 0)) {
    return invalid(`${name} must be finite, ${positive ? "positive" : "nonnegative"}, and at most ${DAY_MS}`);
  }
  return value;
}

/**
 * Return a detached, deterministic selection, or undefined when not selected.
 * Every selected field is explicit; unknown keys and coercion are rejected.
 * @param {unknown} input
 * @returns {MusicalVariants|import('./selected-musical-profile.js').SelectedMusicalProfile|undefined}
 */
export function normalizeMusicalVariants(input) {
  if (input == null) return undefined;
  if (typeof input === "object" && Object.hasOwn(input, "profile")) return normalizeSelectedMusicalProfile(input);
  const v2 = input?.version === "2.0.0", v3 = input?.version === "3.0.0";
  const value = exactObject(input, ["version", "variants", "policy", "lateJudgementMs", "activityIntervalsMs", ...(v2 || v3 ? ["knees"] : [])], "selection");
  if (value.version !== "1.0.0" && !v2 && !v3) invalid('version must be "1.0.0", "2.0.0" or "3.0.0"');
  let knees;
  if (v2 || v3) {
    const raw = exactObject(value.knees, ["profiles", "durations"], "knees");
    const supported = ["left", "left+right", "right"];
    if (!Array.isArray(raw.profiles) || raw.profiles.length < 1 || raw.profiles.length > 3 ||
        raw.profiles.some((hands) => !Array.isArray(hands) || Array.from(hands).some((hand) => hand !== "left" && hand !== "right") || !supported.includes(hands.join("+"))) ||
        new Set(raw.profiles.map((hands) => hands.join("+"))).size !== raw.profiles.length) invalid("knees.profiles must be distinct canonical hand profiles");
    const durations = exactObject(raw.durations, ["prepareMs", "holdMs", "descentMs", "recoveryMs"], "knee durations");
    knees = { profiles: raw.profiles.map((hands) => [...hands]).sort((a, b) => a.join("+") < b.join("+") ? -1 : 1),
      durations: Object.fromEntries(Object.keys(durations).map((key) => [key, number(durations[key], `knees.durations.${key}`, true)])) };
  }
  if (!Array.isArray(value.variants) || value.variants.length < 1 || value.variants.length > 3 ||
      Array.from(value.variants).some((v) => !VARIANTS.includes(v)) || new Set(value.variants).size !== value.variants.length) {
    invalid("variants must contain 1–3 distinct supported variants");
  }
  const rawPolicy = exactObject(value.policy, POLICY_KEYS, "policy");
  const policy = /** @type {MusicalVariantPolicy} */ (Object.fromEntries(
    POLICY_KEYS.map((key) => [key, number(rawPolicy[key], `policy.${key}`, key === "beatStep")]),
  ));
  if (v3 && policy.cueLeadMs !== musicalTransitionCueDurationsMs.mode) invalid("typed policy.cueLeadMs must explicitly be approved mode timing 2400ms");
  const lateJudgementMs = number(value.lateJudgementMs, "lateJudgementMs");
  if (!Array.isArray(value.activityIntervalsMs) || value.activityIntervalsMs.length > 65536) {
    invalid("activityIntervalsMs must be an array with at most 65536 intervals");
  }
  const activityIntervalsMs = Array.from(value.activityIntervalsMs, (interval) => {
    const raw = exactObject(interval, ["startMs", "endMs"], "activity interval");
    const startMs = number(raw.startMs, "activity interval startMs");
    const endMs = number(raw.endMs, "activity interval endMs");
    if (startMs > endMs) invalid("activity interval startMs must not exceed endMs");
    return { startMs, endMs };
  }).sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return { version: value.version, variants: VARIANTS.filter((v) => value.variants.includes(v)), policy, lateJudgementMs, activityIntervalsMs, ...(knees ? { knees } : {}) };
}
