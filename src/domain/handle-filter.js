// @ts-check
// Pure English handle policy; syntax/length and reserved identities belong to the caller.
import english from "../data/handle-filter/en.js";

/** Preserve the existing Friends ASCII l33t mapping. @param {string} value */
const normalize = (value) => value.replace(/[013457]/g, (c) => ({
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t",
})[c]);

// Exact words only. Normalizing the upstream spellings as well as the input keeps
// upstream digit spellings usable without inventing additional fuzzy variants.
const blocked = new Set(english.flatMap((word) => [word, normalize(word.replace(/_/g, ""))]));

// Whole-name exceptions, never substring/token exceptions. See the policy README.
const allowedNames = new Set([
  "dick", "richard", "peniston", "scunthorpe", "assassin", "clitheroe",
  "cockburn", "hancock", "fanny", "willy", "wang", "cox", "gaylord", "hoare",
]);

/** @param {string} value */
function candidates(value) {
  // Try each raw numeric-suffix split before mapping digits to letters:
  // fuck123 -> fuck, but a55123 must also retain a55 -> ass.
  const result = [value, normalize(value)];
  for (let end = value.length; end > 0 && /[0-9]/.test(value[end - 1]); end -= 1) {
    const stem = value.slice(0, end - 1);
    result.push(stem, normalize(stem));
  }
  return result;
}

/**
 * English exact-token/full-handle filter, not a handle syntax validator.
 * Underscores delimit tokens and are also collapsed for split-word attempts.
 * No arbitrary substring, edit-distance, phonetic, or Unicode expansion.
 * @param {string} name
 * @returns {boolean}
 */
export function isOffensiveHandle(name) {
  const raw = name.toLowerCase();
  const collapsed = raw.replace(/_/g, "");
  if (candidates(collapsed).some((candidate) => allowedNames.has(candidate))) return false;
  return [raw, collapsed, ...raw.split("_")]
    .some((part) => candidates(part).some((candidate) => blocked.has(candidate)));
}
