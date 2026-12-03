// @ts-check
import { ServiceError } from "./errors.js";

export const FIXED_LEVELS = ["Easy", "Normal", "Hard", "Expert", "ExpertPlus"];

/** Missing options mean Automatic. Legacy activity strings are handled by activity.js.
 * @param {any} value
 * @returns {{mode: "automatic"} | {mode: "fixed", level: string}}
 */
export function normalizeDifficulty(value) {
  if (value === undefined) return { mode: "automatic" };
  if (value && typeof value === "object" && !Array.isArray(value)) {
    if (value.mode === "automatic") return { mode: "automatic" };
    if (value.mode === "fixed" && FIXED_LEVELS.includes(value.level)) return { mode: "fixed", level: value.level };
  }
  throw new ServiceError("invalid_request", "difficulty must be Automatic or a fixed Easy, Normal, Hard, Expert or ExpertPlus level");
}
