import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { suite, test, expectCode } from "../scripts/run-tests.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalWorkoutRecordingMedia } from "../src/local/workout-recording-media.js";

const run = promisify(execFile);
const MIME = "video/webm";
async function fixture(fn, options = {}) {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-media-test-"));
  try {
    const blobs = createLocalBlobStore({ root });
    const media = createLocalWorkoutRecordingMedia({ blobs, origin: "http://127.0.0.1:8080", ...options });
    await fn({ blobs, media });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
async function video(audio = false) {
  // Piped WebM has no seekable duration header, just like a live recorder.
  const { stdout } = await run("/usr/bin/ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=size=64x64:rate=10", ...(audio ? ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=8000"] : []), "-t", "0.8", "-c:v", "libvpx", "-threads", "1", ...(audio ? ["-c:a", "libopus"] : ["-an"]), "-f", "webm", "pipe:1"], { encoding: "buffer", timeout: 15_000, maxBuffer: 1024 * 1024 });
  return stdout;
}
const path = (url) => new URL(url).pathname;
const put = (media, url, body, mimeType = MIME) => media.handle({ method: "PUT", path: path(url), headers: { "Content-Type": mimeType }, body });
const get = (media, url) => media.handle({ method: "GET", path: path(url) });

suite("local workout recording media");
test("opaque per-process capabilities enforce method, exact bytes/type, expiry and same-byte retries", async () => {
  let clock = 1000;
  await fixture(async ({ blobs, media }) => {
    const key = "private/athlete-secret/front/chunk";
    const body = Uint8Array.of(1, 2, 3);
    const cap = await media.presignPut(key, body.length, MIME);
    assert.equal(cap.expiresAt, clock + 300_000);
    assert.ok(!cap.uploadUrl.includes("private") && !cap.uploadUrl.includes("athlete-secret"));
    assert.equal((await get(media, cap.uploadUrl)).status, 405);
    assert.equal((await put(media, cap.uploadUrl, body, "video/mp4")).status, 400);
    assert.equal((await put(media, cap.uploadUrl, Uint8Array.of(1))).status, 400);
    assert.equal((await put(media, cap.uploadUrl, "123")).status, 400);
    const results = await Promise.all([put(media, cap.uploadUrl, body), put(media, cap.uploadUrl, Uint8Array.of(3, 2, 1))]);
    assert.deepEqual(results.map((r) => r.status), [204, 409]);
    assert.equal((await put(media, cap.uploadUrl, body)).status, 204);
    assert.deepEqual(await blobs.get(key), body);
    const other = createLocalWorkoutRecordingMedia({ blobs, origin: "http://127.0.0.1:8080" });
    assert.equal((await put(other, cap.uploadUrl, body)).status, 403);
    const read = await media.presignGet(key, MIME);
    clock = cap.expiresAt;
    assert.equal((await put(media, cap.uploadUrl, body)).status, 403);
    assert.equal((await get(media, read.url)).status, 403);
  }, { now: () => clock });
});

test("GET reads current blob without bearer and deletion revokes read and pending write URLs", async () => {
  await fixture(async ({ media, blobs }) => {
    const key = "secret/video";
    await blobs.put(key, Uint8Array.of(8, 9));
    const read = await media.presignGet(key, MIME);
    const write = await media.presignPut(key, 2, MIME);
    const response = await get(media, read.url);
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, Uint8Array.of(8, 9));
    assert.equal(response.headers["cache-control"], "no-store");
    await blobs.delete(key);
    assert.equal((await get(media, read.url)).status, 404);
    await blobs.put(key, Uint8Array.of(6, 7));
    assert.deepEqual((await get(media, read.url)).body, Uint8Array.of(6, 7));
    await media.delete(key);
    assert.equal((await get(media, read.url)).status, 403);
    assert.equal((await put(media, write.uploadUrl, Uint8Array.of(8, 9))).status, 403);
    assert.equal(await blobs.get(key), null);
    assert.equal(await media.handle({ method: "GET", path: "/unrelated" }), null);
    assert.equal((await media.handle({ method: "GET", path: "/local-workout-media/" })).status, 403);
  });
});

test("synchronous revocation blocks an admitted PUT awaiting storage even when deletion fails", async () => {
  await fixture(async ({ blobs }) => {
    let release;
    let admitted;
    const started = new Promise((resolve) => { admitted = resolve; });
    const blocked = new Promise((resolve) => { release = resolve; });
    const media = createLocalWorkoutRecordingMedia({
      origin: "http://127.0.0.1:8080",
      blobs: { ...blobs, async get(key) { admitted(); await blocked; return blobs.get(key); }, async delete() { throw new Error("synthetic deletion failure"); } },
    });
    const read = await media.presignGet("pending", MIME);
    const write = await media.presignPut("pending", 2, MIME);
    const uploading = put(media, write.uploadUrl, Uint8Array.of(8, 9));
    await started;
    // delete must revoke NOW, not once it reaches the serialized storage queue.
    const deleting = media.delete("pending");
    const rejectedDelete = assert.rejects(deleting, /synthetic deletion failure/);
    release();
    assert.equal((await uploading).status, 403);
    await rejectedDelete;
    assert.equal(await blobs.get("pending"), null);
    assert.equal((await get(media, read.url)).status, 403);
    assert.equal((await put(media, write.uploadUrl, Uint8Array.of(8, 9))).status, 403);
    // Standalone revoke also denies both kinds of URL without deleting bytes.
    await blobs.put("kept", Uint8Array.of(1));
    const retainedRead = await media.presignGet("kept", MIME);
    const retainedWrite = await media.presignPut("kept", 1, MIME);
    assert.equal(media.revoke("kept"), undefined);
    assert.equal((await get(media, retainedRead.url)).status, 403);
    assert.equal((await put(media, retainedWrite.uploadUrl, Uint8Array.of(1))).status, 403);
    assert.deepEqual(await blobs.get("kept"), Uint8Array.of(1));
  });
});

test("real silent WebM fragments assemble in declared order as one continuous stream", async () => {
  const bytes = await video();
  const cut = Math.floor(bytes.length / 3);
  const chunks = [bytes.subarray(0, cut), bytes.subarray(cut, 2 * cut), bytes.subarray(2 * cut)];
  await fixture(async ({ media, blobs }) => {
    // Deliberately use non-lexical object names and non-container chunk boundaries.
    const keys = ["z-start", "a-middle", "m-end"];
    for (let i = 0; i < keys.length; i++) await blobs.put(keys[i], chunks[i]);
    const result = await media.assemble({ keys, key: "complete", mimeType: MIME, maxDurationMs: 1000 });
    assert.equal(result.bytes, bytes.length);
    assert.ok(result.durationMs >= 700 && result.durationMs <= 1000, String(result.durationMs));
    assert.deepEqual(Buffer.from(await blobs.get("complete")), bytes);
    await assert.rejects(() => media.assemble({ keys: [...keys].reverse(), key: "wrong-order", mimeType: MIME, maxDurationMs: 1000 }));
    assert.equal(await blobs.get("wrong-order"), null);
    await expectCode(() => media.assemble({ keys, key: "too-long", mimeType: MIME, maxDurationMs: 100 }), "invalid_request");
    assert.equal(await blobs.get("too-long"), null);
  });
});

test("actual audio track is rejected even with a video MIME declaration", async () => {
  const bytes = await video(true);
  await fixture(async ({ blobs, media }) => {
    await blobs.put("audio", bytes);
    await expectCode(() => media.assemble({ keys: ["audio"], key: "rejected", mimeType: MIME, maxDurationMs: 2000 }), "invalid_request");
    assert.equal(await blobs.get("rejected"), null);
  });
});

test("audio-only media has no valid video stream", async () => {
  const { stdout } = await run("/usr/bin/ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=8000", "-t", "0.2", "-c:a", "libopus", "-f", "webm", "pipe:1"], { encoding: "buffer", timeout: 15_000, maxBuffer: 1024 * 1024 });
  await fixture(async ({ media, blobs }) => {
    await blobs.put("sound", stdout);
    await expectCode(() => media.assemble({ keys: ["sound"], key: "output", mimeType: MIME, maxDurationMs: 1000 }), "invalid_request");
    assert.equal(await blobs.get("output"), null);
  });
});

test("missing, invalid and unprobeable media never publishes output", async () => {
  await fixture(async ({ blobs, media }) => {
    const args = { keys: ["missing"], key: "output", mimeType: MIME, maxDurationMs: 1000 };
    await expectCode(() => media.assemble(args), "invalid_request");
    await blobs.put("missing", Uint8Array.of(1, 2, 3));
    await expectCode(() => media.assemble(args), "unsupported_format");
    assert.equal(await blobs.get("output"), null);
  });
});
