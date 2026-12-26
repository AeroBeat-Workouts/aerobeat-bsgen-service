// @ts-check
// Keep the fake compute output self-contained: *.zip is ignored in fresh checkouts.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";

/** @param {unknown} data */
const json = (data) => strToU8(JSON.stringify(data));

/** @param {string} dir @param {string} name */
export async function writeFakePackage(dir, name) {
  await mkdir(dir, { recursive: true });
  const zip = join(dir, `${name}.zip`);
  const difficulties = ["Easy", "Normal"].map((_difficulty) => ({
    _difficulty, _beatmapFilename: `${_difficulty}Standard.dat`, _noteJumpMovementSpeed: 10, _noteJumpStartBeatOffset: 0,
  }));
  /** @type {Record<string, Uint8Array>} */
  const files = {
    "song.egg": strToU8("placeholder"),
    "Info.dat": json({
      _version: "2.1.0", _songName: "Fixture", _songFilename: "song.egg", _beatsPerMinute: 120,
      _difficultyBeatmapSets: [{ _beatmapCharacteristicName: "Standard", _difficultyBeatmaps: difficulties }],
    }),
  };
  // Both maps fit the shortest (60 second) test audio. Normal doubles the density.
  for (const [i, difficulty] of difficulties.entries()) {
    files[difficulty._beatmapFilename] = json({
      version: "3.2.0", obstacles: [], bombNotes: [],
      colorNotes: Array.from({ length: 54 * (i + 1) }, (_, n) => ({
        b: 4 + n * (2 - i), x: 1 + n % 2, y: 1, c: n % 2, d: 8, a: 0,
      })),
    });
  }
  await writeFile(zip, zipSync(files));
  return zip;
}
