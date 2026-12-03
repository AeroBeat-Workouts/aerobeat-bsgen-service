// @ts-check
// DMCA: notice intake, tombstone, playlist removal + calendar auto-replace, strikes,
// counter-notice restore, inbox. Plan: aerobeat-web-assembly/.plans/2026-12-02-dmca-tombstone.md
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSettingsStore, createLocalPickStore, createLocalPlaylistStore, createLocalSocialStore } from "../src/local/settings-picks.js";
import { createLocalTakedownStore } from "../src/local/takedown-store.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createPlaylists } from "../src/domain/playlists.js";
import { createNotify } from "../src/domain/notify.js";
import { createDmca, addBusinessDays, parseSongKey } from "../src/domain/dmca.js";
import { createApi } from "../src/api/handler.js";

const SHA = "a".repeat(64);
async function harness() {
  let t = Date.parse("2026-12-10T12:00:00Z");
  const now = () => t;
  const root = await mkdtemp(join(tmpdir(), "dmca-"));
  const settings = createLocalSettingsStore({ root }), picks = createLocalPickStore({ root, now });
  const social = createLocalSocialStore({ root });
  const takedowns = createLocalTakedownStore({ root: join(root, "td") });
  const isBlocked = async (/** @type {string} */ k) => { const r = parseSongKey(k); return Boolean(await takedowns.get(r.provider, r.mapId)); };
  const playlists = createPlaylists({ store: createLocalPlaylistStore({ root }), settings, now, isBlocked });
  const deletedCharts = /** @type {string[]} */ ([]);
  const record = { chartKey: "k", packageSha256: "s", stars: [2] };
  const pipeline = /** @type {any} */ ({
    async lookup(ref) { if (await takedowns.get(ref.provider, String(ref.mapId).toLowerCase())) throw Object.assign(new Error("removed"), { code: "taken_down" }); return { hit: true, record }; },
    async fetchPackage() { return new Uint8Array([1]); },
    async takedown(ref, by) { deletedCharts.push(`${ref.provider}:${ref.mapId}`); await takedowns.put({ provider: ref.provider, mapId: ref.mapId, reason: by.reason, actor: by.actor, createdAt: new Date(t).toISOString() }); return { removed: 1 }; },
    async restore(ref, by) { return { lifted: await takedowns.lift(ref.provider, ref.mapId, by.actor, by.reason) }; },
  });
  // Library fake with the agreed My Music shape (music.js forDmca).
  const lib = { owners: [{ athlete: "u1", objectKey: `library-audio/u1/${SHA}.mp3`, bytes: 4000, title: "Test Song" }, { athlete: "u2", objectKey: `library-audio/u2/${SHA}.mp3`, bytes: 4000, title: "Test Song" }], removed: /** @type {any} */ (null) };
  const library = {
    async ownersOf(/** @type {string} */ sha) { return sha === SHA && !lib.removed ? lib.owners : []; },
    async markRemoved(/** @type {string} */ sha, /** @type {any} */ o) { lib.removed = o; return { deleted: lib.owners.map((x) => ({ key: x.objectKey, bytes: x.bytes })), athletes: ["u1", "u2"], playlists: [{ owner: "u1", id: "mine" }], sharedWith: ["f1"] }; },
    async clearRemoved() { lib.removed = null; },
  };
  const athletes = createLocalAthleteStore({ root, now });
  const notify = createNotify({ social, athletes, settings, now });
  const dmca = createDmca({ social, settings, playlists, takedowns, pipeline, library, notify, now, chartsFor: async () => [{ packageBlobKey: "pkg", rawChartsKey: "raw" }] });
  const who = { "t-paid": { subject: "p", tier: "paid", verified: true }, "t-admin": { subject: "a", tier: "admin", verified: true }, "t-u1": { subject: "u1", tier: "paid", verified: true }, "t-f1": { subject: "f1", tier: "free", verified: true } };
  const api = createApi({ pipeline, settings, picks, playlists, dmca, resolveIdentity: async (tk) => /** @type {any} */ (who)[tk ?? ""] ?? null });
  const call = async (/** @type {string} */ method, /** @type {string} */ path, /** @type {string | null} */ tok, /** @type {any} */ body) => {
    const r = await api.handle({ method, path, headers: tok ? { authorization: `Bearer ${tok}`, "x-aerobeat-actor": "test" } : {}, body });
    return { status: r.status, body: /** @type {any} */ (r.body) };
  };
  const make = async (/** @type {string} */ id, /** @type {string} */ date, /** @type {string[]} */ songs) => {
    await playlists.createDraft({ id, title: `T ${id}`, songs: songs.map((m) => (m.startsWith("upload:") ? { provider: "upload", mapId: m.slice(7) } : { provider: "beatsaver", mapId: m })) }, "c");
    await playlists.saveCheck(id, { passed: true }, "c"); await playlists.transition(id, "submitted", { by: "c" });
    await playlists.saveCheck(id, { passed: true }, "r"); await playlists.transition(id, "approved", { by: "r", evidence: "e" });
    return playlists.transition(id, "scheduled", { by: "a", date });
  };
  return { call, make, playlists, dmca, social, takedowns, lib, settings, deletedCharts, setNow: (/** @type {number} */ x) => { t = x; } };
}

suite("dmca");

/** @returns {any} */
function publicNotice() {
  return { claimant: { name: "Synthetic Rights Holder", email: "claims@example.invalid", address: "123 Fixture Lane, Testville", phone: "+1 202 555 0100" },
    work: "SYNTHETIC QA ONLY: fixture original work", locations: "Fixture material at https://www.aerobeat-workouts.com/?fixture=copyright",
    signature: "Synthetic Rights Holder", statements: { goodFaith: true, accuracyAuthority: true },
    context: { playlistId: "fixture-playlist", playlistSource: "aerobeat", songKeys: ["beatsaver:abc"] } };
}

test("public legal intake is anonymous, pending-only and returns no claimant data", async () => {
  const h = await harness(), b = publicNotice();
  Object.assign(b, { id: "chosen-public-id", status: "actioned", by: "admin", receivedAt: "2000-01-01", items: [{ kind: "song", key: `upload:${SHA}` }] });
  const r = await h.call("POST", "/v1/dmca/notices", null, b);
  assert.equal(r.status, 201);
  assert.deepEqual(Object.keys(r.body).sort(), ["id", "status"]);
  assert.equal(r.body.status, "received");
  assert.notEqual(r.body.id, b.id);
  const n = await h.dmca.get(r.body.id);
  assert.equal(n.source, "public-web"); assert.equal(n.status, "received");
  assert.equal(n.claimant.email, b.claimant.email); assert.equal(n.claimant.contact, b.claimant.email);
  assert.equal(n.claimant.address, b.claimant.address); assert.equal(n.claimant.phone, b.claimant.phone);
  assert.equal(n.locations, b.locations); assert.equal(n.work, b.work); assert.equal(n.signature, b.signature);
  assert.match(n.statements.goodFaith, /not authorized/); assert.match(n.statements.accuracyAuthority, /penalty of perjury/);
  assert.deepEqual(n.context, b.context); assert.deepEqual(n.items, []);
  assert.equal(n.log[0].by, "public-web"); assert.notEqual(n.receivedAt, b.receivedAt);
  assert.equal(h.deletedCharts.length, 0); assert.equal(h.lib.removed, null);
  assert.deepEqual((await h.dmca.inbox("u1")).items, []);
  assert.equal((await h.dmca.uploadsAllowed("u1")).strikes, 0);
});

test("public legal intake validates every required element and bounds without writes", async () => {
  const h = await harness(), invalid = [null, [], {}];
  for (const field of ["name", "email", "address", "phone"]) { const b = publicNotice(); delete b.claimant[field]; invalid.push(b); }
  for (const field of ["work", "locations", "signature"]) { const b = publicNotice(); b[field] = " "; invalid.push(b); }
  for (const field of ["goodFaith", "accuracyAuthority"]) { const b = publicNotice(); b.statements[field] = "true"; invalid.push(b); }
  for (const [field, max] of [["name", 200], ["email", 320], ["address", 2000], ["phone", 80]]) { const b = publicNotice(); b.claimant[field] = "x".repeat(Number(max) + 1); invalid.push(b); }
  for (const [field, max] of [["work", 8000], ["locations", 12000], ["signature", 200]]) { const b = publicNotice(); b[field] = "x".repeat(Number(max) + 1); invalid.push(b); }
  let b = publicNotice(); b.claimant.email = "not an address"; invalid.push(b);
  b = publicNotice(); b.context = { playlistSource: "private-admin" }; invalid.push(b);
  b = publicNotice(); b.context = { songKeys: Array(101).fill("beatsaver:1") }; invalid.push(b);
  b = publicNotice(); b.context = { songKeys: ["x".repeat(257)] }; invalid.push(b);
  b = publicNotice(); b.context = { playlistId: "x".repeat(257) }; invalid.push(b);
  b = publicNotice(); b.work = "😀".repeat(8000); b.locations = "😀".repeat(12000); invalid.push(b);
  for (const body of invalid) assert.equal((await h.call("POST", "/v1/dmca/notices", null, body)).status, 400);
  assert.equal((await h.dmca.list()).length, 0);
});

test("only an operator can read and resolve public notices; action is still separate", async () => {
  const h = await harness();
  const { body: { id } } = await h.call("POST", "/v1/dmca/notices", null, publicNotice());
  for (const path of ["/v1/dmca/notices", `/v1/dmca/notices/${id}`]) assert.equal((await h.call("GET", path, null)).status, 404);
  assert.equal((await h.call("POST", `/v1/dmca/notices/${id}/action`, null, {})).status, 404);
  assert.equal((await h.call("GET", `/v1/admin/dmca/notices/${id}`, null)).status, 401);
  assert.equal((await h.call("GET", `/v1/admin/dmca/notices/${id}`, "t-paid")).status, 403);
  const read = await h.call("GET", `/v1/admin/dmca/notices/${id}`, "t-admin");
  assert.equal(read.status, 200); assert.equal(read.body.signature, publicNotice().signature);
  assert.equal((await h.call("GET", `/v1/admin/dmca/notices/${id}/plan`, "t-admin")).status, 400);
  assert.equal((await h.call("POST", `/v1/admin/dmca/notices/${id}/action`, "t-admin", {})).status, 400);
  const items = [{ kind: "song", key: `upload:${SHA}` }];
  assert.equal((await h.call("PATCH", `/v1/admin/dmca/notices/${id}`, null, { items })).status, 401);
  assert.equal((await h.call("PATCH", `/v1/admin/dmca/notices/${id}`, "t-paid", { items })).status, 403);
  assert.equal((await h.call("PATCH", `/v1/admin/dmca/notices/${id}`, "t-admin", { items: [] })).status, 400);
  const resolved = await h.call("PATCH", `/v1/admin/dmca/notices/${id}`, "t-admin", { items, status: "actioned" });
  assert.equal(resolved.status, 200); assert.equal(resolved.body.status, "received");
  assert.equal(resolved.body.signature, publicNotice().signature);
  assert.equal(resolved.body.log.at(-1).action, "items_resolved");
  assert.equal((await h.call("GET", `/v1/admin/dmca/notices/${id}/plan`, "t-admin")).status, 200);
  assert.equal(h.deletedCharts.length, 0); assert.equal(h.lib.removed, null);
  assert.equal((await h.call("POST", `/v1/admin/dmca/notices/${id}/action`, "t-admin", {})).status, 200);
  assert.ok(h.deletedCharts.length > 0); assert.ok(h.lib.removed);
});

test("operator can close a synthetic public notice retaining its audit without takedown", async () => {
  const h = await harness();
  const { body: { id } } = await h.call("POST", "/v1/dmca/notices", null, publicNotice());
  const r = await h.call("POST", `/v1/admin/dmca/notices/${id}/reject`, "t-admin", { reason: "SYNTHETIC QA ONLY — reviewed and closed; no takedown requested" });
  assert.equal(r.status, 200); assert.equal(r.body.status, "closed");
  const n = await h.dmca.get(id);
  assert.equal(n.signature, publicNotice().signature); assert.match(n.rejectedReason, /SYNTHETIC QA/);
  assert.equal((await h.call("PATCH", `/v1/admin/dmca/notices/${id}`, "t-admin", { items: [{ kind: "song", key: "beatsaver:abc" }] })).status, 400);
  assert.equal(h.deletedCharts.length, 0); assert.equal(h.lib.removed, null);
  assert.equal((await h.dmca.uploadsAllowed("u1")).strikes, 0);
});

test("anonymous copyright locator projects released song metadata only", async () => {
  const h = await harness();
  await h.make("released-old", "2026-12-09", ["ABC"]);
  await h.make("today-current", "2026-12-10", ["124"]);
  await h.make("future-only", "2026-12-11", ["DEF"]);
  await h.playlists.createDraft({ id: "draft-only", title: "Private draft", songs: [{ provider: "beatsaver", mapId: "123" }] }, "c");
  const p = await h.playlists.store.get("released-old");
  Object.assign(p, { privateNote: "secret-operator-field", audioUrl: "https://secret.example/audio" });
  Object.assign(p.songs[0], { title: "Fixture Song", artist: "Fixture Artist", audioUrl: "https://secret.example/song", chartKey: "secret-chart" });
  await h.playlists.store.put(p);
  const r = await h.call("GET", "/v1/dmca/playlists/released-old", null);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(r.body).sort(), ["id", "songs", "title"]);
  assert.deepEqual(r.body.songs, [{ provider: "beatsaver", mapId: "abc", title: "Fixture Song", artist: "Fixture Artist" }]);
  assert.ok(!JSON.stringify(r.body).includes("secret"));
  assert.equal((await h.call("GET", "/v1/dmca/playlists/future-only", null)).status, 404);
  assert.equal((await h.call("GET", "/v1/dmca/playlists/draft-only", null)).status, 404);
  assert.equal((await h.call("GET", "/v1/dmca/playlists/missing", null)).status, 404);
  assert.equal((await h.call("POST", "/v1/dmca/playlists/released-old", null, {})).status, 404);
  assert.equal((await h.call("GET", "/v1/playlists/released-old", null)).status, 403, "normal archive access gate is unchanged");
  assert.equal(h.deletedCharts.length, 0);
});

test("copyright locator uses the shared minute counter and recovers next minute", async () => {
  const h = await harness();
  await h.make("released-limit", "2026-12-09", ["ABC"]);
  for (let i = 0; i < 60; i++) assert.equal((await h.call("GET", "/v1/dmca/playlists/released-limit", null)).status, 200);
  const r = await h.call("GET", "/v1/dmca/playlists/released-limit", null);
  assert.equal(r.status, 429); assert.equal(r.body.code, "rate_limited");
  h.setNow(Date.parse("2026-12-10T12:01:00Z"));
  assert.equal((await h.call("GET", "/v1/dmca/playlists/released-limit", null)).status, 200);
});

test("business days skip weekends", () => {
  // Thu 2026-12-10 + 10 business days = Thu 2026-12-24.
  assert.equal(new Date(addBusinessDays(Date.parse("2026-12-10T12:00:00Z"), 10)).toISOString().slice(0, 10), "2026-12-24");
});

test("intake validates claimant and items; admin only", async () => {
  const h = await harness();
  assert.equal((await h.call("POST", "/v1/admin/dmca/notices", "t-paid", { claimant: { name: "X" }, items: [] })).status, 403);
  assert.equal((await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { items: [{ kind: "song", key: "beatsaver:1" }] })).status, 400);
  assert.equal((await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { claimant: { name: "X" }, items: [{ kind: "song", key: "upload:nothex" }] })).status, 400);
  const r = await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-one", claimant: { name: "Label Co", contact: "legal@label.example" }, work: "Song", items: [{ kind: "song", key: "beatsaver:ABC" }] });
  assert.equal(r.status, 200);
  assert.equal(r.body.items[0].key, "beatsaver:abc", "keys are normalised");
  assert.equal(r.body.status, "received");
  assert.equal((await h.call("GET", "/v1/admin/dmca/notices", "t-admin", null)).body.notices.length, 1);
});

test("dry-run plan writes nothing and fails visibly when a day has no replacement", async () => {
  const h = await harness();
  await h.make("today", "2026-12-10", ["s1", "s2"]);
  await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-dry", claimant: { name: "L" }, items: [{ kind: "song", key: "beatsaver:s1" }] });
  const p = (await h.call("GET", "/v1/admin/dmca/notices/n-dry/plan", "t-admin", null)).body;
  assert.deepEqual(p.days, [{ date: "2026-12-10", from: "today", to: null, toTitle: null }]);
  assert.deepEqual(p.unreplacedDays, ["2026-12-10"]);
  assert.equal(await h.takedowns.get("beatsaver", "s1"), null, "nothing tombstoned");
  const unrecorded = (await h.call("POST", "/v1/admin/dmca/plan", "t-admin", { claimant: { name: "L" }, items: [{ kind: "song", key: "beatsaver:s1" }] })).body;
  assert.deepEqual(unrecorded.unreplacedDays, ["2026-12-10"]);
  assert.equal((await h.call("GET", "/v1/admin/dmca/notices", "t-admin", null)).body.notices.length, 1, "the body dry run stores nothing");
  assert.equal((await h.playlists.get("today")).status, "scheduled");
});

test("actioning a song: tombstone, playlist removed, today and future days re-pointed, daily says swapped", async () => {
  const h = await harness();
  await h.make("old1", "2026-10-01", ["o1"]);       // oldest archive → first replacement
  await h.make("old2", "2026-10-02", ["o2", "s1"]); // also contains the song → removed, not a candidate
  await h.make("old3", "2026-10-03", ["o3"]);
  await h.make("recent", "2026-12-05", ["o4"]);     // within 14 days → not a candidate
  await h.make("today", "2026-12-10", ["s1"]);
  await h.make("future", "2027-01-20", ["s1", "f2"]);
  await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-song", claimant: { name: "Label Co" }, items: [{ kind: "song", key: "beatsaver:s1" }] });
  const r = await h.call("POST", "/v1/admin/dmca/notices/n-song/action", "t-admin", {});
  assert.equal(r.status, 200);
  assert.ok(await h.takedowns.get("beatsaver", "s1"));
  assert.deepEqual(h.deletedCharts, ["beatsaver:s1"]);
  for (const id of ["old2", "today", "future"]) assert.equal((await h.playlists.get(id)).status, "removed", id);
  assert.equal(await h.playlists.store.getDay("2026-12-10"), "old1");
  assert.equal(await h.playlists.store.getDay("2027-01-20"), "old3");
  // Only a recent playlist left: it is used rather than leaving a day empty.
  await h.make("later", "2027-02-01", ["s1"]);
  await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-late", claimant: { name: "L" }, items: [{ kind: "playlist", id: "later" }, { kind: "playlist", id: "old1" }, { kind: "playlist", id: "old3" }] });
  const late = (await h.call("GET", "/v1/admin/dmca/notices/n-late/plan", "t-admin", null)).body;
  assert.equal(late.days.find((/** @type {any} */ d) => d.from === "later")?.to, "recent", "falls back to a recent playlist");
  const daily = (await h.call("GET", "/v1/playlists/daily", null, null)).body;
  assert.equal(daily.id, "old1");
  assert.equal(daily.swapped, true);
  // Archive shows the removed card with its replacement, never the songs.
  const arch = (await h.call("GET", "/v1/playlists", "t-paid", null)).body.playlists;
  const card = arch.find((/** @type {any} */ p) => p.id === "old2");
  assert.deepEqual(card.songs, []);
  assert.equal(card.removed.reason, "copyright");
  assert.ok(card.replacement?.id);
  assert.ok(!arch.some((/** @type {any} */ p) => p.id === "future"), "future playlists are not in the archive");
  assert.equal((await h.call("GET", "/v1/playlists/old2", "t-paid", null)).body.removed.reason, "copyright");
  // The song itself is gone.
  assert.equal((await h.call("GET", "/v1/maps/beatsaver/s1/package", "t-paid", null)).status, 410);
  // Second action refused.
  assert.equal((await h.call("POST", "/v1/admin/dmca/notices/n-song/action", "t-admin", {})).status, 400);
});

test("daily fallback skips playlists with tombstoned songs", async () => {
  const h = await harness();
  await h.make("a1", "2026-10-01", ["x1"]);
  await h.make("a2", "2026-10-02", ["x2"]);
  await h.takedowns.put({ provider: "beatsaver", mapId: "x1", reason: "t", actor: "t", createdAt: "" });
  assert.equal((await h.playlists.daily())?.id, "a2");
});

test("a playlist item removes only that playlist; songs stay", async () => {
  const h = await harness();
  await h.make("old1", "2026-10-01", ["o1"]);
  await h.make("p", "2026-11-01", ["k1"]);
  await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-pl", claimant: { name: "L" }, items: [{ kind: "playlist", id: "p" }] });
  await h.call("POST", "/v1/admin/dmca/notices/n-pl/action", "t-admin", {});
  assert.equal((await h.playlists.get("p")).status, "removed");
  assert.equal(await h.takedowns.get("beatsaver", "k1"), null);
});

test("upload: library audio deleted, every owner struck and told, sharers inboxed, re-upload refused, 3 strikes turn uploads off", async () => {
  const h = await harness();
  await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-up", claimant: { name: "Label Co", contact: "legal@label.example" }, items: [{ kind: "song", key: `upload:${SHA}` }] });
  const plan = (await h.call("GET", "/v1/admin/dmca/notices/n-up/plan", "t-admin", null)).body;
  assert.equal(plan.songs[0].uploaders, 2);
  assert.ok(plan.songs[0].objects.some((/** @type {any} */ o) => o.key === `library-audio/u1/${SHA}.mp3` && o.bytes === 4000));
  assert.equal(plan.strikes.athletes, 2);
  assert.match(plan.notify.uploaderText, /Notice ID: n-up\./, "preview identifies the legal notice, not just the strike count");
  assert.match(plan.notify.holderText, /Notice ID: n-up\. Claimant: Label Co\./);
  const r = (await h.call("POST", "/v1/admin/dmca/notices/n-up/action", "t-admin", {})).body;
  assert.equal(h.lib.removed.noticeId, "n-up");
  assert.deepEqual(r.notice.result.uploaders.sort(), ["u1", "u2"]);
  assert.ok(await h.takedowns.get("upload", SHA), "the hash is tombstoned, so the same file cannot come back");
  const inbox = (await h.call("GET", "/v1/inbox", "t-u1", null)).body;
  assert.equal(inbox.unread, 1);
  assert.match(inbox.items[0].body, /We removed 'Test Song' from your library after a copyright notice from Label Co\..*notice 1 of 3/);
  assert.doesNotMatch(inbox.items[0].body, /legal@label/, "claimant contact is never shown");
  assert.match(inbox.items[0].body, /Notice ID: n-up\./);
  assert.match(inbox.items[0].body, /counter-notice: https:\/\/www\.aerobeat-workouts\.com\/help\/copyright\/#counter-notice/);
  const holder = (await h.call("GET", "/v1/inbox", "t-f1", null)).body;
  assert.equal(holder.unread, 1, "share holder told in game");
  assert.equal(holder.items[0].body, plan.notify.holderText, "holder preview and delivered message agree");
  assert.match(holder.items[0].body, /Notice ID: n-up\. Claimant: Label Co\./);
  assert.match(holder.items[0].body, /#counter-notice/);
  assert.doesNotMatch(holder.items[0].body, /legal@label|notice 1 of 3/, "holders receive no claimant contact or uploader strike");
  const q = await h.social.query("notifyq", "email#");
  const emails = q.filter((m) => m.event === "transactional");
  assert.equal(emails.length, 2, "uploader emails queued (held until SES is on)");
  for (const email of emails) assert.equal(email.text, inbox.items[0].body, "the held email includes the same notice ID and instructions");
  assert.equal((await h.call("POST", `/v1/inbox/${inbox.items[0].id}/read`, "t-u1", null)).body.read, true);
  assert.equal((await h.call("GET", "/v1/inbox", "t-u1", null)).body.unread, 0);
  assert.deepEqual(await h.dmca.uploadsAllowed("u1"), { allowed: true, strikes: 1, limit: 3 });
  // Two more valid strikes inside 12 months (recorded directly; the action path is covered above).
  for (const i of [2, 3]) await h.social.put("ath#u1", `strike#n-${i}`, { noticeId: `n-${i}`, songs: [`upload:${String(i).repeat(64)}`], at: "2026-12-10T12:00:00.000Z", status: "active" });
  assert.deepEqual(await h.dmca.uploadsAllowed("u1"), { allowed: false, strikes: 3, limit: 3 });
  assert.equal((await h.call("GET", "/v1/admin/dmca/strikes/u1", "t-admin", null)).body.allowed, false);
});

test("counter-notice: strike paused, claimant copy queued, restore after 10 business days unless a lawsuit; restore lifts tombstone, strike and removal", async () => {
  const h = await harness();
  await h.make("old1", "2026-10-01", ["o1"]);
  await h.make("p", "2026-11-01", ["k1"]);
  await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-c", claimant: { name: "Label Co", contact: "legal@label.example" }, items: [{ kind: "song", key: `upload:${SHA}` }, { kind: "playlist", id: "p" }] });
  await h.call("POST", "/v1/admin/dmca/notices/n-c/action", "t-admin", {});
  assert.equal((await h.call("POST", "/v1/admin/dmca/notices/n-c/counter", "t-admin", {})).status, 400, "from is required");
  assert.equal((await h.call("POST", "/v1/admin/dmca/notices/n-c/counter", "t-admin", { from: "u1", testClockBusinessDays: 0 })).status, 400, "real notices can't shorten the clock");
  const c = (await h.call("POST", "/v1/admin/dmca/notices/n-c/counter", "t-admin", { from: "u1", statement: "I own it" })).body;
  assert.equal(c.status, "counter_received");
  assert.equal(c.counter.restoreAfter.slice(0, 10), "2026-12-24");
  assert.equal(c.counter.claimantCopy, "queued");
  assert.equal((await h.social.get("ath#u1", "strike#n-c")).status, "paused");
  assert.deepEqual(await h.dmca.uploadsAllowed("u1"), { allowed: true, strikes: 0, limit: 3 });
  assert.deepEqual((await h.call("POST", "/v1/admin/dmca/run", "t-admin", {})).body.restored, [], "not yet");
  h.setNow(Date.parse("2026-12-24T13:00:00Z"));
  assert.deepEqual((await h.call("POST", "/v1/admin/dmca/run", "t-admin", {})).body.restored, ["n-c"]);
  assert.equal(await h.takedowns.get("upload", SHA), null);
  assert.equal(await h.social.get("ath#u1", "strike#n-c"), null);
  assert.equal(h.lib.removed, null);
  assert.equal((await h.playlists.get("p")).status, "scheduled", "back in the archive");
  assert.equal((await h.call("GET", "/v1/admin/dmca/notices/n-c", "t-admin", null)).body.status, "restored");
});

test("a lawsuit notice stops the restore and reactivates the strike", async () => {
  const h = await harness();
  await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-l", claimant: { name: "L" }, items: [{ kind: "song", key: `upload:${SHA}` }] });
  await h.call("POST", "/v1/admin/dmca/notices/n-l/action", "t-admin", {});
  await h.call("POST", "/v1/admin/dmca/notices/n-l/counter", "t-admin", { from: "u1" });
  await h.call("POST", "/v1/admin/dmca/notices/n-l/lawsuit", "t-admin", { note: "case filed" });
  h.setNow(Date.parse("2027-02-01T12:00:00Z"));
  assert.deepEqual((await h.call("POST", "/v1/admin/dmca/run", "t-admin", {})).body.restored, []);
  assert.ok(await h.takedowns.get("upload", SHA));
});

test("rejecting a defective notice needs a reason and changes nothing", async () => {
  const h = await harness();
  await h.make("p", "2026-11-01", ["k1"]);
  await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-r", claimant: { name: "L" }, items: [{ kind: "playlist", id: "p" }] });
  assert.equal((await h.call("POST", "/v1/admin/dmca/notices/n-r/reject", "t-admin", {})).status, 400);
  assert.equal((await h.call("POST", "/v1/admin/dmca/notices/n-r/reject", "t-admin", { reason: "no signature (512(c)(3)(A)(i))" })).body.status, "closed");
  assert.equal((await h.playlists.get("p")).status, "scheduled");
});

test("POST /v1/uploads refuses a tombstoned file and an athlete at the strike limit", async () => {
  const root = await mkdtemp(join(tmpdir(), "dmca-up-"));
  const social = createLocalSocialStore({ root }), settings = createLocalSettingsStore({ root });
  const takedowns = createLocalTakedownStore({ root });
  const bytes = new Uint8Array([1, 2, 3]);
  const { createHash } = await import("node:crypto");
  const sha = createHash("sha256").update(bytes).digest("hex");
  await takedowns.put({ provider: "upload", mapId: sha, reason: "dmca n", actor: "a", createdAt: "" });
  const pipeline = /** @type {any} */ ({ async isTakenDown(/** @type {any} */ r) { return Boolean(await takedowns.get(r.provider, r.mapId)); } });
  const dmca = createDmca({ social, settings, takedowns, pipeline, playlists: /** @type {any} */ ({}) });
  const uploads = { async stage() { return { mapId: "x", bytes: 3, format: "mp3" }; } };
  const api = createApi({ pipeline, uploads, dmca, resolveIdentity: async (/** @type {any} */ t) => (t ? { subject: t, tier: "paid", verified: true } : null) });
  const up = async (/** @type {string} */ t, /** @type {Uint8Array} */ b) => (await api.handle({ method: "POST", path: "/v1/uploads", headers: { authorization: `Bearer ${t}` }, body: b })).status;
  assert.equal(await up("u", bytes), 410);
  assert.equal(await up("u", new Uint8Array([9])), 201);
  for (const i of [1, 2, 3]) await social.put("ath#s", `strike#n-${i}`, { at: new Date().toISOString(), status: "active" });
  assert.equal(await up("s", new Uint8Array([9])), 403);
});
