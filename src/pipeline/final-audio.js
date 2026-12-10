// @ts-check
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { renderSong, verifyAudio } from "../client/assemble.js";
import { probeDuration, sha256, validateManifest } from "./manifest.js";

/**
 * Apply the existing bsgen lead/gain replay once, for server delivery.
 * The caller owns an isolated workDir and retains the original manifest for any
 * later chart conversion. Analysis is already aligned to chart time: never shift it.
 * @param {{manifest: import("./manifest.js").AudioManifest, sourceAudioPath: string, workDir: string}} input
 * @returns {Promise<{bytes: Uint8Array, manifest: import("./manifest.js").AudioManifest}>}
 */
export async function renderFinalAudio({ manifest, sourceAudioPath, workDir }) {
  validateManifest(manifest);
  await verifyAudio(manifest, sourceAudioPath);
  await mkdir(workDir, { recursive: true });
  const finalPath = join(workDir, "final-audio.ogg");
  await renderSong(manifest, sourceAudioPath, finalPath);
  const bytes = new Uint8Array(await readFile(finalPath));
  const seconds = await probeDuration(finalPath);
  if (seconds === null || !(seconds > 0)) {
    throw Object.assign(new Error("could not determine final audio duration"), { code: "generation_failed" });
  }
  return {
    bytes,
    manifest: {
      ...manifest,
      source: { ...manifest.source, serverDelivered: true },
      verify: { kind: "sha256", sha256: sha256(bytes) },
      edits: { leadSeconds: 0, gainDb: 0 },
      encode: { ...manifest.encode, codec: "vorbis", container: "ogg" },
      sourceDurationSeconds: seconds,
    },
  };
}
