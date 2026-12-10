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

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join, basename } from "node:path";
import { unzipSync } from "fflate";

/**
 * @param {string} archivePath
 * @param {string} outDir<｜begin▁of▁sentence｜># 
 * @returns {Promise<string>}
 */
export async function extractAudio(archivePath, outDir) {
  // Lambda has no system unzip. Use the same JS ZIP reader as the audio entry,
  // preserving Info.dat precedence, lowercase support and the existing8MiB cap.
  let archiveBytes = new Uint8Array();
  let infoRaw = null;
  try {
    archiveBytes = new Uint8Array(await readFile(archivePath));
    const headers = unzipSync(archiveBytes, { filter: f => (f.name === "Info.dat" || f.name === "info.dat") && f.originalSize <= 8 * 1024 * 1024 });
    const infoBytes = headers["Info.dat"] ?? headers["info.dat"];
    if (infoBytes) infoRaw = Buffer.from(infoBytes).toString("utf8");
  } catch {
    // Keep the existing provider_payload response for unreadable/broken ZIPs.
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
  const entries = unzipSync(archiveBytes, { filter: (f) => f.name === declared });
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