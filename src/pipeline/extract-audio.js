// @ts-check
// Extract the song audio from a provider archive.
//
// Providers hand back a Beat Saber archive; bsgen needs a decodable audio file. This
// pulls the entry Info.dat declares as the song filename.
//
// Deliberately narrow: no transcoding, no format guessing beyond what the archive
// declares. If the declared audio is not present or not decodable, that is
// `audio_unavailable` - a map that exists but cannot supply audio is a different
// situation for the athlete than a structurally broken archive.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, basename } from "node:path";
import { unzipSync } from "fflate";

const run = promisify(execFile);

/**
 * @param {string} archivePath
 * @param {string} outDir<｜begin▁of▁sentence｜># 
 * @returns {Promise<string>}
 */
export async function extractAudio(archivePath, outDir) {
  // Info.dat may be "Info.dat" or "info.dat" depending on the era of the map.
  /** @type {string | null} */
  let infoRaw = null;
  /** @type {string | null} */
  let infoEntry = null;
  for (const candidate of ["Info.dat", "info.dat"]) {
    try {
      const { stdout } = await run("unzip", ["-p", archivePath, candidate], {
        encoding: "buffer",
        maxBuffer: 8 * 1024 * 1024,
      });
      infoRaw = stdout.toString("utf8");
      infoEntry = candidate;
      break;
    } catch {
      /* try the next casing */
    }
  }
  if (!infoRaw) {
    throw Object.assign(new Error("archive has no Info.dat"), { code: "provider_payload" });
  }

  let info;
  try {
    info = JSON.parse(infoRaw);
  } catch {
    throw Object.assign(new Error("Info.dat is not valid JSON"), { code: "provider_payload" });
  }

  // v2 `_songFilename`, v3 `songFilename`, v4 `audio.songFilename`.
  const declared = info._songFilename ?? info.songFilename ?? info.audio?.songFilename;
  if (typeof declared !== "string" || declared.length === 0) {
    // AeroBeat intake resolves audio unconditionally, so an archive without it can
    // never become a playable package.
    throw Object.assign(new Error("Info.dat declares no song audio"), { code: "audio_unavailable" });
  }

  const safeName = basename(declared);
  await mkdir(outDir, { recursive: true });
  const dest = join(outDir, safeName);
  // Read the entry in memory: `unzip` treats [] * ? in names as wildcards, so songs
  // like "Bangarang [Official Audio].egg" were reported missing.
  const entries = unzipSync(new Uint8Array(await readFile(archivePath)), { filter: (f) => f.name === declared });
  if (!entries[declared]) {
    throw Object.assign(new Error(`declared audio "${declared}" is missing from the archive`), {
      code: "audio_unavailable",
    });
  }
  await writeFile(dest, entries[declared]);

  // Sanity check: a zero-byte audio file will fail later in a confusing way.
  const bytes = await readFile(dest);
  if (bytes.byteLength === 0) {
    throw Object.assign(new Error(`declared audio "${declared}" is empty`), { code: "audio_unavailable" });
  }
  return dest;
}