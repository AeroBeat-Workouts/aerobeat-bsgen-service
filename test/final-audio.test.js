import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { renderFinalAudio } from "../src/pipeline/final-audio.js";
import { buildManifest } from "../src/pipeline/manifest.js";

// Both the normal repository runner and node --test execute these actual codec cases.
const { suite, test } = process.argv[1]?.endsWith("/final-audio.test.js")
  ? { suite() {}, test: (await import("node:test")).test }
  : await import("../scripts/run-tests.js");
const run = promisify(execFile);
const rate = 48000;
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

async function fixture(fn, codec = "pcm_s16le") {
  const dir = await mkdtemp(join(tmpdir(), "aerobeat-final-audio-"));
  try {
    const audio = join(dir, codec === "libvorbis" ? "original.ogg" : "original.wav");
    await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i",
      `sine=frequency=440:sample_rate=${rate}:duration=0.6`, "-c:a", codec, audio]);
    const manifest = await buildManifest({
      ref: { provider: "beatsaver", mapId: "synthetic" }, archiveSha256: "archive-id",
      sourceEntry: "song.wav", sourceAudioPath: audio, songFilename: "song.egg",
      edits: { leadSeconds: 0.15, gainDb: 0 },
    });
    // Existing chart-aligned analysis must remain identical, even after edits become zero.
    manifest.musicalAnalysis = { schema: "bsgen.musical-analysis", schemaVersion: 1,
      events: [{ sourceSeconds: 0.2, chartSeconds: 0.35 }] };
    await fn({ dir, audio, manifest });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function decode(path) {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", path, "-f", "f32le",
    "-acodec", "pcm_f32le", "-ac", "1", "-ar", String(rate), "pipe:1"], { encoding: "buffer" });
  return Array.from({ length: stdout.length / 4 }, (_, i) => stdout.readFloatLE(i * 4));
}
function rms(samples, start, end) {
  const slice = samples.slice(Math.round(start * rate), Math.round(end * rate));
  assert.ok(slice.length > 0);
  return Math.sqrt(slice.reduce((sum, x) => sum + x * x, 0) / slice.length);
}
async function finalSamples(result, dir, name = "delivered.ogg") {
  const path = join(dir, name);
  await writeFile(path, result.bytes);
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries",
    "stream=codec_name:format=format_name,duration", "-of", "json", path]);
  const probe = JSON.parse(stdout);
  assert.equal(probe.streams[0].codec_name, "vorbis");
  assert.equal(probe.format.format_name, "ogg");
  assert.equal(result.manifest.sourceDurationSeconds, Number(probe.format.duration));
  assert.equal(result.manifest.verify.kind, "sha256");
  assert.equal(result.manifest.verify.sha256, digest(result.bytes));
  return decode(path);
}

suite("server final audio");
  test("delivers decoded 150ms lead, final digest and unchanged aligned analysis without mutating input", async () => {
    await fixture(async ({ dir, audio, manifest }) => {
      const before = structuredClone(manifest);
      const result = await renderFinalAudio({ manifest, sourceAudioPath: audio, workDir: join(dir, "render") });
      const samples = await finalSamples(result, dir);
      assert.ok(rms(samples, 0, 0.13) < 0.0001, "added lead is silent");
      assert.ok(rms(samples, 0.17, 0.3) > 0.07, "tone starts after lead");
      const onset = samples.findIndex(x => Math.abs(x) > 0.01) / rate;
      assert.ok(Math.abs(onset - 0.15) < 0.01, `decoded onset ${onset}`);
      assert.ok(Math.abs(result.manifest.sourceDurationSeconds - 0.75) < 0.01);
      assert.equal(result.manifest.source.serverDelivered, true);
      assert.deepEqual(result.manifest.edits, { leadSeconds: 0, gainDb: 0 });
      assert.deepEqual(result.manifest.musicalAnalysis, before.musicalAnalysis);
      assert.deepEqual(manifest, before);
      assert.deepEqual(result.manifest.source, { ...before.source, serverDelivered: true });
      assert.equal(result.manifest.songFilename, before.songFilename);
      assert.equal(result.manifest.schema, before.schema);
      assert.equal(result.manifest.version, 1);
    });
  });

  test("concurrent renders of the same source and nonzero edits produce identical final bytes and SHA", async () => {
    await fixture(async ({ dir, audio, manifest }) => {
      const edited = { ...manifest, edits: { leadSeconds: 0.15, gainDb: 6 } };
      const [first, second] = await Promise.all(["render-a", "render-b"].map(name =>
        renderFinalAudio({ manifest: edited, sourceAudioPath: audio, workDir: join(dir, name) })));
      assert.equal(digest(first.bytes), digest(second.bytes));
      assert.deepEqual(first.bytes, second.bytes);
      assert.deepEqual(first.manifest.verify, second.manifest.verify);
      assert.equal(first.manifest.verify.sha256, digest(first.bytes));
    });
  });

  test("reuses bsgen gain in dB and its limiter, including attenuation", async () => {
    await fixture(async ({ dir, audio, manifest }) => {
      const original = await decode(audio);
      for (const gainDb of [-6, 6, 24]) {
        const result = await renderFinalAudio({ manifest: { ...manifest, edits: { leadSeconds: 0, gainDb } },
          sourceAudioPath: audio, workDir: join(dir, `gain-${gainDb}`) });
        const samples = await finalSamples(result, dir, `gain-${gainDb}.ogg`);
        const ratio = rms(samples, 0.1, 0.5) / rms(original, 0.1, 0.5);
        if (gainDb !== 24) {
          assert.ok(Math.abs(ratio - 10 ** (gainDb / 20)) < 0.04, `gain ${gainDb}: ratio ${ratio}`);
        } else {
          assert.ok(rms(samples, 0.1, 0.5) > 0.5, "large gain remains audible");
          assert.ok(Math.max(...samples.map(Math.abs)) < 0.95, "0.891 limiter prevents clipping (allow Vorbis overshoot)");
        }
      }
    });
  });

  test("zero-edit Vorbis and already delivered final input pass through byte-for-byte, never double-edit", async () => {
    await fixture(async ({ dir, audio, manifest }) => {
      const zero = { ...manifest, edits: { leadSeconds: 0, gainDb: 0 } };
      const result = await renderFinalAudio({ manifest: zero, sourceAudioPath: audio, workDir: join(dir, "pass") });
      assert.deepEqual(Buffer.from(result.bytes), await readFile(audio));
      await finalSamples(result, dir);
    }, "libvorbis");
    await fixture(async ({ dir, audio, manifest }) => {
      const first = await renderFinalAudio({ manifest, sourceAudioPath: audio, workDir: join(dir, "first") });
      const finalPath = join(dir, "first-delivered.ogg");
      await writeFile(finalPath, first.bytes);
      const second = await renderFinalAudio({ manifest: first.manifest, sourceAudioPath: finalPath, workDir: join(dir, "second") });
      assert.deepEqual(second.bytes, first.bytes);
      assert.deepEqual(second.manifest, first.manifest);
      await finalSamples(second, dir);
    });
  });

  test("refuses a mismatched original instead of blessing incorrect final audio", async () => {
    await fixture(async ({ dir, audio, manifest }) => {
      await assert.rejects(renderFinalAudio({ manifest: { ...manifest, verify: { kind: "sha256", sha256: "0".repeat(64) } },
        sourceAudioPath: audio, workDir: join(dir, "wrong") }), { code: "audio_mismatch" });
    });
  });
