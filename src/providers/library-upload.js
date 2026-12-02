// @ts-check
// My Music provider: songs athletes added to their library (file uploads and relayed YouTube
// links). Identity is the file's SHA-256 (provider "upload"), the same as the staged-upload
// provider, so charts are shared by everyone with the same file.
//
// The API writes `upload-meta/<sha>.json` (title, artist, ext, objectKey) pointing at one
// athlete's stored copy. The worker reads that copy through the blob store, so workers need no
// new permissions. The audio is server-delivered (the game gets it from the athlete's library
// through GET /v1/maps/upload/<sha>/audio), but the library already keeps it, so the pipeline
// makes no 24-hour transient copy (`keepCopy: false`).

import { createHash } from "node:crypto";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const fail = (/** @type {string} */ code, /** @type {string} */ message) => Object.assign(new Error(message), { code });

/** @param {{blobs: {get: (k: string) => Promise<Uint8Array | null>}}} o */
export function createLibraryUploadProvider({ blobs }) {
  /** @param {{provider: string, mapId: string}} ref */
  async function meta(ref) {
    const id = String(ref.mapId).toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(id)) throw fail("invalid_request", "upload id must be the file's sha256");
    const raw = await blobs.get(`upload-meta/${id}.json`);
    if (!raw) throw fail("provider_not_found", "no library song with that id");
    return { id, m: JSON.parse(new TextDecoder().decode(raw)) };
  }
  return {
    /** @param {{provider: string, mapId: string}} ref */
    async resolve(ref) {
      const { id, m } = await meta(ref);
      return { ref: { provider: "upload", mapId: id }, title: m.title || "Uploaded song", artist: m.artist || "", bpm: null, durationSeconds: null, difficulties: [], archiveDigest: id };
    },
    /** @param {{provider: string, mapId: string}} ref */
    async audio(ref) {
      const { id, m } = await meta(ref);
      const bytes = await blobs.get(m.objectKey);
      if (!bytes) throw fail("audio_unavailable", "the library file is missing");
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      if (sha256 !== id) throw fail("audio_mismatch", "the library file does not match its id");
      const dir = join(tmpdir(), `library-${id.slice(0, 16)}-${Date.now()}`);
      await mkdir(dir, { recursive: true });
      const path = join(dir, `song.${m.ext || "bin"}`);
      await writeFile(path, bytes);
      return { path, kind: /** @type {const} */ ("audio"), deliverAudio: true, keepCopy: false, sha256, async dispose() { await rm(dir, { recursive: true, force: true }); } };
    },
  };
}
