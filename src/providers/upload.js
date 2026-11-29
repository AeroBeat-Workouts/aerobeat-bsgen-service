// @ts-check
// Upload provider: the athlete supplies the audio file.
//
// Identity is the SHA-256 of the uploaded bytes, so the same file uploaded twice (by
// anyone) is one cache entry, and a different encode of the same song is a different
// map. No fuzzy matching. The athlete already has the audio, so the service never
// sends it back; the manifest's exact hash check confirms they attach the same file.
//
// The upload is staged under the store, used for one generation, then deleted with
// the job like every other source.

import { createHash } from "node:crypto";
import { mkdir, writeFile, rm, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

export const MAX_UPLOAD_BYTES = 64 * 1024 * 1024;
const AUDIO_MAGIC = [
  { ext: "ogg", test: (/** @type {Uint8Array} */ b) => b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53 },
  { ext: "mp3", test: (/** @type {Uint8Array} */ b) => (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) },
  { ext: "wav", test: (/** @type {Uint8Array} */ b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 },
  { ext: "flac", test: (/** @type {Uint8Array} */ b) => b[0] === 0x66 && b[1] === 0x4c && b[2] === 0x61 && b[3] === 0x43 },
  { ext: "m4a", test: (/** @type {Uint8Array} */ b) => b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70 },
  { ext: "webm", test: (/** @type {Uint8Array} */ b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
];

/** @param {string} code @param {string} message */
const fail = (code, message) => Object.assign(new Error(message), { code });

/** @param {{root: string}} options */
export function createUploadProvider({ root }) {
  const staged = join(root, "uploads");
  /** @param {string} id */
  const check = (id) => { if (!/^[0-9a-f]{64}$/.test(id)) throw fail("invalid_request", "upload id must be the file's sha256"); return id; };

  /** @param {string} id */
  async function find(id) {
    for (const a of AUDIO_MAGIC) {
      const p = join(staged, `${check(id)}.${a.ext}`);
      try { await stat(p); return p; } catch { /* next */ }
    }
    throw fail("provider_not_found", "no staged upload with that id; upload the file first");
  }

  return {
    /**
     * Stage an upload. Returns the map id the client then requests.
     * @param {Uint8Array} bytes
     * @param {{title?: string, artist?: string}} [meta]
     */
    async stage(bytes, meta = {}) {
      if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) throw fail("invalid_request", "upload is empty");
      if (bytes.byteLength > MAX_UPLOAD_BYTES) throw fail("invalid_request", `upload exceeds ${MAX_UPLOAD_BYTES / 1024 / 1024} MB`);
      const kind = AUDIO_MAGIC.find((a) => a.test(bytes));
      if (!kind) throw fail("audio_unavailable", "upload is not a recognised audio file");
      const id = createHash("sha256").update(bytes).digest("hex");
      await mkdir(staged, { recursive: true });
      await writeFile(join(staged, `${id}.${kind.ext}`), bytes);
      await writeFile(join(staged, `${id}.json`), JSON.stringify({ title: String(meta.title ?? "Uploaded song").slice(0, 200), artist: String(meta.artist ?? "").slice(0, 200) }));
      return { mapId: id, bytes: bytes.byteLength, format: kind.ext };
    },

    /** @param {{provider: string, mapId: string}} ref */
    async resolve(ref) {
      if (ref.provider !== "upload") throw fail("invalid_request", `not an upload ref: ${ref.provider}`);
      check(ref.mapId);
      // Identity is the hash alone, so a generated upload stays resolvable after its
      // audio is deleted. Only the small title record is kept; audio() needs the bytes.
      let info = { title: "Uploaded song", artist: "" };
      try { info = JSON.parse(await readFile(join(staged, `${ref.mapId}.json`), "utf8")); } catch {
        throw fail("provider_not_found", "no upload with that id; upload the file first");
      }
      return { ref: { provider: "upload", mapId: ref.mapId }, title: info.title, artist: info.artist, bpm: null, durationSeconds: null, difficulties: [], archiveDigest: ref.mapId };
    },

    /** @param {{provider: string, mapId: string}} ref */
    async audio(ref) {
      const path = await find(ref.mapId);
      return {
        path, kind: /** @type {const} */ ("audio"), sha256: ref.mapId,
        // The staged audio is removed after the job: audio is never retained. The
        // title record (a few bytes) stays so the map remains resolvable.
        async dispose() {
          await rm(path, { force: true });
        },
      };
    },
  };
}
