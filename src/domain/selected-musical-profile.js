// @ts-check
// Versioned server preset. No policy/timing knobs are accepted from the client.
export const selectedMusicalProfilePresetVersion = "1.2.0";

/** @typedef {{profile:'selected-v1',mode:'flow'|'boxing'|'mixed',lane:'off'|'90'|'360',knees:boolean}} SelectedMusicalProfile */
/** @param {unknown} value @returns {SelectedMusicalProfile} */
export function normalizeSelectedMusicalProfile(value) {
  const invalid = () => { throw Object.assign(new Error("recipe.musicalVariants selected-v1 requires exactly profile, mode, lane and boolean knees"), { code: "invalid_request" }); };
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  const proto = Object.getPrototypeOf(value), fields = Object.getOwnPropertyDescriptors(value);
  if (proto !== Object.prototype && proto !== null || Reflect.ownKeys(fields).length !== 4 ||
      !["profile", "mode", "lane", "knees"].every(key => fields[key]?.enumerable && "value" in fields[key])) return invalid();
  const { profile, mode, lane, knees } = Object.fromEntries(Object.entries(fields).map(([k, d]) => [k, d.value]));
  if (profile !== "selected-v1" || !["flow", "boxing", "mixed"].includes(mode) || !["off", "90", "360"].includes(lane) || typeof knees !== "boolean") return invalid();
  return { profile, mode, lane, knees };
}
