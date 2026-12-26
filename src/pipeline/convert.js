// @ts-check
// Server-side conversion: bsgen's Beat Saber charts -> AeroBeat Flow and Boxing.
//
// Standard for every provider (Derrick, 2026-11-29). The client no longer parses Beat
// Saber or runs the converter; it attaches the song and imports. This calls AeroBeat's
// own converter unchanged (aerobeat-web-content-authoring `executeWorkerConversion`),
// so server and client can never disagree on what a conversion means.
//
// Packages are converted without audio and validated. The client adds
// `song.audio = {filePath, contentHash}` plus the song asset, re-validates and exports
// AEROPKG1 — the format AeroBeat's runtime already loads. Verified 2026-11-29:
// a no-audio package with audio attached validates and parses in aerobeat-web-content.

import { readFile } from "node:fs/promises";
import { inspectBeatSaverArchive, rebuildSourceFromEntries } from "@aerobeat/web-vendor-beatsaver";
import { unzipSync } from "fflate";
import {
  prepareAllStandardSourceMaterials,
  prepareSourceMaterial,
  executeWorkerConversion,
  validateAuthoredPackage,
  canonicalJson,
  prefixedSha256,
} from "@aerobeat/web-content-authoring";

export const CONVERTED_SCHEMA = "aerobeat/generated-converted-charts";

/**
 * Identity of the converter: a hash of the converter's source files, so any code change
 * (not only a version bump) gives a new cache key and triggers a CPU-only reconversion.
 * Computed the same way by the API (at deploy), workers and precompute.
 * @param {{converterProfile?: Record<string, unknown> | null, authoringRoot?: string}} [options]
 */
export async function converterIdentity(options = {}) {
  return {
    converterVersion: await converterSourceHash(options.authoringRoot),
    profileHash: options.converterProfile ? await prefixedSha256(canonicalJson(options.converterProfile)) : "default",
  };
}

/**
 * `web-content-authoring@<version>+src.<12 hex>`: sha256 over every src/*.js file (name + bytes, sorted).
 * @param {string} [root] web-content-authoring checkout; defaults to the installed package.
 */
export async function converterSourceHash(root) {
  const { readdir } = await import("node:fs/promises");
  const { createHash } = await import("node:crypto");
  const base = root ?? new URL("../../node_modules/@aerobeat/web-content-authoring/", import.meta.url).pathname;
  const pkg = JSON.parse(await readFile(`${base}/package.json`, "utf8"));
  const files = (await readdir(`${base}/src`)).filter((f) => f.endsWith(".js")).sort();
  const h = createHash("sha256");
  for (const f of files) h.update(`${f}\0`).update(await readFile(`${base}/src/${f}`)).update("\0");
  return `web-content-authoring@${pkg.version}+src.${h.digest("hex").slice(0, 12)}`;
}

/**
 * Convert every Standard difficulty in a bsgen package.
 *
 * @param {Uint8Array} packageBytes  bsgen zip (charts + song); the song is read only
 *   for its hash and filename, never stored.
 * @param {{provider: string, mapId: string, sourceVersionHash: string, title?: string, converterProfile?: Record<string, unknown> | null, converterVersion?: string, chartsOnly?: boolean}} source
 *   chartsOnly uses native cached-entry intake for BeatSaver reconversion without
 *   a cover. The caller still supplies its temporary declared-song placeholder.
 * @returns {Promise<{schema: string, version: 1, songFilename: string, audioContentHash: string, packages: Array<{difficulty: string, packageId: string, packageHash: string, package: Record<string, unknown>}>}>}
 */
export async function convertGeneratedPackage(packageBytes, source) {
  let inspected;
  try {
    inspected = source.provider === "beatsaver" && source.chartsOnly
      ? await rebuildSourceFromEntries(Object.entries(unzipSync(packageBytes)).map(([path, bytes]) => ({ path, bytes })))
      : await inspectBeatSaverArchive(packageBytes);
  } catch (error) {
    throw Object.assign(new Error(`generated package failed intake: ${/** @type {Error} */ (error).message}`), {
      code: /** @type {{code?: string}} */ (error).code === "archive" ? "archive_invalid" : "generation_failed",
    });
  }
  const prepared = await prepareAllStandardSourceMaterials(inspected, {
    sourceProvider: source.provider, sourceId: source.mapId, sourceVersionHash: source.sourceVersionHash,
  });
  return convertPrepared(prepared, source);
}

/**
 * Convert just the requested mapper chart, without generated audio edits.
 * @param {Uint8Array} archiveBytes
 * @param {Parameters<typeof convertGeneratedPackage>[1]} source
 * @param {string} difficulty
 */
export async function convertOriginalDifficulty(archiveBytes, source, difficulty) {
  if (!["Normal", "Hard", "Expert", "ExpertPlus"].includes(difficulty)) return null;
  const inspected = await inspectBeatSaverArchive(archiveBytes);
  let material;
  try {
    material = await prepareSourceMaterial(inspected, {
      difficulty, sourceProvider: source.provider, sourceId: source.mapId, sourceVersionHash: source.sourceVersionHash,
    });
  } catch (error) {
    if (/** @type {{code?: string}} */ (error).code === "difficulty_unavailable") return null;
    throw error;
  }
  const { audioPath, audioContentHash } = material.requestManifest;
  return convertPrepared({ materials: [material], audioPath, audioContentHash }, source);
}

/**
 * @param {Pick<Awaited<ReturnType<typeof prepareAllStandardSourceMaterials>>, "materials" | "audioPath" | "audioContentHash">} prepared
 * @param {Parameters<typeof convertGeneratedPackage>[1]} source
 */
async function convertPrepared(prepared, source) {
  const packages = [];
  for (const mat of prepared.materials) {
    const m = mat.requestManifest;
    const d = m.selectedDifficulty;
    let result;
    try {
      result = await executeWorkerConversion({
        schema: "aerobeat/authoring_worker_request", version: 2, kind: "convert", jobId: `${source.mapId}-${d.difficulty}`,
        manifest: m, difficultyBytes: mat.difficultyBytes,
        options: {
          difficulty: d.difficulty, songToken: String(source.title || m.songName || source.mapId), songName: source.title || m.songName, bpm: m.bpm,
          noteJumpMovementSpeed: d.noteJumpMovementSpeed, noteJumpStartBeatOffset: d.noteJumpStartBeatOffset, spawnTiming: d.spawnTiming,
          sourceProvider: m.sourceProvider, sourceId: m.sourceId, sourceVersionHash: m.sourceVersionHash,
          sourceInfoFormat: m.infoFormat, sourceInfoVersion: m.infoVersion, sourceInfoHash: m.infoHash,
          sourceDifficultyPath: d.path, sourceBeatmapFormat: d.beatMapFormat, sourceBeatmapVersion: d.beatMapVersion,
          sourceDifficultyHash: d.contentHash, notePalette: d.notePalette, audioPath: "", audioContentHash: "", modifiers: [],
          ...(source.converterProfile ? { converterProfile: source.converterProfile } : {}),
        },
      });
    } catch (error) {
      throw Object.assign(new Error(`conversion failed for ${d.difficulty}: ${/** @type {Error} */ (error).message}`), { code: "generation_failed" });
    }
    // Belt and braces: the server stores only what AeroBeat's validator accepts, and
    // checks the client's audio attachment will also be accepted.
    const pkg = /** @type {Record<string, any>} */ (structuredClone(result.package));
    const bare = await validateAuthoredPackage(pkg);
    const withAudio = await validateAuthoredPackage({ ...pkg, song: { ...pkg.song, audio: { filePath: prepared.audioPath, contentHash: prepared.audioContentHash } } });
    if (!bare.valid || !withAudio.valid) {
      throw Object.assign(new Error(`converted ${d.difficulty} failed validation`), { code: "generation_failed" });
    }
    packages.push({ difficulty: String(d.difficulty), packageId: String(pkg.packageId), packageHash: String(bare.packageHash), package: pkg });
  }
  if (!packages.length) throw Object.assign(new Error("generated package has no Standard difficulties"), { code: "generation_failed" });
  // The converter identity sits beside the packages: AeroBeat's validator requires the
  // package `source` block to hold exactly its own fields.
  return { schema: CONVERTED_SCHEMA, version: /** @type {const} */ (1), ...(source.converterVersion ? { converterVersion: source.converterVersion } : {}), songFilename: String(prepared.audioPath), audioContentHash: String(prepared.audioContentHash), packages };
}
