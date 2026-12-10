// @ts-check
// Client-side package assembly, reference implementation.
//
// Input: a charts-only zip from the service (which carries `aerobeat-generation.json`)
// plus the original audio the athlete's machine obtained itself. Output: a complete,
// importable package whose song file matches, sample for sample in timing, the audio
// bsgen generated against.
//
// The edits replay bsgen's own ffmpeg commands (scripts/generate.py: ogg_vorbis and
// level_audio). Keep them in lockstep: if bsgen changes how it prepares audio, the
// generator fingerprint changes and this file must follow.
//
// This is Node + ffmpeg. The browser client needs a port (ffmpeg.wasm or WebCodecs);
// the manifest format is the contract either way.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { validateManifest } from "../pipeline/manifest.js";

const run = promisify(execFile);

export const MANIFEST_ENTRY = "aerobeat-generation.json";

/** @param {Uint8Array} b */
const sha256 = (b) => createHash("sha256").update(b).digest("hex");

/** @param {string} path */
async function durationOf(path) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]);
  return Number(stdout.trim());
}

/**
 * Check the athlete's audio is the audio the charts were made for.
 * @param {import("../pipeline/manifest.js").AudioManifest} manifest
 * @param {string} audioPath
 */
export async function verifyAudio(manifest, audioPath) {
  const v = manifest.verify;
  if (v.kind === "sha256") {
    const actual = sha256(new Uint8Array(await readFile(audioPath)));
    if (actual !== v.sha256) {
      throw Object.assign(new Error("audio does not match the file these charts were generated from"), {
        code: "audio_mismatch",
      });
    }
    return;
  }
  const seconds = await durationOf(audioPath);
  if (!(Math.abs(seconds - v.seconds) <= v.toleranceSeconds)) {
    throw Object.assign(
      new Error(`audio length ${seconds.toFixed(2)} s differs from expected ${v.seconds.toFixed(2)} s`),
      { code: "audio_mismatch" },
    );
  }
}

/**
 * Replay bsgen's audio preparation on the original file.
 * @param {import("../pipeline/manifest.js").AudioManifest} manifest
 * @param {string} audioPath
 * @param {string} outPath
 */
export async function renderSong(manifest, audioPath, outPath) {
  const { leadSeconds, gainDb } = manifest.edits;
  const raw = new Uint8Array(await readFile(audioPath));
  const isVorbis = raw[0] === 0x4f && raw[1] === 0x67 && raw[2] === 0x67 && raw[3] === 0x53 &&
    Buffer.from(raw.subarray(0, 64)).includes("vorbis");

  // bsgen passes Ogg Vorbis through untouched when nothing needs changing.
  if (!leadSeconds && !gainDb && isVorbis) {
    await writeFile(outPath, raw);
    return;
  }
  /** @type {string[]} */
  const filters = [];
  if (leadSeconds) filters.push(`adelay=${(leadSeconds * 1000).toFixed(0)}:all=1`);
  if (gainDb) {
    filters.push(`volume=${gainDb.toFixed(2)}dB`, "alimiter=limit=0.891:level=disabled:latency=1");
  }
  await run("ffmpeg", [
    "-v", "error", "-y", "-i", audioPath, "-vn",
    ...(filters.length ? ["-af", filters.join(",")] : []),
    // Stable Ogg stream identifiers let concurrent lazy finalizers publish the
    // same audio hash. This changes container metadata, not decoded timing/gain.
    "-fflags", "+bitexact", "-c:a", "libvorbis", "-q:a", String(manifest.encode.quality), "-f", "ogg", outPath,
  ]);
}

/**
 * Read the manifest a charts zip carries.
 * @param {string} chartsZip
 */
export async function readManifest(chartsZip) {
  const { stdout } = await run("unzip", ["-p", chartsZip, MANIFEST_ENTRY], { encoding: "buffer", maxBuffer: 1024 * 1024 });
  return validateManifest(JSON.parse(stdout.toString("utf8")));
}

/**
 * Build the importable package.
 * @param {{chartsZip: string, audioPath: string, workDir: string, outPath: string}} input
 * @returns {Promise<{packagePath: string, manifest: import("../pipeline/manifest.js").AudioManifest}>}
 */
export async function assemblePackage({ chartsZip, audioPath, workDir, outPath }) {
  const manifest = await readManifest(chartsZip);
  await verifyAudio(manifest, audioPath);

  const dir = join(workDir, "assemble");
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  await run("unzip", ["-q", "-o", chartsZip, "-d", dir]);
  await renderSong(manifest, audioPath, join(dir, manifest.songFilename));

  const entries = (await readdir(dir)).sort();
  await rm(outPath, { force: true });
  await run("zip", ["-q", "-X", outPath, ...entries], { cwd: dir });
  return { packagePath: outPath, manifest };
}
