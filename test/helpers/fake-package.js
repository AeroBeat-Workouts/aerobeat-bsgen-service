// @ts-check
// Build a real, tiny bsgen-shaped package for tests: Info.dat, one chart, cover, song.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);

/** @param {string} dir @param {string} name */
export async function writeFakePackage(dir, name) {
  const stage = join(dir, `${name}-stage`);
  await mkdir(stage, { recursive: true });
  await writeFile(join(stage, "Info.dat"), JSON.stringify({ _songFilename: "song.egg", _coverImageFilename: "cover.jpg" }));
  await writeFile(join(stage, "ExpertStandard.dat"), "{}");
  await writeFile(join(stage, "cover.jpg"), "cover");
  await writeFile(join(stage, "song.egg"), "song-bytes");
  const zip = join(dir, `${name}.zip`);
  await run("zip", ["-q", "-X", zip, "Info.dat", "ExpertStandard.dat", "cover.jpg", "song.egg"], { cwd: stage });
  return zip;
}
