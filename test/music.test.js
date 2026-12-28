// @ts-check
// My Music through the real pipeline and API on local stores (plan .plans/2026-12-02-my-music.md).
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import { writeFakePackage } from "./helpers/fake-package.js";
import { createLocalBlobStore } from "../src/local/blob-store.js";
import { createLocalCatalogStore } from "../src/local/catalog-store.js";
import { createLocalQueueStore } from "../src/local/queue-store.js";
import { createLocalUsageStore } from "../src/local/usage-store.js";
import { createLocalTakedownStore } from "../src/local/takedown-store.js";
import { createLocalSettingsStore, createLocalPickStore, createLocalSocialStore } from "../src/local/settings-picks.js";
import { createLibraryUploadProvider } from "../src/providers/library-upload.js";
import { createPipeline } from "../src/pipeline/generate.js";
import { createPermissiveGate } from "../src/pipeline/gate.js";
import { createMusic } from "../src/domain/music.js";
import { createApi } from "../src/api/handler.js";
import { createDmca } from "../src/domain/dmca.js";
import { createPlaylists } from "../src/domain/playlists.js";
import { createLocalPlaylistStore } from "../src/local/settings-picks.js";

const run = promisify(execFile);
const RECIPE = { bsgenVersion: "1.5.3", weightsHash: "a".repeat(64) };
const sha = (/** @type {Uint8Array} */ b) => createHash("sha256").update(b).digest("hex");

/** @param {string} dir @param {number} hz */
async function tone(dir, hz) {
  const p = join(dir, `t${hz}.ogg`);
  await run("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=${hz}:duration=300`, "-c:a", "libvorbis", p]);
  return new Uint8Array(await readFile(p));
}

async function harness() {
  const root = await mkdtemp(join(tmpdir(), "aerobeat-music-"));
  const blobs = createLocalBlobStore({ root: join(root, "b") });
  const takedowns = createLocalTakedownStore({ root: join(root, "t") });
  const pipeline = createPipeline({
    blobs, catalog: createLocalCatalogStore({ root: join(root, "c") }), queue: createLocalQueueStore({ root: join(root, "q") }), takedowns,
    compute: { async run() { return { packagePath: await writeFakePackage(join(root, "out"), "p"), elapsedMs: 1, bsgenVersion: "1.5.3" }; },
      async capacity() { return { available: true, devices: 1 }; }, async weightsHash() { return "a".repeat(64); } },
    providers: { upload: createLibraryUploadProvider({ blobs }) }, gate: createPermissiveGate(), workDir: join(root, "w"), converter: { converterVersion: "1.0.0", profileHash: "p" },
    versions: { stable: { version: "1.5.3", weightsHash: "a".repeat(64) }, preview: null, legacy: null },
  });
  const social = createLocalSocialStore({ root }), settings = createLocalSettingsStore({ root }), picks = createLocalPickStore({ root });
  // Presigned URLs stand in as "url:<key>"; the browser PUT is a direct blob write.
  const files = { presignPut: async (/** @type {string} */ k, /** @type {number} */ n) => `put:${k}:${n}`, presignGet: async (/** @type {string} */ k) => `get:${k}` };
  const music = createMusic({ social, blobs, files, pipeline, picks, settings, takedowns });
  const inbox = /** @type {any[]} */ ([]);
  let strikes = 0;
  const dmca = { accountStatus: async () => ({ terminated: false }), uploadsAllowed: async () => ({ allowed: strikes < 3, strikes, limit: 3 }), notifyInbox: async (/** @type {string} */ a, /** @type {any} */ m) => { inbox.push({ a, ...m }); } };
  const who = /** @type {Record<string, any>} */ ({ paid: { subject: "paid", tier: "paid", verified: true }, paid2: { subject: "paid2", tier: "paid", verified: true }, free: { subject: "free", tier: "free", verified: true }, stranger: { subject: "stranger", tier: "free", verified: true } });
  const api = createApi({ pipeline, picks, settings, music, dmca, usage: createLocalUsageStore({ root: join(root, "u") }), resolveIdentity: async (t) => who[t ?? ""] ?? null });
  const call = (/** @type {string} */ method, /** @type {string} */ path, /** @type {string | null} */ tok, /** @type {any} */ body, /** @type {any} */ query) =>
    api.handle({ method, path, query, headers: tok ? { authorization: `Bearer ${tok}` } : {}, body });
  /** Browser upload: presign, PUT the bytes, complete. */
  const upload = async (/** @type {string} */ tok, /** @type {Uint8Array} */ bytes, extra = {}) => {
    const r = await call("POST", "/v1/music/uploads", tok, { sha256: sha(bytes), bytes: bytes.byteLength, ext: "ogg", title: "Song", artist: "Me", attest: true, ...extra });
    if (r.status !== 201) return r;
    await blobs.put(`library-audio/${tok}/${sha(bytes)}.ogg`, bytes);
    return call("POST", `/v1/music/uploads/${sha(bytes)}/complete`, tok);
  };
  const befriend = async (/** @type {string} */ a, /** @type {string} */ b) => { await social.put(`ath#${a}`, `friend#${b}`, { since: "x" }); await social.put(`ath#${b}`, `friend#${a}`, { since: "x" }); };
  return { root, blobs, social, settings, pipeline, takedowns, music, call, upload, befriend, inbox, setStrikes: (/** @type {number} */ n) => { strikes = n; } };
}

suite("my music");

test("paid upload: attest, presign, complete, charts generate, owner-only playback, shared chart cache", async () => {
  const h = await harness();
  const bytes = await tone(h.root, 440);
  assert.equal((await h.call("POST", "/v1/music/uploads", "paid", { sha256: sha(bytes), bytes: bytes.byteLength, ext: "ogg" })).status, 400, "the rights box is required");
  const pre = await h.call("POST", "/v1/music/uploads", "paid", { sha256: sha(bytes), bytes: bytes.byteLength, ext: "ogg", title: "Tone", attest: true });
  assert.equal(pre.status, 201);
  assert.equal(/** @type {any} */ (pre.body).uploadUrl, `put:library-audio/paid/${sha(bytes)}.ogg:${bytes.byteLength}`, "size-locked, per-athlete key");
  assert.equal((await h.call("POST", `/v1/music/uploads/${sha(bytes)}/complete`, "paid")).status, 404, "no file yet");
  await h.blobs.put(`library-audio/paid/${sha(bytes)}.ogg`, bytes);
  const done = await h.call("POST", `/v1/music/uploads/${sha(bytes)}/complete`, "paid");
  assert.equal(done.status, 200);
  assert.equal(/** @type {any} */ (done.body).state, "generating");
  const job = await h.pipeline.processNext({ leaseMs: 60_000 });
  assert.equal(job?.ok, true, String(job?.code));
  const view = /** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body);
  assert.equal(view.songs[0].state, "ready");
  assert.ok(view.songs[0].attestedAt, "attestation time recorded");
  assert.deepEqual(view.usage, { songs: 1, bytes: bytes.byteLength });
  assert.equal(view.limits.maxSongs, 500);
  // The package needs no extra pick; the bundle says the service delivers the audio, exact hash.
  const pkg = await h.call("GET", `/v1/maps/upload/${sha(bytes)}/package`, "paid", undefined, RECIPE);
  assert.equal(pkg.status, 200);
  const bundle = JSON.parse(new TextDecoder().decode(/** @type {Uint8Array} */ (pkg.body)));
  assert.equal(bundle.audioManifest.source.serverDelivered, true);
  assert.equal(bundle.audioManifest.verify.sha256, sha(bytes));
  assert.ok(bundle.packages.length);
  const { validateAuthoredPackage } = await import('@aerobeat/web-content-authoring');
  for (const { scoreMetadata, package: authored, packageHash } of bundle.packages) {
    assert.deepEqual(authored.song.audio, { filePath: bundle.songFilename, contentHash: `sha256:${sha(bytes)}` });
    const checked = await validateAuthoredPackage(authored);
    assert.ok(checked.valid);
    assert.equal(checked.packageHash, packageHash);
    for (const binding of bundle.musicalVariants?.chartBindings ?? []) {
      if (binding.packageId === authored.packageId) assert.equal(binding.packageHash, packageHash);
    }
    for (const input of ['xr', 'camera']) {
      const flow = scoreMetadata[input], boxing = scoreMetadata.boxing[input];
      assert.ok(flow.forward > 0 && boxing.selected > 0);
      assert.deepEqual(flow.selectedMs, flow.forwardMs);
      assert.deepEqual(boxing.forwardMs, flow.forwardMs);
      assert.equal(boxing.selectedMs.length, boxing.selected);
    }
  }
  assert.equal((await h.blobs.list("transient-audio/")).length, 0, "no 24 h transient copy for library songs");
  const a = await h.call("GET", `/v1/maps/upload/${sha(bytes)}/audio`, "paid");
  assert.equal(a.status, 302);
  assert.equal(/** @type {any} */ (a.headers).location, `get:library-audio/paid/${sha(bytes)}.ogg`);
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/audio`, "stranger")).status, 403, "other athletes can't stream it");
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/package`, "stranger", undefined, RECIPE)).status, 403);
  // A second athlete with the same file: own copy, chart shared (no new generation).
  const second = await h.upload("paid2", bytes);
  assert.equal(/** @type {any} */ (second.body).state, "ready");
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/audio`, "paid2")).headers?.location, `get:library-audio/paid2/${sha(bytes)}.ogg`);
});

test("free athletes can't upload or add links, but can save private playlists", async () => {
  const h = await harness();
  const bytes = await tone(h.root, 300);
  const r = await h.call("POST", "/v1/music/uploads", "free", { sha256: sha(bytes), bytes: bytes.byteLength, ext: "ogg", attest: true });
  assert.equal(r.status, 403);
  assert.equal(/** @type {any} */ (r.body).code, "forbidden_tier");
  assert.equal((await h.call("POST", "/v1/music/youtube", "free", { url: "https://youtu.be/dQw4w9WgXcQ", attest: true })).status, 403);
  assert.equal((await h.call("POST", "/v1/music/playlists", "free", { title: "x", songs: [] })).status, 201);
  assert.equal((await h.call("GET", "/v1/music", "free")).status, 200, "free athletes can see their (empty) library and shares");
  assert.equal((await h.call("GET", "/v1/music", null)).status, 401);
});

test("limits: song count, storage, file size, daily new-song cap, playlists, share fan-out", async () => {
  const h = await harness();
  await h.settings.set({ "music.paid.maxSongs": 1, "music.paid.maxPlaylists": 1, "music.paid.maxShareFriends": 1 });
  const one = await tone(h.root, 500), two = await tone(h.root, 600);
  assert.equal((await h.upload("paid", one)).status, 200);
  const full = await h.upload("paid", two);
  assert.equal(full.status, 429);
  assert.match(/** @type {any} */ (full.body).message, /library is full/);
  await h.settings.set({ "music.paid.maxSongs": 10, "music.paid.maxBytes": one.byteLength + 10 });
  assert.match(/** @type {any} */ ((await h.upload("paid", two)).body).message, /out of space/);
  await h.settings.set({ "music.paid.maxBytes": 1e9, "music.maxFileBytes": 10 });
  assert.equal((await h.upload("paid", two)).status, 400, "file too big");
  await h.settings.set({ "music.maxFileBytes": 1e8, "tiers.paid.dailyNewSongs": 1 });
  assert.match(/** @type {any} */ ((await h.upload("paid", two)).body).message, /new songs today/);
  const p = await h.call("POST", "/v1/music/playlists", "paid", { title: "Mine", songs: [{ provider: "upload", mapId: sha(one) }] });
  assert.equal(p.status, 201);
  assert.equal((await h.call("POST", "/v1/music/playlists", "paid", { title: "Two", songs: [] })).status, 201, "legacy count settings do not cap Pro playlists");
  await h.befriend("paid", "free"); await h.befriend("paid", "paid2");
  const id = /** @type {any} */ (p.body).id;
  assert.equal((await h.call("PUT", `/v1/music/playlists/${id}/shares`, "paid", { friends: ["free", "paid2"] })).status, 429, "max friends per playlist");
  assert.equal((await h.call("PUT", `/v1/music/playlists/${id}/shares`, "paid", { friends: ["stranger"] })).status, 400, "friends only");
  assert.equal((await h.call("POST", "/v1/music/playlists", "paid", { title: "x", songs: [{ provider: "upload", mapId: "f".repeat(64) }] })).status, 400, "private ownership still required");
});

test("share with a free friend: they see it, get the package and the owner's audio; unsharing and unfriending revoke", async () => {
  const h = await harness();
  const bytes = await tone(h.root, 700);
  await h.upload("paid", bytes);
  await h.pipeline.processNext({ leaseMs: 60_000 });
  const p = /** @type {any} */ ((await h.call("POST", "/v1/music/playlists", "paid", { title: "Cardio", songs: [{ provider: "upload", mapId: sha(bytes) }] })).body);
  await h.befriend("paid", "free");
  assert.equal((await h.call("PUT", `/v1/music/playlists/${p.id}/shares`, "paid", { friends: ["free"] })).status, 200);
  assert.equal(h.inbox[0]?.a, "free", "the friend gets an inbox note when the DMCA module provides one");
  const mine = /** @type {any} */ ((await h.call("GET", "/v1/music", "free")).body);
  assert.equal(mine.sharedWithMe.length, 1);
  assert.equal(mine.sharedWithMe[0].title, "Cardio");
  assert.equal((await h.call("GET", `/v1/music/shared/paid/${p.id}`, "free")).status, 200);
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/package`, "free", undefined, RECIPE)).status, 200);
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/audio`, "free")).headers?.location, `get:library-audio/paid/${sha(bytes)}.ogg`);
  assert.equal((await h.call("GET", `/v1/music/shared/paid/${p.id}`, "stranger")).status, 404);
  await h.call("PUT", `/v1/music/playlists/${p.id}/shares`, "paid", { friends: [] });
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/audio`, "free")).status, 403);
  await h.call("PUT", `/v1/music/playlists/${p.id}/shares`, "paid", { friends: ["free"] });
  await h.social.del("ath#free", "friend#paid"); await h.social.del("ath#paid", "friend#free");
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/music", "free")).body).sharedWithMe.length, 0, "no longer friends: the share is gone");
});

test("signed discovery, link playback and revocation use current owner visibility", async () => {
  const h = await harness(), bytes = await tone(h.root, 650);
  await h.upload("paid", bytes);
  assert.equal((await h.pipeline.processNext({ leaseMs: 60000 }))?.ok, true);
  const path = "/v1/music/playlists", song = { provider: "upload", mapId: sha(bytes) };
  const p = /** @type {any} */ ((await h.call("POST", path, "paid", { title: "Test", songs: [song] })).body);
  const link = `/v1/music/shared/paid/${p.id}`, edit = `${path}/${p.id}`;
  const browse = async () => /** @type {any} */ ((await h.call("GET", "/v1/music/public", "free")).body).playlists;
  const play = async (/** @type {string} */ athlete, /** @type {boolean} */ allowed) => {
    const map = `/v1/maps/upload/${song.mapId}`;
    assert.equal((await h.call("GET", `${map}/audio`, athlete)).status, allowed ? 302 : 403);
    assert.equal((await h.call("GET", `${map}/package`, athlete, undefined, RECIPE)).status, allowed ? 200 : 403);
  };
  assert.equal(p.visibility, "private");
  const library = /** @type {any} */ ((await h.call('GET', '/v1/music', 'paid')).body);
  const { songId } = library.songs[0];
  assert.match(songId, /^upload-[0-9a-f-]{36}$/);
  assert.equal(library.songs[0].visibility, 'private');
  assert.equal(p.songs[0].songId, songId);
  const access = (/** @type {string|null} */ viewer) => h.music.uploadAccess(songId, viewer);
  assert.equal(await access('paid'), 'public');
  assert.equal(await access(null), null);
  assert.equal(await h.music.uploadAccess(song.mapId, null), null);
  const copy = /** @type {any} */ ((await h.upload('paid2', bytes)).body);
  assert.notEqual(copy.songId, songId);
  assert.equal(await access('paid2'), null);
  assert.equal((await h.call("GET", "/v1/music/public", null)).status, 401);
  assert.equal((await h.call("GET", link, "free")).status, 404);
  assert.equal((await h.call("PUT", edit, "paid", { visibility: "other" })).status, 400);
  assert.equal((await h.call("PUT", edit, "paid2", { visibility: "public" })).status, 404);
  assert.equal((await h.call("PUT", edit, "paid", { visibility: "unlisted" })).status, 200);
  assert.deepEqual(await browse(), []);
  await play("free", false);
  const opened = /** @type {any} */ ((await h.call("GET", link, "free")).body);
  assert.equal(opened.visibility, "unlisted");
  assert.deepEqual(opened.songs[0], { ...song, songId, title: 'Song', artist: 'Me', visibility: 'unlisted' });
  assert.equal(await access('free'), 'public');
  assert.equal(await access('stranger'), null);
  assert.equal(opened.shares, undefined);
  await play("free", true);
  await play("stranger", false);
  await h.call("PUT", edit, "paid", { visibility: "private" });
  await play("free", false);
  assert.equal(await access('free'), null);
  await h.call("PUT", edit, "paid", { visibility: "public" });
  assert.equal(await access(null), 'public');
  assert.equal(await h.music.uploadAccess(copy.songId, null), null);
  assert.deepEqual((await browse()).map((/** @type {any} */ row) => row.id), [p.id]);
  assert.equal((await h.call("GET", link, "stranger")).status, 200);
  await play("stranger", true);
  await h.call("DELETE", edit, "paid");
  assert.deepEqual(await browse(), []);
  await play("stranger", false);
  assert.equal(await access(null), null);
  assert.equal(await access('paid'), 'public');
  await h.music.remove('paid', song.mapId);
  assert.equal(await access('paid'), null);
  assert.equal(await h.music.uploadAccess(copy.songId, 'paid2'), 'public');
});

test("YouTube link: relay fetch, then stored and generated like an upload", async () => {
  const h = await harness();
  const r = await h.call("POST", "/v1/music/youtube", "paid", { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "Clip", attest: true });
  assert.equal(r.status, 202);
  assert.ok(await h.blobs.has("relay-requests/dQw4w9WgXcQ.json"), "relay asked to fetch");
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body).songs[0].state, "fetching");
  const bytes = await tone(h.root, 800);
  await h.blobs.put("relay-audio/dQw4w9WgXcQ/audio.ogg", bytes);
  await h.blobs.put("relay-audio/dQw4w9WgXcQ/meta.json", new TextEncoder().encode(JSON.stringify({ id: "dQw4w9WgXcQ", title: "Relayed", uploader: "Up", durationSeconds: 30, file: "audio.ogg" })));
  const v = /** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body);
  assert.equal(v.songs.length, 1);
  assert.equal(v.songs[0].state, "generating");
  assert.equal(v.songs[0].source, "youtube");
  assert.equal(v.songs[0].title, "Clip");
  assert.equal(v.songs[0].sha, sha(bytes));
  assert.ok(await h.blobs.has(`library-audio/paid/${sha(bytes)}.ogg`), "stored in the athlete's library");
  assert.equal((await h.pipeline.processNext({ leaseMs: 60_000 }))?.ok, true);
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body).songs[0].state, "ready");
  assert.equal((await h.call("POST", "/v1/music/youtube", "paid", { url: "dQw4w9WgXcQ", attest: true })).status, 409, "already in the library");
});

test("YouTube link: relayed audio over the file or storage cap is refused, not stored or generated", async () => {
  const h = await harness();
  const bytes = await tone(h.root, 850);
  /** Relay the same audio for a video id. @param {string} id */
  const relay = async (id) => {
    await h.blobs.put(`relay-audio/${id}/audio.ogg`, bytes);
    await h.blobs.put(`relay-audio/${id}/meta.json`, new TextEncoder().encode(JSON.stringify({ id, title: "Big", file: "audio.ogg" })));
  };
  /** @param {string} id @param {RegExp} reason */
  const refused = async (id, reason) => {
    assert.equal((await h.call("POST", "/v1/music/youtube", "paid", { url: id, attest: true })).status, 202);
    await relay(id);
    const v = /** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body);
    const row = v.songs.find((/** @type {any} */ s) => s.youtubeId === id);
    assert.equal(row?.state, "failed", "the link stays visible as failed");
    assert.match(row.error, reason);
    assert.equal(await h.blobs.has(`library-audio/paid/${sha(bytes)}.ogg`), false, "no private copy kept");
    assert.equal(await h.blobs.has(`upload-meta/${sha(bytes)}.json`), false, "no generator pointer");
    assert.equal(await h.social.get("ath#paid", `music#${sha(bytes)}`), null, "no library entry");
    assert.equal(await h.pipeline.processNext({ leaseMs: 60_000 }), null, "nothing queued");
    assert.equal(v.usage.bytes, 0);
  };
  await h.settings.set({ "music.maxFileBytes": bytes.byteLength - 1 });
  await refused("aaaaaaaaaaa", /too big/);
  await h.settings.set({ "music.maxFileBytes": 1e8, "music.paid.maxBytes": bytes.byteLength - 1 });
  await refused("bbbbbbbbbbb", /out of space/);
  // A failed link doesn't hold a slot; with room again, the same audio is added once.
  await h.settings.set({ "music.paid.maxBytes": 1e9 });
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body).usage.songs, 0);
  await h.call("POST", "/v1/music/youtube", "paid", { url: "ccccccccccc", attest: true });
  await relay("ccccccccccc");
  const ok = /** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body);
  assert.equal(ok.songs.find((/** @type {any} */ s) => s.youtubeId === "ccccccccccc")?.state, "generating");
  assert.deepEqual(ok.usage, { songs: 1, bytes: bytes.byteLength });
  // The same audio again (another link) is the existing song: no second copy, no double charge, even at the cap.
  await h.settings.set({ "music.paid.maxBytes": bytes.byteLength });
  await h.call("POST", "/v1/music/youtube", "paid", { url: "ddddddddddd", attest: true });
  await relay("ddddddddddd");
  const same = /** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body);
  assert.equal(same.songs.filter((/** @type {any} */ s) => s.sha === sha(bytes)).length, 1);
  assert.equal(same.songs.some((/** @type {any} */ s) => s.youtubeId === "ddddddddddd" && s.state === "fetching"), false, "the pending link is settled");
  assert.deepEqual(same.usage, { songs: 1, bytes: bytes.byteLength });
});

test("a failed song can be retried and its maps made", async () => {
  const h = await harness();
  const bytes = await tone(h.root, 1200);
  await h.upload("paid", bytes);
  const e = await h.social.get("ath#paid", `music#${sha(bytes)}`);
  await h.social.put("ath#paid", `music#${sha(bytes)}`, { ...e, state: "failed", error: "unknown provider: upload" });
  const r = await h.call("POST", `/v1/music/${sha(bytes)}/retry`, "paid");
  assert.equal(r.status, 200);
  assert.equal(/** @type {any} */ (r.body).state, "generating");
  assert.equal((await h.pipeline.processNext({ leaseMs: 60_000 }))?.ok, true);
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body).songs[0].state, "ready");
});

test("owner edits song title and artist without quota; GET and playlists show it; others get 404", async () => {
  const h = await harness();
  const bytes = await tone(h.root, 950);
  await h.upload("paid", bytes);
  const s = sha(bytes), path = `/v1/music/${s}`;
  const p = /** @type {any} */ ((await h.call("POST", "/v1/music/playlists", "paid", { title: "L", songs: [{ provider: "upload", mapId: s }] })).body);
  const before = /** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body);
  assert.equal(before.canEditSongDetails, true);
  const ok = await h.call("PUT", path, "paid", { title: "  New Title  ", artist: " New Artist " });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { sha: s, title: "New Title", artist: "New Artist" });
  const after = /** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body);
  assert.equal(after.songs[0].title, "New Title");
  assert.equal(after.songs[0].artist, "New Artist");
  assert.equal(after.songs[0].songId, before.songs[0].songId);
  assert.equal(after.songs[0].state, before.songs[0].state);
  assert.deepEqual(after.usage, before.usage);
  const pl = after.playlists.find((/** @type {any} */ x) => x.id === p.id);
  assert.equal(pl.songs[0].title, "New Title");
  // Upper-case sha and an empty artist are accepted; omitted artist keeps the current one.
  assert.deepEqual((await h.call("PUT", `/v1/music/${s.toUpperCase()}`, "paid", { title: "T", artist: "" })).body, { sha: s, title: "T", artist: "" });
  assert.deepEqual((await h.call("PUT", path, "paid", { title: "T2" })).body, { sha: s, title: "T2", artist: "" });
  assert.equal((await h.call("PUT", path, "paid", { title: "x".repeat(128), artist: "y".repeat(128) })).status, 200);
  for (const bad of [{}, { title: "" }, { title: "   " }, { title: 5 }, { title: "x".repeat(129) }, { title: "ok", artist: "y".repeat(129) }, { title: "ok", artist: 7 }]) {
    assert.equal((await h.call("PUT", path, "paid", bad)).status, 400, JSON.stringify(bad).slice(0, 40));
  }
  assert.equal((await h.call("PUT", path, null, { title: "x" })).status, 401);
  assert.equal((await h.call("PUT", path, "paid2", { title: "x" })).status, 404);
  assert.equal((await h.call("PUT", `/v1/music/${"0".repeat(64)}`, "paid", { title: "x" })).status, 404);
  assert.equal((/** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body)).songs[0].title, "x".repeat(128));
  await h.call("DELETE", path, "paid");
  assert.equal((await h.call("PUT", path, "paid", { title: "x" })).status, 404);
});

test("delete removes the file and drops the song from playlists", async () => {
  const h = await harness();
  const bytes = await tone(h.root, 900);
  await h.upload("paid", bytes);
  const p = /** @type {any} */ ((await h.call("POST", "/v1/music/playlists", "paid", { title: "L", songs: [{ provider: "upload", mapId: sha(bytes) }] })).body);
  assert.equal((await h.call("DELETE", `/v1/music/${sha(bytes)}`, "paid")).status, 200);
  assert.equal(await h.blobs.has(`library-audio/paid/${sha(bytes)}.ogg`), false);
  const v = /** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body);
  assert.equal(v.songs.length, 0);
  assert.equal(v.playlists.find((/** @type {any} */ x) => x.id === p.id).songs.length, 0);
});

test("DMCA hooks: tombstone refuses re-upload, strikes disable uploads, markRemoved/clearRemoved", async () => {
  const h = await harness();
  const bytes = await tone(h.root, 1000);
  await h.upload("paid", bytes); await h.upload("paid2", bytes);
  await h.pipeline.processNext({ leaseMs: 60_000 });
  const p = /** @type {any} */ ((await h.call("POST", "/v1/music/playlists", "paid", { title: "P", songs: [{ provider: "upload", mapId: sha(bytes) }] })).body);
  await h.befriend("paid", "free");
  await h.call("PUT", `/v1/music/playlists/${p.id}/shares`, "paid", { friends: ["free"] });
  const owners = await h.music.forDmca.ownersOf(sha(bytes));
  assert.deepEqual(owners.map((o) => o.athlete).sort(), ["paid", "paid2"]);
  const ref = { provider: "upload", mapId: sha(bytes) };
  const before = await h.pipeline.lookup(ref, RECIPE);
  const record = before.record;
  assert.ok(record);
  const packageBefore = await h.blobs.get(record.packageBlobKey);
  const rawBefore = await h.blobs.get(record.rawChartsKey);
  const metaBefore = await h.blobs.get(`upload-meta/${sha(bytes)}.json`);
  const entryBefore = await h.social.get("ath#paid", `music#${sha(bytes)}`);
  await h.pipeline.takedown(ref, { reason: "dmca n1", actor: "t", retain: true });
  await assert.rejects(() => h.music.audioUrl("paid", sha(bytes)), { code: "taken_down" }, "the tombstone alone denies retained audio");
  const out = await h.music.forDmca.markRemoved(sha(bytes), { noticeId: "n1" });
  assert.equal(out.deleted.length, 0);
  assert.equal(out.retained.length, 2);
  await assert.rejects(() => h.pipeline.lookup(ref, RECIPE), { code: "taken_down" });
  await assert.rejects(() => h.pipeline.fetchPackage(record), { code: "taken_down" });
  await assert.rejects(() => h.pipeline.submit(ref, RECIPE), { code: "taken_down" });
  assert.deepEqual(out.playlists, [{ owner: "paid", id: p.id }]);
  assert.deepEqual(out.sharedWith, ["free"]);
  assert.equal(await h.blobs.get(`library-audio/paid/${sha(bytes)}.ogg`), null, "the old presigned key is gone");
  assert.equal(await h.blobs.get(`library-audio/paid2/${sha(bytes)}.ogg`), null);
  assert.deepEqual(await h.blobs.get(`dmca-retained/paid/${sha(bytes)}.ogg`), bytes);
  assert.deepEqual(await h.blobs.get(`dmca-retained/paid2/${sha(bytes)}.ogg`), bytes);
  assert.deepEqual(await h.blobs.get(record.packageBlobKey), packageBefore);
  assert.deepEqual(await h.blobs.get(record.rawChartsKey), rawBefore);
  assert.deepEqual(await h.blobs.get(`upload-meta/${sha(bytes)}.json`), metaBefore);
  const v = /** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body);
  assert.equal(v.songs[0].state, "removed");
  assert.equal(v.songs[0].removed.reason, "copyright");
  assert.equal(v.playlists[0].songs.length, 0, "playlist stays, song dropped");
  assert.equal(v.usage.songs, 0, "a removed song doesn't use a slot");
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/audio`, "paid")).status, 410);
  const re = await h.call("POST", "/v1/music/uploads", "paid", { sha256: sha(bytes), bytes: bytes.byteLength, ext: "ogg", attest: true });
  assert.equal(re.status, 410, "a tombstoned file can't come back");
  h.setStrikes(3);
  const other = await tone(h.root, 1100);
  const off = await h.upload("paid", other);
  assert.equal(off.status, 403);
  assert.equal(/** @type {any} */ (off.body).code, "uploads_disabled");
  await h.music.forDmca.markRemoved(sha(bytes), { noticeId: "n2" });
  assert.deepEqual((await h.music.forDmca.clearRemoved(sha(bytes), "unrelated")).athletes, []);
  assert.deepEqual((await h.music.forDmca.clearRemoved(sha(bytes), "n1")).athletes, [], "another notice still holds the content");
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/audio`, "paid")).status, 410);
  assert.equal(await h.music.sharedHas("free", `upload:${sha(bytes)}`), false);
  assert.equal(/** @type {any} */ ((await h.call("GET", `/v1/music/shared/paid/${p.id}`, "free")).body).songs.length, 0);
  assert.deepEqual((await h.music.forDmca.clearRemoved(sha(bytes), "n2")).athletes, [], "global hold keeps old URLs unavailable");
  assert.equal(await h.blobs.has(`library-audio/paid/${sha(bytes)}.ogg`), false);
  // Parent lifecycle lifts the map tombstone only when no other active hold remains,
  // then finalizes private restoration (safe to repeat after a prior hold release).
  await h.pipeline.restore(ref, { actor: "t", reason: "n2 counter-notice restore" });
  await assert.rejects(() => h.music.audioUrl("paid", sha(bytes)), { code: "taken_down" }, "never presign quarantined audio, even after the global lift");
  const back = await h.music.forDmca.clearRemoved(sha(bytes), "n2");
  assert.deepEqual(back.athletes.sort(), ["paid", "paid2"]);
  assert.equal(await h.blobs.has(`dmca-retained/paid/${sha(bytes)}.ogg`), false);
  assert.deepEqual(await h.social.get("ath#paid", `music#${sha(bytes)}`), entryBefore);
  assert.deepEqual((await h.pipeline.lookup(ref, RECIPE)).record, record);
  assert.deepEqual(await h.blobs.get(record.packageBlobKey), packageBefore);
  assert.deepEqual(await h.blobs.get(record.rawChartsKey), rawBefore);
  assert.deepEqual(await h.blobs.get(`upload-meta/${sha(bytes)}.json`), metaBefore);
  assert.deepEqual(await h.blobs.get(`library-audio/paid/${sha(bytes)}.ogg`), bytes);
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/audio`, "paid")).status, 302);
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/audio`, "free")).status, 302);
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/audio`, "stranger")).status, 403);
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/package`, "paid", undefined, RECIPE)).status, 200);
  assert.equal((await h.call("GET", `/v1/maps/upload/${sha(bytes)}/package`, "free", undefined, RECIPE)).status, 200);
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/music", "paid")).body).playlists[0].songs.length, 1);
  assert.equal(await h.pipeline.processNext(), null, "no regeneration or reupload needed");
  await h.pipeline.takedown(ref, { actor: "t", reason: "ordinary deletion" });
  assert.equal(await h.blobs.has(record.packageBlobKey), false, "ordinary takedown still deletes charts");
  assert.equal(await h.blobs.has(record.rawChartsKey), false);
  await h.pipeline.restore(ref, { actor: "t", reason: "lift ordinary" });
  assert.equal((await h.pipeline.lookup(ref, RECIPE)).hit, false);
});

test("real DMCA lifecycle retains identical music until the ten-business-day put-back boundary; lawsuit prevents put-back", async () => {
  for (const courtAction of [false, true]) {
    const h = await harness();
    let clock = Date.parse("2026-12-03T12:00:00Z");
    const now = () => clock;
    const playlists = createPlaylists({ store: createLocalPlaylistStore({ root: h.root }), settings: h.settings, now });
    const catalog = createLocalCatalogStore({ root: join(h.root, "c") });
    const forwarded = /** @type {any[]} */ ([]);
    const dmca = createDmca({ social: h.social, settings: h.settings, playlists, takedowns: h.takedowns, pipeline: h.pipeline,
      library: h.music.forDmca, chartsFor: (provider, mapId) => catalog.listByMap(provider, mapId), now,
      notify: { async transactional(message) { forwarded.push(message); } } });
    const api = createApi({ pipeline: h.pipeline, picks: createLocalPickStore({ root: h.root }), settings: h.settings, music: h.music, dmca,
      resolveIdentity: async (token) => token === "paid" ? { subject: "paid", tier: "paid", verified: true } : null });
    const get = (/** @type {string} */ kind) => api.handle({ method: "GET", path: `/v1/maps/upload/${id}/${kind}`, headers: { authorization: "Bearer paid" }, query: RECIPE });
    const bytes = await tone(h.root, courtAction ? 1410 : 1400);
    const id = sha(bytes), ref = { provider: "upload", mapId: id };
    assert.equal((await h.upload("paid", bytes)).status, 200);
    assert.equal((await h.pipeline.processNext())?.ok, true);
    await h.music.view("paid", "paid", 1);
    const record = (await h.pipeline.lookup(ref, RECIPE)).record;
    assert.ok(record);
    const original = {
      audio: await h.blobs.get(`library-audio/paid/${id}.ogg`),
      chart: await h.blobs.get(record.packageBlobKey), raw: await h.blobs.get(record.rawChartsKey),
      meta: await h.blobs.get(`upload-meta/${id}.json`), entry: await h.social.get("ath#paid", `music#${id}`),
      package: (await get("package")).body,
    };
    const notice = await dmca.receive({ id: courtAction ? "integrated-lawsuit" : "integrated-putback", claimant: { name: "Synthetic claimant", contact: "claimant@example.invalid" },
      work: "Synthetic fixture only", items: [{ kind: "song", key: `upload:${id}` }] }, "synthetic-operator");
    await dmca.action(notice.id, "synthetic-operator");
    const deniedAndRetained = async () => {
      await assert.rejects(() => h.music.audioUrl("paid", id), { code: "taken_down" });
      assert.equal((await get("audio")).status, 410);
      assert.equal((await get("package")).status, 410);
      assert.equal(await h.blobs.get(`library-audio/paid/${id}.ogg`), null, "old signed URLs cannot read the deleted original key");
      assert.deepEqual(await h.blobs.get(`dmca-retained/paid/${id}.ogg`), original.audio);
      assert.deepEqual(await h.blobs.get(record.packageBlobKey), original.chart);
      assert.deepEqual(await h.blobs.get(record.rawChartsKey), original.raw);
      assert.deepEqual(await h.blobs.get(`upload-meta/${id}.json`), original.meta);
    };
    await deniedAndRetained();
    const fullCounter = { from: { name: "Synthetic uploader", email: "uploader@example.invalid", address: "123 Fixture Street, Testville, US", phone: "+1 202 555 0100" },
      material: `Synthetic removed library item upload:${id}`, signature: "Synthetic uploader", jurisdiction: "Federal district court for the district of my US address",
      statements: { mistakePerjury: true, jurisdictionConsent: true, serviceConsent: true } };
    const counter = await dmca.counter(notice.id, fullCounter, "synthetic-operator");
    assert.equal(counter.counter.restoreAfter, "2026-12-17T12:00:00.000Z", "ten weekdays, with both weekends excluded");
    const copy = forwarded.find((message) => message.to === "claimant@example.invalid");
    assert.ok(copy);
    for (const value of [...Object.values(fullCounter.from), fullCounter.material, fullCounter.signature, fullCounter.jurisdiction]) assert.ok(copy.text.includes(value));
    clock = Date.parse(counter.counter.restoreAfter) - 1;
    assert.deepEqual(await dmca.run(), { restored: [] }, "not even one millisecond early");
    await deniedAndRetained();
    if (courtAction) await dmca.lawsuit(notice.id, { note: "Synthetic filed court-action fixture" }, "synthetic-operator");
    clock += 1;
    assert.deepEqual(await dmca.run(), { restored: courtAction ? [] : [notice.id] });
    if (courtAction) {
      await deniedAndRetained();
      assert.equal((await dmca.get(notice.id)).status, "closed");
      assert.ok((await h.social.get("ath#paid", `music#${id}`)).removalNotices[notice.id]);
    } else {
      assert.equal((await dmca.get(notice.id)).status, "restored");
      assert.equal((await get("audio")).status, 302);
      assert.equal((await get("package")).status, 200);
      assert.deepEqual((await get("package")).body, original.package);
      assert.deepEqual(await h.blobs.get(`library-audio/paid/${id}.ogg`), original.audio);
      assert.deepEqual(await h.blobs.get(record.packageBlobKey), original.chart);
      assert.deepEqual(await h.blobs.get(record.rawChartsKey), original.raw);
      assert.deepEqual(await h.blobs.get(`upload-meta/${id}.json`), original.meta);
      assert.deepEqual(await h.social.get("ath#paid", `music#${id}`), original.entry);
      assert.deepEqual((await h.pipeline.lookup(ref, RECIPE)).record, record);
      assert.deepEqual(await dmca.run(), { restored: [] }, "put-back is not repeated");
    }
    assert.equal(await h.pipeline.processNext(), null, "no new upload or generation during removal/put-back");
  }
});

test("account-level rights promise is recorded with a time", async () => {
  const h = await harness();
  assert.equal((await h.call("PUT", "/v1/me/rights", "free", { accepted: false })).status, 400);
  const r = await h.call("PUT", "/v1/me/rights", "free", { accepted: true });
  assert.equal(r.status, 200);
  assert.match(/** @type {any} */ (r.body).rightsAcceptedAt, /^\d{4}-/);
  assert.equal(/** @type {any} */ ((await h.call("GET", "/v1/music", "free")).body).rightsAcceptedAt, /** @type {any} */ (r.body).rightsAcceptedAt);
});
