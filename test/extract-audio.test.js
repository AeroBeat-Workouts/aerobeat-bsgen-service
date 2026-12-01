// @ts-check
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp, writeFile } from "node:fs/promises";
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
