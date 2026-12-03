// Focused, lightweight domain + real filesystem-store checks. No ffmpeg, GPU or network.
// Run: node --test test/music-shared.js
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { createMusic } from "../src/domain/music.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalTakedownStore } from "../src/local/takedown-store.js";
import { createLocalSocialStore, createLocalSettingsStore, createLocalPickStore } from "../src/local/settings-picks.js";
import { createLibraryUploadProvider } from "../src/providers/library-upload.js";

const audio = Buffer.from("OggS lightweight fixture; storage checks do not decode audio");
const sha = createHash("sha256").update(audio).digest("hex");
const key = `song-audio/${sha}`;
const body = { sha256: sha, bytes: audio.length, ext: "mp3", attest: true, title: "Fixture" };
const code = (expected) => (e) => e.code === expected;

async function harness(t, featureOptions = { sharedSongAudio: true }) {
  const root = await mkdtemp(join(tmpdir(), "music-shared-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const blobs = createLocalBlobStore({ root: join(root, "blobs") });
  const social = createLocalSocialStore({ root });
  const settings = createLocalSettingsStore({ root });
  const picks = createLocalPickStore({ root });
  const takedowns = createLocalTakedownStore({ root: join(root, "takedowns") });
  const deletes = [];
  const observedBlobs = { ...blobs, async delete(k) { deletes.push(k); await blobs.delete(k); } };
  // The only fake boundary is compute: these cases exercise audio ownership, not charts.
  const pipeline = { async submit() { return { state: "done" }; }, async jobStatus() { return { state: "done" }; } };
  const files = { async presignPut(k) { return k; }, async presignGet(k) { return `get:${k}`; } };
  const options = { blobs: observedBlobs, social, settings, picks, takedowns, pipeline, files, ...featureOptions };
  const music = createMusic(options);
  const upload = async (owner) => {
    const pre = await music.startUpload(owner, "paid", body);
    assert.match(pre.uploadUrl, new RegExp(`^library-staging/${owner}/${sha}/[0-9a-f]{32}$`));
    await blobs.put(pre.uploadUrl, audio);
    const done = await music.completeUpload(owner, sha, 1);
    assert.equal(await blobs.has(pre.uploadUrl), false, "staging removed after promotion");
    return done;
  };
  const meta = async () => JSON.parse(Buffer.from(await blobs.get(`upload-meta/${sha}.json`)).toString());
  const tombstone = () => takedowns.put({ provider: "upload", mapId: sha, reason: "dmca", actor: "test", createdAt: new Date().toISOString() });
  return { blobs, social, settings, picks, takedowns, music, upload, meta, tombstone, deletes, options };
}

test("default OFF preserves private uploads, YouTube, reads/retry and per-owner deletion without promotion", async (t) => {
  const h = await harness(t, {}); // Deliberately omit sharedSongAudio: production default is OFF.
  await h.upload("alice"); await h.upload("bob");
  for (const owner of ["alice", "bob"]) {
    const privateKey = `library-audio/${owner}/${sha}.ogg`;
    assert.equal((await h.social.get(`ath#${owner}`, `music#${sha}`)).objectKey, privateKey);
    assert.equal(await h.music.audioUrl(owner, sha), `get:${privateKey}`);
    assert.equal(await h.blobs.has(privateKey), true);
  }
  const old = await h.social.get("ath#alice", `music#${sha}`);
  await h.social.put("ath#alice", `music#${sha}`, { ...old, state: "failed" });
  assert.equal((await h.music.retry("alice", sha, 1)).state, "ready");
  assert.equal(await h.blobs.has(old.objectKey), true, "reading/retrying old library bytes never migrates or deletes them");
  const id = "abcdefghijk";
  await h.blobs.put(`relay-audio/${id}/audio.ogg`, audio);
  await h.blobs.put(`relay-audio/${id}/meta.json`, Buffer.from(JSON.stringify({ file: "audio.ogg" })));
  assert.equal((await h.music.addYouTube("charlie", "paid", { url: id, attest: true }, 1)).state, "ready");
  assert.equal(await h.music.audioUrl("charlie", sha), `get:library-audio/charlie/${sha}.ogg`);
  assert.deepEqual(await h.blobs.list("song-audio/"), [], "default mode never ingests shared audio");
  await h.music.remove("alice", sha);
  assert.equal(await h.blobs.has(old.objectKey), false);
  assert.equal(await h.music.audioUrl("bob", sha), `get:library-audio/bob/${sha}.ogg`);
  assert.equal(await h.blobs.has((await h.meta()).objectKey), true);
  const removed = await h.music.forDmca.markRemoved(sha, { noticeId: "private-default" });
  assert.equal(removed.deleted.length, 2, "DMCA still deletes both remaining private copies");
});

test("OFF does not deliver a previously shared entry without clearance", async (t) => {
  const h = await harness(t);
  await h.upload("alice");
  const { sharedSongAudio: _enabled, ...defaultOptions } = h.options;
  await assert.rejects(createMusic(defaultOptions).audioUrl("alice", sha), code("audio_unavailable"));
});

test("duplicate owners use one durable object; removal preserves the other and a valid provider pointer", async (t) => {
  const h = await harness(t);
  await h.upload("alice"); await h.upload("bob");
  assert.deepEqual((await h.blobs.list("song-audio/")).map((x) => x.key), [key]);
  assert.deepEqual(await h.blobs.list("library-staging/"), []);
  for (const owner of ["alice", "bob"]) {
    const e = await h.social.get(`ath#${owner}`, `music#${sha}`);
    assert.equal(e.objectKey, key); assert.equal(e.ext, "ogg", "format comes from bytes, not filename");
    assert.equal(await h.music.audioUrl(owner, sha), `get:${key}`);
    assert.equal((await h.music.view(owner, "paid", 1)).usage.bytes, audio.length, "each owner is charged full logical bytes");
  }
  await assert.rejects(h.music.audioUrl("stranger", sha), code("forbidden_tier"));
  await h.music.remove("alice", sha);
  assert.equal(await h.music.audioUrl("bob", sha), `get:${key}`);
  assert.equal((await h.meta()).objectKey, key);
  // Exercise the actual worker provider's resolution and verified byte-read boundary.
  const provider = createLibraryUploadProvider({ blobs: h.blobs });
  assert.equal((await provider.resolve({ provider: "upload", mapId: sha })).archiveDigest, sha);
  const fetched = await provider.audio({ provider: "upload", mapId: sha });
  try { assert.deepEqual(await readFile(fetched.path), audio); } finally { await fetched.dispose(); }
  await h.music.remove("bob", sha);
  assert.equal(await h.blobs.get(`upload-meta/${sha}.json`), null, "last reference leaves no dangling pointer");
  assert.equal(await h.blobs.has(key), true, "shared bytes retained for other providers/concurrent ownership");
  await assert.rejects(h.music.audioUrl("bob", sha), code("forbidden_tier"));
});

test("mismatched or reused presigned staging PUT cannot clobber validated shared bytes", async (t) => {
  const h = await harness(t);
  await h.upload("alice");
  const bad = await h.music.startUpload("mallory", "paid", body);
  await h.blobs.put(bad.uploadUrl, Buffer.alloc(audio.length, 120));
  await assert.rejects(h.music.completeUpload("mallory", sha, 1), code("invalid_request"));
  assert.deepEqual(Buffer.from(await h.blobs.get(key)), audio);
  assert.equal(await h.blobs.has(bad.uploadUrl), false);
  assert.equal(await h.social.get("ath#mallory", `music#${sha}`), null);
  assert.equal((await h.meta()).objectKey, key);
  const good = await h.music.startUpload("bob", "paid", body);
  await h.blobs.put(good.uploadUrl, audio);
  await h.music.completeUpload("bob", sha, 1);
  await h.blobs.put(good.uploadUrl, Buffer.alloc(audio.length, 120)); // still-live URL replay
  await h.music.completeUpload("bob", sha, 1);
  assert.deepEqual(Buffer.from(await h.blobs.get(key)), audio);
  assert.equal(await h.music.audioUrl("alice", sha), `get:${key}`);
});

test("global tombstone denies owner and friend's reference before entry flags; DMCA deletes shared bytes once", async (t) => {
  const h = await harness(t);
  await h.upload("alice"); await h.upload("bob");
  await h.social.put("ath#friend", "friend#alice", { since: "test" });
  await h.social.put("ath#alice", "friend#friend", { since: "test" });
  const p = await h.music.createPlaylist("alice", "paid", { title: "Shared", songs: [{ provider: "upload", mapId: sha }] });
  await h.music.setShares("alice", "paid", p.id, { friends: ["friend"] });
  assert.equal(await h.music.audioUrl("friend", sha), `get:${key}`);
  const pending = await h.music.startUpload("pending", "paid", body);
  await h.blobs.put(pending.uploadUrl, audio);
  await h.tombstone();
  for (const owner of ["alice", "bob", "friend"]) await assert.rejects(h.music.audioUrl(owner, sha), code("taken_down"));
  await assert.rejects(h.music.completeUpload("pending", sha, 1), code("taken_down"));
  await assert.rejects(h.music.startUpload("new", "paid", body), code("taken_down"));
  const out = await h.music.forDmca.markRemoved(sha, { noticeId: "notice" });
  assert.equal(h.deletes.filter((k) => k === key).length, 1);
  assert.equal(out.deleted.filter((x) => x.key === key).length, 1);
  assert.equal(await h.blobs.has(key), false);
  assert.equal(await h.blobs.has(`upload-meta/${sha}.json`), false);
  for (const owner of ["alice", "bob", "pending"]) assert.equal((await h.social.get(`ath#${owner}`, `music#${sha}`)).removed.noticeId, "notice");
});

test("legacy per-owner objects stay readable and promote lazily; removing legacy pointer repairs it first", async (t) => {
  const h = await harness(t);
  for (const owner of ["alice", "bob"]) {
    const objectKey = `library-audio/${owner}/${sha}.mp3`;
    const e = { sha, song: `upload:${sha}`, objectKey, ext: "mp3", bytes: audio.length, state: "ready", title: owner, addedAt: new Date().toISOString() };
    await h.blobs.put(objectKey, audio);
    await h.social.put(`ath#${owner}`, `music#${sha}`, e);
    await h.social.put(`music#${sha}`, `own#${owner}`, { addedAt: e.addedAt });
    await h.blobs.put(`upload-meta/${sha}.json`, Buffer.from(JSON.stringify(e)));
  }
  await h.music.remove("bob", sha);
  assert.equal((await h.meta()).objectKey, `library-audio/alice/${sha}.mp3`);
  assert.equal(await h.blobs.has((await h.meta()).objectKey), true);
  assert.equal(await h.blobs.has(key), false, "no bulk migration during removal");
  assert.equal(await h.music.audioUrl("alice", sha), `get:${key}`);
  assert.equal((await h.meta()).ext, "ogg");
  assert.equal(await h.blobs.has(`library-audio/alice/${sha}.mp3`), false);
  const restoredMusic = createMusic(h.options); // persisted entries, not in-memory ownership
  assert.equal(await restoredMusic.audioUrl("alice", sha), `get:${key}`);
});

test("simultaneous legacy owner/friend reads survive another request deleting the old object", async (t) => {
  const h = await harness(t);
  const legacyKey = `library-audio/alice/${sha}.ogg`;
  const e = { sha, song: `upload:${sha}`, objectKey: legacyKey, ext: "ogg", bytes: audio.length, state: "ready", title: "Legacy", addedAt: new Date().toISOString() };
  await h.blobs.put(legacyKey, audio);
  await h.social.put("ath#alice", `music#${sha}`, e);
  await h.social.put("ath#friend", "friend#alice", { since: "test" });
  await h.social.put("ath#alice", "friend#friend", { since: "test" });
  const p = await h.music.createPlaylist("alice", "paid", { title: "Shared", songs: [{ provider: "upload", mapId: sha }] });
  await h.music.setShares("alice", "paid", p.id, { friends: ["friend"] });
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const get = h.options.blobs.get;
  let first = true;
  h.options.blobs.get = async (k) => {
    if (k === legacyKey && first) {
      first = false;
      entered.resolve();
      await release.promise;
    }
    return get(k);
  };
  const ownerUrl = h.music.audioUrl("alice", sha);
  await entered.promise; // Owner has the old entry, but hasn't read its bytes yet.
  try {
    assert.equal(await h.music.audioUrl("friend", sha), `get:${key}`);
    assert.equal(await h.blobs.has(legacyKey), false, "friend completed migration while owner was paused");
  } finally { release.resolve(); }
  assert.equal(await ownerUrl, `get:${key}`, "stale owner read uses the promoted entry");
});

test("legacy read fallback still rejects a takedown or a removed owner reference", async (t) => {
  for (const change of ["tombstone", "remove-reference", "missing-canonical"]) {
    const h = await harness(t);
    const legacyKey = `library-audio/alice/${sha}.ogg`;
    const e = { sha, song: `upload:${sha}`, objectKey: legacyKey, ext: "ogg", bytes: audio.length, state: "ready" };
    await h.social.put("ath#alice", `music#${sha}`, e);
    await h.blobs.put(key, audio);
    const get = h.options.blobs.get;
    h.options.blobs.get = async (k) => {
      if (k !== legacyKey) return get(k);
      await h.social.put("ath#alice", `music#${sha}`, { ...e, objectKey: key });
      if (change === "tombstone") await h.tombstone();
      else if (change === "remove-reference") await h.social.del("ath#alice", `music#${sha}`);
      else await h.blobs.delete(key);
      return null;
    };
    await assert.rejects(h.music.audioUrl("alice", sha), code(change === "tombstone" ? "taken_down" : "audio_unavailable"), change);
  }
});

test("YouTube and upload bytes deduplicate; relay format is sniffed and global video tombstone is rechecked", async (t) => {
  const h = await harness(t);
  await h.upload("alice");
  const id = "abcdefghijk";
  await h.blobs.put(`relay-audio/${id}/audio.mp3`, audio);
  await h.blobs.put(`relay-audio/${id}/meta.json`, Buffer.from(JSON.stringify({ file: "audio.mp3" })));
  await h.music.addYouTube("bob", "paid", { url: id, attest: true }, 1);
  assert.equal((await h.social.get("ath#bob", `music#${sha}`)).ext, "ogg");
  assert.equal(await h.music.audioUrl("bob", sha), `get:${key}`);
  assert.equal((await h.blobs.list("song-audio/")).length, 1);
  await h.takedowns.put({ provider: "youtube", mapId: id, reason: "dmca", actor: "test", createdAt: new Date().toISOString() });
  await assert.rejects(h.music.audioUrl("bob", sha), code("taken_down"));
  assert.equal(await h.music.audioUrl("alice", sha), `get:${key}`, "upload digest is not globally tombstoned by a video-only tombstone");
});

test("rights, strikes, full logical quotas and invalid audio still gate shared uploads", async (t) => {
  const h = await harness(t);
  await h.upload("alice");
  await assert.rejects(h.music.startUpload("bob", "paid", { ...body, attest: false }), code("invalid_request"));
  await assert.rejects(h.music.startUpload("bob", "paid", body, { uploadsAllowed: async () => ({ allowed: false }) }), code("uploads_disabled"));
  await assert.rejects(h.music.startUpload("bob", "free", body), code("forbidden_tier"));
  await h.settings.set({ "music.paid.maxBytes": audio.length - 1 });
  await assert.rejects(h.music.startUpload("bob", "paid", body), code("quota_exhausted"));
  await h.settings.set({ "music.paid.maxBytes": 1000 });
  const badBytes = Buffer.from("not audio");
  const badSha = createHash("sha256").update(badBytes).digest("hex");
  const pre = await h.music.startUpload("bob", "paid", { ...body, sha256: badSha, bytes: badBytes.length });
  await h.blobs.put(pre.uploadUrl, badBytes);
  await assert.rejects(h.music.completeUpload("bob", badSha, 1), code("invalid_request"));
  assert.equal(await h.blobs.has(`song-audio/${badSha}`), false);
});
