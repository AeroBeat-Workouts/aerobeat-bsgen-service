// @ts-check
// Corpus provider: serves archives from the local BeatSaver mirror on cookie.
//
// Why this exists: the stress run needs a few hundred maps. Pulling those from the
// live API would be slow, rate-limit-risky, and non-deterministic. The mirror has
// 23,561 archives plus a popularity catalog, so the run is offline, repeatable, and
// does not hammer a public API for our convenience.
//
// This is still a real provider by the seam contract: same resolve/audio shape, same
// digest semantics. The only difference is where the bytes come from.

import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/**
 * @typedef {import("../seams/provider.js").SongRef} SongRef
 * @typedef {import("../seams/provider.js").SongMetadata} SongMetadata
 * @typedef {import("../seams/provider.js").AudioHandle} AudioHandle
 */

/**
 * @param {{corpusRoot: string, mapIndex?: Map<string, string>}} options
 */
export function createCorpusProvider({ corpusRoot, mapIndex }) {
  const archivesDir = join(corpusRoot, "archives");

  /**
   * Resolve a map id to an archive file. The mirror names archives by version hash,
   * not map key, so the mapping comes from the catalog when available.
   * @param {string} mapId
   * @returns {Promise<string>}
   */
  async function archivePathFor(mapId) {
    const fromIndex = mapIndex?.get(mapId);
    if (fromIndex) return join(archivesDir, fromIndex);

    // Without an index, try the map id directly (some mirrors name files by key).
    const direct = join(archivesDir, `${mapId}.zip`);
    try {
      await readFile(direct);
      return direct;
    } catch {
      throw Object.assign(new Error(`map ${mapId} is not present in the corpus`), {
        code: "provider_not_found",
      });
    }
  }

  return {
    /** @param {SongRef} ref @returns {Promise<SongMetadata>} */
    async resolve(ref) {
      const path = await archivePathFor(ref.mapId);
      const bytes = new Uint8Array(await readFile(path));
      const digest = createHash("sha256").update(bytes).digest("hex");

      // Read what we can from Info.dat; the corpus has no live API detail.
      /** @type {Record<string, any>} */
      let info = {};
      try {
        const { stdout } = await run("unzip", ["-p", path, "Info.dat"], {
          encoding: "buffer",
          maxBuffer: 8 * 1024 * 1024,
        });
        info = JSON.parse(stdout.toString("utf8"));
      } catch {
        try {
          const { stdout } = await run("unzip", ["-p", path, "info.dat"], {
            encoding: "buffer",
            maxBuffer: 8 * 1024 * 1024,
          });
          info = JSON.parse(stdout.toString("utf8"));
        } catch {
          // Leave metadata minimal; the digest is what identity needs.
        }
      }

      return {
        ref,
        title: String(info._songName ?? "unknown"),
        artist: String(info._songAuthorName ?? "unknown"),
        bpm: typeof info._beatsPerMinute === "number" ? info._beatsPerMinute : null,
        durationSeconds: null,
        difficulties: [],
        archiveDigest: digest,
      };
    },

    /** @param {SongRef} ref @returns {Promise<AudioHandle>} */
    async audio(ref) {
      const path = await archivePathFor(ref.mapId);
      const bytes = new Uint8Array(await readFile(path));
      const dir = join(tmpdir(), "aerobeat-corpus-audio", ref.mapId);
      await mkdir(dir, { recursive: true });
      const copy = join(dir, "archive.zip");
      await writeFile(copy, bytes);
      return {
        path: copy,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        async dispose() {
          try {
            await unlink(copy);
          } catch {
            /* already gone */
          }
        },
      };
    },
  };
}