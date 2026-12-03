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
  return { api, call, make, playlists, dmca, social, takedowns, lib, settings, deletedCharts, setNow: (/** @type {number} */ x) => { t = x; } };
}

suite("dmca");

function validCounter() {
  return { from: { name: "Synthetic Uploader", email: "uploader@example.invalid", address: "123 Fixture Street, Testville, US", phone: "+1 202 555 0100" }, material: "Synthetic song formerly in the owned music library", signature: "Synthetic Uploader", jurisdiction: "Federal district court for the district of my US address", statements: { mistakePerjury: true, jurisdictionConsent: true, serviceConsent: true } };
}

/** @returns {any} */
function publicNotice() {
  return { claimant: { name: "Synthetic Rights Holder", email: "claims@example.invalid", address: "123 Fixture Lane, Testville", phone: "+1 202 555 0100" },
    work: "SYNTHETIC QA ONLY: fixture original work", locations: "Fixture material at https://www.aerobeat-workouts.com/?fixture=copyright",
    signature: "Synthetic Rights Holder", statements: { goodFaith: true, accuracyAuthority: true },
    context: { playlistId: "fixture-playlist", playlistSource: "aerobeat", songKeys: ["beatsaver:abc"] } };
}

test("business days exclude federal holidays, weekend observance and cross-year New Year in UTC", async () => {
  const add = (date, n) => new Date(addBusinessDays(Date.parse(`${date}T23:45:00Z`), n)).toISOString();
  assert.equal(add("2026-12-24", 1), "2026-12-28T23:45:00.000Z", "Christmas Friday and weekend excluded");
  assert.equal(add("2026-12-31", 1), "2027-01-04T23:45:00.000Z", "New Year Friday and weekend excluded");
  assert.equal(add("2027-12-23", 1), "2027-12-27T23:45:00.000Z", "Saturday Christmas observed Friday");
  assert.equal(add("2027-12-30", 1), "2028-01-03T23:45:00.000Z", "Saturday New Year observed in preceding year");
  assert.equal(add("2022-12-23", 1), "2022-12-27T23:45:00.000Z", "Sunday Christmas observed Monday");
  assert.equal(add("2023-06-16", 1), "2023-06-20T23:45:00.000Z", "Juneteenth");
  assert.equal(add("2026-07-02", 1), "2026-07-06T23:45:00.000Z", "Saturday Independence Day observed Friday");
  for (const [start, expected] of [["2027-01-15", "2027-01-19"], ["2027-02-12", "2027-02-16"], ["2027-05-28", "2027-06-01"], ["2027-09-03", "2027-09-07"], ["2027-10-08", "2027-10-12"], ["2027-11-10", "2027-11-12"], ["2027-11-24", "2027-11-26"]]) assert.equal(add(start, 1), `${expected}T23:45:00.000Z`);
  assert.equal(add("2026-12-17", 10), "2027-01-04T23:45:00.000Z", "earliest put-back excludes Christmas and New Year");
  assert.equal(add("2026-12-17", 14), "2027-01-08T23:45:00.000Z", "latest put-back uses same calendar");
  assert.throws(() => addBusinessDays(NaN, 10), /valid time/);
});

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

test("upload removal creates pending allegations; only human-confirmed strikes affect standing", async () => {
  const h = await harness();
  await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-up", claimant: { name: "Label Co", contact: "legal@label.example" }, items: [{ kind: "song", key: `upload:${SHA}` }] });
  const plan = (await h.call("GET", "/v1/admin/dmca/notices/n-up/plan", "t-admin", null)).body;
  assert.equal(plan.songs[0].uploaders, 2);
  assert.ok(plan.songs[0].objects.some((/** @type {any} */ o) => o.key === `library-audio/u1/${SHA}.mp3` && o.bytes === 4000));
  assert.equal(plan.strikes.athletes, 2);
  const r = (await h.call("POST", "/v1/admin/dmca/notices/n-up/action", "t-admin", {})).body;
  assert.equal(h.lib.removed.noticeId, "n-up");
  assert.deepEqual(r.notice.result.uploaders.sort(), ["u1", "u2"]);
  assert.ok(await h.takedowns.get("upload", SHA), "the hash is tombstoned, so the same file cannot come back");
  const inbox = (await h.call("GET", "/v1/inbox", "t-u1", null)).body;
  assert.equal(inbox.unread, 1);
  assert.match(inbox.items[0].body, /We removed 'Test Song'.*allegation, not a confirmed infringement/);
  assert.doesNotMatch(inbox.items[0].body, /legal@label/, "claimant contact is never shown");
  assert.equal((await h.call("GET", "/v1/inbox", "t-f1", null)).body.unread, 1, "share holder told in game");
  const q = await h.social.query("notifyq", "email#");
  assert.equal(q.filter((m) => m.event === "transactional").length, 2, "uploader emails queued (held until SES is on)");
  assert.deepEqual(r.notice.result.notificationIds.slice().sort(), q.map((m) => m.notificationId).sort());
  assert.ok(q.every((m) => m.subject.startsWith("[AeroBeat-DMCA] ")));
  assert.deepEqual(r.notice.log.at(-1).notificationIds, r.notice.result.notificationIds);
  for (const m of q) {
    assert.deepEqual(m.copyright, { noticeId: "n-up", kind: "notice" });
    assert.equal((await h.social.get("notifydelivery", m.notificationId)).status, "queued");
  }
  assert.equal((await h.call("POST", `/v1/inbox/${inbox.items[0].id}/read`, "t-u1", null)).body.read, true);
  assert.equal((await h.call("GET", "/v1/inbox", "t-u1", null)).body.unread, 0);
  assert.deepEqual(await h.dmca.uploadsAllowed("u1"), { allowed: true, strikes: 0, limit: 3 });
  await h.dmca.reviewStrike("u1", { noticeId: "n-up", decision: "confirmed", reason: "human reviewed original evidence" }, "reviewer");
  // Two more valid strikes inside 12 months (recorded directly; the action path is covered above).
  for (const i of [2, 3]) await h.social.put("ath#u1", `strike#n-${i}`, { noticeId: `n-${i}`, songs: [`upload:${String(i).repeat(64)}`], at: "2026-12-10T12:00:00.000Z", status: "confirmed", review: { decision: "confirmed", by: "reviewer", reason: "synthetic reviewed infringement" } });
  assert.deepEqual(await h.dmca.uploadsAllowed("u1"), { allowed: false, strikes: 3, limit: 3 });
  assert.equal((await h.call("GET", "/v1/admin/dmca/strikes/u1", "t-admin", null)).body.allowed, false);
});

test("counter-notice disputes strike, forwards copy, and reverses retained strike at due put-back", async () => {
  const h = await harness();
  await h.make("old1", "2026-10-01", ["o1"]);
  await h.make("p", "2026-11-01", ["k1"]);
  await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-c", claimant: { name: "Label Co", contact: "legal@label.example" }, items: [{ kind: "song", key: `upload:${SHA}` }, { kind: "playlist", id: "p" }] });
  await h.call("POST", "/v1/admin/dmca/notices/n-c/action", "t-admin", {});
  assert.equal((await h.call("POST", "/v1/admin/dmca/notices/n-c/counter", "t-admin", {})).status, 400, "from is required");
  assert.equal((await h.call("POST", "/v1/admin/dmca/notices/n-c/counter", "t-admin", { from: "u1", testClockBusinessDays: 0 })).status, 400, "real notices can't shorten the clock");
  const c = (await h.call("POST", "/v1/admin/dmca/notices/n-c/counter", "t-admin", validCounter())).body;
  assert.equal(c.status, "counter_received");
  assert.equal(c.counter.restoreAfter.slice(0, 10), "2026-12-24");
  assert.equal(c.counter.claimantCopy, "queued");
  assert.equal((await h.social.get("ath#u1", "strike#n-c")).status, "disputed");
  assert.deepEqual(await h.dmca.uploadsAllowed("u1"), { allowed: true, strikes: 0, limit: 3 });
  assert.deepEqual((await h.call("POST", "/v1/admin/dmca/run", "t-admin", {})).body.restored, [], "not yet");
  // Synthetic prior termination fixture: put-back must never silently reinstate it.
  await h.social.put("ath#u1", "dmca-account", { terminated: true, reason: "Synthetic prior human decision", log: [{ decision: "terminate", by: "prior-reviewer" }] });
  h.setNow(Date.parse("2026-12-24T13:00:00Z"));
  const putBack = (await h.call("POST", "/v1/admin/dmca/run", "t-admin", {})).body;
  assert.deepEqual(putBack.restored, ["n-c"]);
  assert.equal(putBack.accountReviewRequired[0].noticeId, "n-c");
  assert.equal(putBack.accountReviewRequired[0].athlete, "u1");
  assert.equal(await h.takedowns.get("upload", SHA), null);
  assert.equal((await h.social.get("ath#u1", "strike#n-c")).status, "reversed");
  assert.equal(h.lib.removed, null);
  assert.equal((await h.playlists.get("p")).status, "scheduled", "back in the archive");
  const restored = (await h.call("GET", "/v1/admin/dmca/notices/n-c", "t-admin", null)).body;
  assert.equal(restored.status, "restored");
  assert.equal(restored.restoration.accountReviewRequired.length, 1);
  assert.equal(restored.restoration.accountReviewRequired[0].athlete, "u1");
  assert.equal(restored.restoration.accountReviewRequired[0].belowTerminationThreshold, true);
  assert.deepEqual(restored.log.at(-1).accountReviewRequired, restored.restoration.accountReviewRequired);
  assert.equal((await h.call("GET", "/v1/me", "t-u1", null)).status, 403, "restored content is not restored account access");
  assert.equal((await h.call("POST", "/v1/admin/dmca/accounts/u1", "t-admin", { decision: "reinstate", reason: "Human review after counter-notice reversal" })).status, 200);
  assert.equal((await h.call("GET", "/v1/me", "t-u1", null)).status, 200, "access returns only after separate reviewed reinstatement");
  assert.equal((await h.dmca.accountStatus("u1")).log.at(-1).decision, "reinstate");
});

test("a lawsuit notice stops put-back without fabricating a confirmed infringement", async () => {
  const h = await harness();
  await h.call("POST", "/v1/admin/dmca/notices", "t-admin", { id: "n-l", claimant: { name: "L" }, items: [{ kind: "song", key: `upload:${SHA}` }] });
  await h.call("POST", "/v1/admin/dmca/notices/n-l/action", "t-admin", {});
  await h.call("POST", "/v1/admin/dmca/notices/n-l/counter", "t-admin", validCounter());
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
  for (const i of [1, 2, 3]) await social.put("ath#s", `strike#n-${i}`, { at: new Date().toISOString(), status: "confirmed", review: { decision: "confirmed", by: "human" } });
  assert.equal(await up("s", new Uint8Array([9])), 403);
});

test("human-confirmed strikes and separate termination review deny stale bearer service access over HTTP", async () => {
  const h = await harness();
  const { createServer } = await import("node:http");
  const server = createServer(async (req, res) => {
    let raw = ""; for await (const chunk of req) raw += chunk;
    const out = await h.api.handle({ method: req.method, path: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : undefined });
    res.writeHead(out.status, { "content-type": "application/json" }); res.end(JSON.stringify(out.body));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const request = async (method, path, token, body) => { const r = await fetch(url + path, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-aerobeat-actor": "forged-reviewer" }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, body: await r.json() }; };
  try {
    await h.social.put("ath#u1", "fitness-proof", { retained: true });
    for (const i of [1, 2, 3]) {
      h.lib.removed = null;
      await h.dmca.receive({ id: `review-${i}`, claimant: { name: "Fixture" }, items: [{ kind: "song", key: `upload:${SHA}` }] }, "intake");
      await h.dmca.action(`review-${i}`, "operator");
    }
    await h.social.put("ath#u1", "strike#historical", { at: "2026-12-10T12:00:00Z", status: "active" });
    assert.equal((await h.dmca.uploadsAllowed("u1")).strikes, 0, "neither allegations nor historical active rows are confirmations");
    assert.equal((await request("POST", "/v1/admin/dmca/accounts/u1", "missing", { decision: "terminate", reason: "review" })).status, 401);
    assert.equal((await request("POST", "/v1/admin/dmca/accounts/u1", "t-admin", { decision: "terminate", reason: "review" })).status, 400);
    for (const i of [1, 2, 3]) {
      const body = { noticeId: `review-${i}`, decision: "confirmed", reason: "Synthetic human reviewed infringement evidence" };
      assert.equal((await request("POST", "/v1/admin/dmca/strikes/u1", "t-u1", body)).status, 403);
      const r = await request("POST", "/v1/admin/dmca/strikes/u1", "t-admin", body);
      assert.equal(r.status, 200); assert.equal(r.body.review.by, "a");
    }
    assert.equal((await request("GET", "/v1/me", "t-u1")).status, 200, "confirmation is not the separate termination review");
    const decision = { decision: "terminate", reason: "Reviewed three confirmed infringements within365 days" };
    assert.equal((await request("POST", "/v1/admin/dmca/accounts/u1", "t-admin", decision)).status, 200);
    assert.equal((await request("POST", "/v1/admin/dmca/accounts/u1", "t-admin", decision)).body.log.length, 1, "idempotent review");
    for (const path of ["/v1/me", "/v1/inbox", "/v1/picks/today"]) assert.equal((await request("GET", path, "t-u1")).status, 403, path);
    assert.equal((await request("POST", "/v1/requests", "t-u1", { provider: "beatsaver", mapId: "abc" })).status, 403);
    assert.equal((await request("GET", "/v1/me", "t-paid")).status, 200, "ordinary account unaffected");
    assert.equal((await request("GET", "/v1/requests/guest-readable-job", "t-u1")).status, 403, "stale bearer is denied on guest-readable service paths too");
    const billingApi = createApi({ pipeline: {}, dmca: h.dmca, tiers: {}, billing: { portal: async () => ({ url: "https://billing.example.invalid/manage" }) }, resolveIdentity: async () => ({ subject: "u1", tier: "paid", verified: true }) });
    assert.equal((await billingApi.handle({ method: "POST", path: "/v1/billing/portal", headers: { authorization: "Bearer stale" } })).status, 200, "billing management is not changed or blocked");
    assert.equal((await h.social.get("ath#u1", "fitness-proof")).retained, true);
    assert.equal((await request("POST", "/v1/admin/dmca/accounts/u1", "t-admin", { decision: "reinstate", reason: "review" })).status, 400);
    assert.equal((await request("POST", "/v1/admin/dmca/strikes/u1", "t-admin", { noticeId: "review-3", decision: "reversed", reason: "Review found misidentification" })).status, 200);
    assert.equal((await request("GET", "/v1/me", "t-u1")).status, 403, "reversal alone never silently reinstates");
    assert.equal((await request("POST", "/v1/admin/dmca/accounts/u1", "t-admin", { decision: "reinstate", reason: "Re-reviewed standing after reversal" })).status, 200);
    assert.equal((await request("GET", "/v1/me", "t-u1")).status, 200);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test("exact HTTP put-back selects only one due notice and preserves timing, court, auth and independent holds", async () => {
  const h = await harness();
  const receipt = Date.parse("2026-12-10T12:00:00Z");
  for (const [id, mapId] of [["exact-a", "aa01"], ["exact-b", "bb02"], ["exact-court", "cc03"], ["exact-legacy", "dd04"], ["exact-held", "ee05"]]) {
    await h.dmca.receive({ id, claimant: { name: "Owned synthetic claimant" }, items: [{ kind: "song", key: `beatsaver:${mapId}` }] }, "fixture");
    await h.dmca.action(id, "fixture");
    await h.dmca.counter(id, validCounter(), "fixture");
  }
  await h.dmca.lawsuit("exact-court", { note: "Owned synthetic court-action fixture" }, "fixture");
  const legacy = await h.dmca.get("exact-legacy"); delete legacy.counter.validationVersion;
  await h.social.put("dmca", "notice#exact-legacy", legacy);
  await h.takedowns.put({ provider: "beatsaver", mapId: "ee05", actor: "operator", reason: "Independent operator removal", createdAt: new Date(receipt).toISOString() });
  let globalRuns = 0;
  h.dmca.run = async () => { globalRuns++; throw new Error("Global runner must not be called by exact restore"); };
  const oldDomainApi = createApi({ pipeline: {}, dmca: { ...h.dmca, restoreNotice: undefined }, resolveIdentity: async () => ({ subject: "fixture-admin", tier: "admin", verified: true }) });
  const { createServer } = await import("node:http");
  const server = createServer(async (req, res) => {
    let raw = ""; for await (const chunk of req) raw += chunk;
    const oldDomain = req.url.startsWith("/old-domain/");
    const out = await (oldDomain ? oldDomainApi : h.api).handle({ method: req.method, path: oldDomain ? req.url.slice(11) : req.url, headers: req.headers, body: raw ? JSON.parse(raw) : undefined });
    res.writeHead(out.status, { "content-type": "application/json" }); res.end(JSON.stringify(out.body));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const request = async (method, path, token = "t-admin", body = {}) => { const r = await fetch(url + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" }, ...(method === "POST" ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, body: await r.json() }; };
  const path = "/v1/admin/dmca/notices/exact-a/restore";
  const beforeB = await h.dmca.get("exact-b"), beforeTombstoneB = await h.takedowns.get("beatsaver", "bb02");
  try {
    assert.equal((await request("POST", path, null)).status, 401);
    assert.equal((await request("POST", path, "t-paid")).status, 403);
    assert.equal((await request("POST", path, "t-admin", { testClockBusinessDays: 0, now: "2099-01-01" })).status, 400, "body cannot shorten clock");
    h.setNow(addBusinessDays(receipt, 10) - 1);
    assert.equal((await request("POST", path)).status, 400, "one millisecond early");
    h.setNow(addBusinessDays(receipt, 10));
    assert.equal((await request("POST", `/old-domain${path}`)).status, 404, "missing old domain method fails closed, never globally runs");
    assert.equal((await request("POST", `${path}/extra`)).status, 404, "only the exact route is accepted");
    assert.equal((await request("GET", path)).status, 404);
    assert.equal((await request("POST", path.replace("/v1/", "/v2/"))).status, 404, "no alternate version alias");
    assert.equal((await request("POST", "/v1/admin/dmca/notices/nonexistent/restore")).status, 404);
    const result = await request("POST", path, "t-admin", { noticeId: "exact-b" });
    assert.equal(result.status, 200); assert.equal(result.body.id, "exact-a");
    assert.deepEqual(result.body.restoration.restoredSongs, ["beatsaver:aa01"]);
    assert.equal(result.body.log.at(-1).by, "a");
    assert.equal(await h.takedowns.get("beatsaver", "aa01"), null);
    assert.deepEqual(await h.dmca.get("exact-b"), beforeB, "other due notice record untouched");
    assert.deepEqual(await h.takedowns.get("beatsaver", "bb02"), beforeTombstoneB, "other due tombstone untouched");
    assert.equal((await request("POST", path)).status, 400, "repeat does not repeat legal actions or dispatch global work");
    assert.equal((await request("POST", "/v1/admin/dmca/notices/exact-court/restore")).status, 400);
    assert.ok(await h.takedowns.get("beatsaver", "cc03"));
    assert.equal((await request("POST", "/v1/admin/dmca/notices/exact-legacy/restore")).status, 400, "incomplete historical counter is not validated by assumption");
    assert.ok(await h.takedowns.get("beatsaver", "dd04"));
    const held = await request("POST", "/v1/admin/dmca/notices/exact-held/restore");
    assert.equal(held.status, 200); assert.deepEqual(held.body.restoration.restoredSongs, []);
    assert.deepEqual(held.body.restoration.heldSongs, ["beatsaver:ee05"]);
    assert.equal((await h.takedowns.get("beatsaver", "ee05")).reason, "Independent operator removal");
    assert.equal(globalRuns, 0);
    assert.deepEqual(await h.dmca.get("exact-b"), beforeB);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test("standing excludes expired, disputed, reversed, future and unreviewed historical records", async () => {
  const h = await harness();
  const t = Date.parse("2026-12-10T12:00:00Z"), day = 86_400_000;
  const confirmed = { status: "confirmed", review: { decision: "confirmed", by: "human" } };
  for (const [id, row] of Object.entries({ boundary: { ...confirmed, at: new Date(t - 365 * day).toISOString() }, expired: { ...confirmed, at: new Date(t - 365 * day - 1).toISOString() }, future: { ...confirmed, at: new Date(t + 1).toISOString() }, disputed: { ...confirmed, status: "disputed", at: new Date(t).toISOString() }, reversed: { ...confirmed, status: "reversed", at: new Date(t).toISOString() }, legacy: { status: "active", at: new Date(t).toISOString() }, fabricated: { status: "confirmed", at: new Date(t).toISOString() } })) await h.social.put("ath#u1", `strike#${id}`, row);
  assert.deepEqual(await h.dmca.uploadsAllowed("u1"), { allowed: true, strikes: 1, limit: 3 });
  await h.settings.set({ "dmca.strikeLimit": 1, "dmca.strikeWindowDays": 9999 });
  assert.deepEqual(await h.dmca.uploadsAllowed("u1"), { allowed: true, strikes: 1, limit: 3 }, "published three/365 policy cannot be weakened by settings");
});

test("counter-notice validates full elements, refuses rehearsal clocks, and forwards complete protected copy", async () => {
  const h = await harness();
  await h.dmca.receive({ id: "rehearsal-full", claimant: { name: "Fixture", contact: "claimant@example.invalid" }, items: [{ kind: "song", key: `upload:${SHA}` }] }, "intake");
  await h.dmca.action("rehearsal-full", "operator");
  const invalid = [{ from: "someone" }, { ...validCounter(), testClockBusinessDays: 0 }];
  for (const field of ["name", "email", "address", "phone"]) { const b = validCounter(); delete b.from[field]; invalid.push(b); }
  for (const field of ["material", "signature", "jurisdiction"]) { const b = validCounter(); delete b[field]; invalid.push(b); }
  for (const field of ["mistakePerjury", "jurisdictionConsent", "serviceConsent"]) { const b = validCounter(); b.statements[field] = false; invalid.push(b); }
  for (const b of invalid) assert.equal((await h.call("POST", "/v1/admin/dmca/notices/rehearsal-full/counter", "t-admin", b)).status, 400);
  h.setNow(Date.parse("2026-12-17T12:00:00Z")); // constructor fixture clock, never request input
  const n = await h.dmca.counter("rehearsal-full", validCounter(), "a");
  assert.equal(n.counter.restoreAfter, "2027-01-04T12:00:00.000Z", "10 days exclude Christmas/New Year");
  assert.equal(n.counter.restoreBy, "2027-01-08T12:00:00.000Z", "14 days use same UTC observed calendar");
  const copy = (await h.social.query("notifyq", "email#")).find((x) => x.to === "claimant@example.invalid");
  assert.deepEqual(copy.copyright, { noticeId: "rehearsal-full", kind: "counter_notice" });
  assert.equal(n.counter.notificationId, copy.notificationId);
  assert.ok(copy.subject.startsWith("[AeroBeat-DMCA] "));
  assert.equal(n.log.at(-1).notificationId, copy.notificationId);
  assert.equal((await h.social.get("notifydelivery", copy.notificationId)).status, "queued");
  for (const value of [...Object.values(validCounter().from), validCounter().material, validCounter().signature, validCounter().jurisdiction, "penalty of perjury", "accept service of process"]) assert.ok(copy.text.includes(value), value);
  h.setNow(Date.parse(n.counter.restoreAfter) - 1);
  assert.deepEqual((await h.dmca.run()).restored, []);
  await h.dmca.lawsuit("rehearsal-full", { note: "Fixture docket seeking restraint" }, "a");
  assert.equal((await h.social.get("ath#u1", "strike#rehearsal-full")).status, "pending", "court allegation never fabricates confirmation");
  h.setNow(Date.parse(n.counter.restoreBy));
  assert.deepEqual((await h.dmca.run()).restored, []);
});
