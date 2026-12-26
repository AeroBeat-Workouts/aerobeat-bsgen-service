// @ts-check
// One atomic JSON snapshot for all athletes. Mutations share a process-local
// queue across instances of this module for the same resolved file. This is NOT
// a cross-process lock; use a single serving process for a local root.
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { dirname, resolve } from "node:path";

/** @type {Map<string, Promise<void>>} */
const writes = new Map();

/** @typedef {{sessions: Record<string, any>, slots: any[], requests: Record<string, any>, cleanup: any[]}} RecordingState */
/** @returns {RecordingState} */
const emptyState = () => ({ sessions: {}, slots: [], requests: {}, cleanup: [] });
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Fail closed rather than overwrite an unreadable or malformed snapshot. */
function validate(snapshot) {
  if (!isObject(snapshot) || Object.values(snapshot).some(state =>
    !isObject(state) || !isObject(state.sessions) || !Array.isArray(state.slots) ||
    !isObject(state.requests) || !Array.isArray(state.cleanup))) {
    throw new Error("Malformed workout recording snapshot");
  }
  return snapshot;
}

/** @param {{root: string}} options */
export function createLocalWorkoutRecordingStore({ root }) {
  const file = resolve(root, "workout-recordings.json");
  async function load() {
    let text;
    try { text = await readFile(file, "utf8"); }
    catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT") return {};
      throw error;
    }
    return validate(JSON.parse(text));
  }
  return {
    /** @param {string} athlete @returns {Promise<RecordingState>} */
    async read(athlete) {
      await writes.get(file);
      const snapshot = await load();
      return Object.hasOwn(snapshot, athlete) ? snapshot[athlete] : emptyState();
    },
    /** @template T
     * @param {string} athlete
     * @param {(state: RecordingState) => Promise<T>} change
     * @returns {Promise<T>} */
    transact(athlete, change) {
      const result = (writes.get(file) ?? Promise.resolve()).then(async () => {
        const snapshot = await load();
        const state = Object.hasOwn(snapshot, athlete) ? snapshot[athlete] : emptyState();
        const value = await change(state);
        // Define an own entry even for names such as "__proto__".
        Object.defineProperty(snapshot, athlete, { value: state, enumerable: true, configurable: true, writable: true });
        validate(snapshot);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(`${file}.tmp`, JSON.stringify(snapshot));
        await rename(`${file}.tmp`, file);
        return value;
      });
      writes.set(file, result.then(() => {}, () => {}));
      return result;
    },
  };
}
