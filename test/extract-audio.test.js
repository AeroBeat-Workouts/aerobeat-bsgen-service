// @ts-check
import assert from "node:assert/strict";
const { suite, test } = process.argv[1]?.endsWith("/extract-audio.test.js")
  ? { suite() {}, test: (await import("node:test")).test }
  : await import("../scripts/run-tests.js");
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { zipSync } from "fflate";
import { silentWav } from "./helpers/silent-wav.js";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { extractAudio } from "../src/pipeline/extract-audio.js";
const run = promisify(execFile);

suite("extract audio");

for (const [label, info] of [["v2", { _songFilename: "song.egg" }], ["v4", { version: "4.0.1", audio: { songFilename: "song.egg" } }], ["brackets", { _songFilename: "Song [Official Audio].egg" }]]) {
  test(`finds the song in an Info.dat ${label} archive`, async () => {
    const d = await mkdtemp(join(tmpdir(), "xa-"));
    await writeFile(join(d, "Info.dat"), JSON.stringify(info));
    await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=duration=1", "-c:a", "libvorbis", "-f", "ogg", join(d, info._songFilename ?? "song.egg")]);
    await run("zip", ["-q", "m.zip", "Info.dat", info._songFilename ?? "song.egg"], { cwd: d });
    const out = await extractAudio(join(d, "m.zip"), join(d, "w"));
    assert.ok(out.endsWith(".egg") || out.endsWith(".ogg"), out);
  });
}

test("Lambda extraction needs no system unzip and retains lowercase/v3 source bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "xa-no-binaries-")), source = silentWav(1);
  const archive = join(root, "source.zip");
  await writeFile(archive, zipSync({ "info.dat": Buffer.from(JSON.stringify({ songFilename: "source.wav" })), "source.wav": source }));
  const path = process.env.PATH;
  try {
    process.env.PATH = root; // No executables: reproduces the actual Lambda failure.
    const out = await extractAudio(archive, join(root, "out"));
    assert.deepEqual(await readFile(out), source);
  } finally {
    if (path === undefined) delete process.env.PATH;
    else process.env.PATH = path;
  }
});
