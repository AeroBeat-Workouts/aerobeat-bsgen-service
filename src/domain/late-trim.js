// @ts-check
// Derrick, Dec 30: when a generated chart runs past the audio, cut only the objects that end after the audio ends.
// Works on the generated package before conversion, so hashes are made from the trimmed charts. The stored raw zip keeps every note.
import { strToU8, unzipSync, zipSync } from "fflate";

// Every ordinary late song ends within about 1 s. A longer overrun means the timing itself is wrong, so it stays held.
export const maxTrimSeconds = 2;
const kinds = ["colorNotes", "bombNotes", "obstacles", "sliders", "burstSliders"];

/**
 * @param {Uint8Array} bytes generated package
 * @param {number} audioEnd seconds
 * @returns {{bytes: Uint8Array, removed: Record<string, Record<string, number>>} | null} null when it must stay held
 */
export function trimLateObjects(bytes, audioEnd) {
  const entries = unzipSync(bytes), text = new TextDecoder();
  const infoBpm = JSON.parse(text.decode(entries["Info.dat"]))._beatsPerMinute;
  /** @type {Record<string, Record<string, number>>} */
  const removed = {};
  for (const name of Object.keys(entries).filter((n) => n.endsWith("Standard.dat"))) {
    const level = JSON.parse(text.decode(entries[name]));
    const events = level.bpmEvents ?? [];
    const segs = events[0]?.b === 0 ? events : [{ b: 0, m: infoBpm }, ...events];
    const seconds = (/** @type {number} */ beat) => segs.reduce((/** @type {number} */ t, /** @type {any} */ s, /** @type {number} */ i) =>
      beat <= s.b ? t : t + (Math.min(beat, segs[i + 1]?.b ?? Infinity) - s.b) * 60 / s.m, 0);
    let changed = false;
    for (const kind of kinds) {
      // Only an obstacle has a length in d. On notes and sliders d is the cut direction.
      const end = (/** @type {any} */ o) => seconds(Math.max(o.b, o.tb ?? o.b, kind === "obstacles" ? o.b + (o.d ?? 0) : o.b));
      const kept = (level[kind] ?? []).filter((/** @type {any} */ o) => end(o) <= audioEnd);
      const cut = (level[kind] ?? []).length - kept.length;
      if (!cut) continue;
      if (level[kind].some((/** @type {any} */ o) => end(o) > audioEnd + maxTrimSeconds)) return null;
      level[kind] = kept;
      changed = true;
      (removed[name.replace("Standard.dat", "")] ??= {})[kind] = cut;
    }
    if (changed) entries[name] = strToU8(JSON.stringify(level));
  }
  return Object.keys(removed).length ? { bytes: zipSync(entries), removed } : null;
}
