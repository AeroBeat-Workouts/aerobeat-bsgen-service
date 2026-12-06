// @ts-check
// Opt-in generation-recipe annotation selection, bound to existing queue identity.
// No policy or production defaults.

/**
 * @typedef {"mixed"|"ninety"|"full-circle"} MusicalVariant
 * @typedef {{cueLeadMs: number, recoveryMs: number, maximumShiftMs: number, minimumSpacingMs: number, beatStep: number}} MusicalVariantPolicy
 * @typedef {{startMs: number, endMs: number}} ActivityInterval
 * @typedef {{version: "1.0.0", variants: MusicalVariant[], policy: MusicalVariantPolicy, lateJudgementMs: number, activityIntervalsMs: ActivityInterval[]}} MusicalVariants
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const VARIANTS = /** @type {const} */ (["mixed", "ninety", "full-circle"]);
const POLICY_KEYS = ["cueLeadMs", "recoveryMs", "maximumShiftMs", "minimumSpacingMs", "beatStep"];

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
 * @returns {MusicalVariants|undefined}
 */
export function normalizeMusicalVariants(input) {
  if (input == null) return undefined;
  const value = exactObject(input, ["version", "variants", "policy", "lateJudgementMs", "activityIntervalsMs"], "selection");
  if (value.version !== "1.0.0") invalid('version must be "1.0.0"');
  if (!Array.isArray(value.variants) || value.variants.length < 1 || value.variants.length > 3 ||
      Array.from(value.variants).some((v) => !VARIANTS.includes(v)) || new Set(value.variants).size !== value.variants.length) {
    invalid("variants must contain 1–3 distinct supported variants");
  }
  const rawPolicy = exactObject(value.policy, POLICY_KEYS, "policy");
  const policy = /** @type {MusicalVariantPolicy} */ (Object.fromEntries(
    POLICY_KEYS.map((key) => [key, number(rawPolicy[key], `policy.${key}`, key === "beatStep")]),
  ));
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
  return { version: "1.0.0", variants: VARIANTS.filter((v) => value.variants.includes(v)), policy, lateJudgementMs, activityIntervalsMs };
}
