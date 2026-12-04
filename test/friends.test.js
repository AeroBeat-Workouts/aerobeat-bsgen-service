// @ts-check
// Friends slice 2: age band at account setup, social profile, handle, friend code, teen locks.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSocialStore } from "../src/local/settings-picks.js";
import { createFriends, ageBand, checkHandleName, CODE_ALPHABET } from "../src/domain/friends.js";
import { createApi } from "../src/api/handler.js";
import { createFriendGraph } from "../src/domain/friend-graph.js";
import { createMusic } from "../src/domain/music.js";

const NOW = Date.parse("2026-12-15T12:00:00Z");

async function harness(now = () => NOW) {
  const social = createLocalSocialStore({ root: await mkdtemp(join(tmpdir(), "social-")) });
  const removed = [];
  const friends = createFriends({ social, now, removeAccount: async (a) => { removed.push(a); } });
  const who = { a: { subject: "a", tier: "free", verified: true }, t: { subject: "t", tier: "paid", verified: true }, k: { subject: "k", tier: "free", verified: true }, b: { subject: "b", tier: "free", verified: true } };
  // Rights acceptance needs only the real social store; upload/generation seams are unused.
  const music = createMusic(/** @type {any} */ ({ social, now }));
  const api = createApi({ pipeline: /** @type {any} */ ({}), friends, music, graph: createFriendGraph({ social }), resolveIdentity: async (tk) => /** @type {any} */ (who)[tk ?? ""] ?? null });
  const call = (/** @type {string} */ method, /** @type {string} */ path, /** @type {string | null} */ tok, /** @type {any} */ body) => api.handle({ method, path, headers: tok ? { authorization: `Bearer ${tok}` } : {}, body });
  return { call, social, removed };
}

suite("friends");

test("age band: adult, teen with the month they turn 18, under 13", () => {
  assert.equal(ageBand({ month: 1, year: 1990 }, NOW).band, "adult");
  assert.deepEqual(ageBand({ month: 6, year: 2010 }, NOW), { band: "teen", adultFrom: "2028-07" });
  // Birthday within the month is unknown: born Dec 2013 might still be 12 on 15 Dec 2026.
  assert.equal(ageBand({ month: 12, year: 2013 }, NOW).band, "under13");
  assert.equal(ageBand({ month: 11, year: 2013 }, NOW).band, "teen");
  assert.throws(() => ageBand({ month: 13, year: 2000 }, NOW));
  assert.throws(() => ageBand({ month: 1, year: 2027 }, NOW));
});

test("birthday day validates the actual Gregorian date without changing conservative age bands", () => {
  for (const b of [{ month: 2, day: 29, year: 2000 }, { month: 4, day: 30, year: 1990 }, { month: 1, day: 31, year: 1990 }]) {
    assert.deepEqual(ageBand(b, NOW), ageBand({ month: b.month, year: b.year }, NOW));
  }
  for (const b of [{ month: 2, day: 29, year: 2001 }, { month: 2, day: 30, year: 2000 }, { month: 4, day: 31, year: 1990 }, ...[0, 32, -1, 1.5, null, "12", true, undefined].map((day) => ({ month: 1, day, year: 1990 }))]) {
    assert.throws(() => ageBand(b, NOW), { code: "invalid_request" });
  }
  assert.throws(() => ageBand({ month: 2, day: 29, year: 1900 }, Date.parse("2010-12-15T12:00:00Z")), { code: "invalid_request" });
  assert.equal(ageBand({ month: 12, day: 1, year: 2013 }, NOW).band, "under13");
  assert.deepEqual(ageBand({ month: 12, day: 1, year: 2008 }, NOW), { band: "teen", adultFrom: "2027-01" });
});

test("birthday is private own-account data; legacy corrections preserve only a matching month", async () => {
  const h = await harness();
  assert.equal((await h.call("GET", "/v1/me", "a")).body.birthday, null);
  await h.call("PUT", "/v1/me/age", "a", { month: 2, year: 2000 });
  assert.equal((await h.call("GET", "/v1/me", "a")).body.birthday, null);
  const result = await h.call("PUT", "/v1/me/age", "a", { month: 2, day: 29, year: 2000 });
  assert.equal(result.status, 200);
  assert.equal(result.body.profile.birthday, undefined);
  assert.ok(!JSON.stringify(result.body).includes("2000"), "PUT must not echo submitted year");
  const before = await h.social.getProfile("a");
  assert.deepEqual(before.birthday, { month: 2, day: 29 });
  assert.equal(before.year, undefined);
  assert.equal(before.month, undefined);
  assert.equal(JSON.stringify(before).includes("2000"), false);
  assert.deepEqual((await h.call("GET", "/v1/me", "a")).body.birthday, { month: 2, day: 29 });
  assert.equal((await h.call("GET", "/v1/friends/me", "a")).body.birthday, undefined);
  // A legacy correction is not a new date claim; preserve a known Feb 29 even for a non-leap year.
  await h.call("PUT", "/v1/me/age", "a", { month: "2", year: 2001 });
  assert.deepEqual(await h.social.getProfile("a"), before);
  for (const day of [null, 29, 30, "29", 0, 1.5]) {
    const invalid = await h.call("PUT", "/v1/me/age", "a", { month: 2, day, year: 2001 });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.code, "invalid_request");
    assert.deepEqual(await h.social.getProfile("a"), before, "invalid requests must not mutate storage");
  }
  await h.call("PUT", "/v1/me/age", "a", { month: 3, year: 2001 });
  assert.equal((await h.social.getProfile("a")).birthday, undefined);
  assert.equal((await h.call("GET", "/v1/me", "a")).body.birthday, null);
  await h.call("PUT", "/v1/me/age", "a", { month: 4, day: 30, year: 2001 });
  assert.deepEqual((await h.call("GET", "/v1/me", "a")).body.birthday, { month: 4, day: 30 });
  assert.equal((await h.call("GET", "/v1/me", "b")).body.birthday, null);
});

test("handles: shape and word filter (including leet spellings)", () => {
  assert.equal(checkHandleName("sunny_sam"), "sunny_sam");
  for (const h of ["ab", "way_too_long_handle_x", "sam!", "big_d1ck", "AeroBeat_team", "5h1t"]) assert.throws(() => checkHandleName(h), h);
});

test("/v1/me says age is required; friends routes refuse until it is answered", async () => {
  const h = await harness();
  const me = /** @type {any} */ ((await h.call("GET", "/v1/me", "a")).body);
  assert.equal(me.ageRequired, true); assert.equal(me.friends, null);
  const r = await h.call("GET", "/v1/friends/me", "a");
  assert.equal(r.status, 403); assert.equal(/** @type {any} */ (r.body).code, "age_required");
  assert.equal((await h.call("PUT", "/v1/friends/me", "a", { handle: "sam" })).status, 403);
  assert.equal((await h.call("GET", "/v1/friends/me", null)).status, 401);
});

test("adult: friends on, everything shared, code issued, handle chosen", async () => {
  const h = await harness();
  const r = /** @type {any} */ ((await h.call("PUT", "/v1/me/age", "a", { month: 3, year: 1988 })).body);
  assert.equal(r.band, "adult");
  assert.deepEqual(r.profile.share, { workouts: true, streak: true, week: true, bests: true, score: true });
  assert.equal(r.profile.enabled, true); assert.equal(r.profile.searchable, true); assert.deepEqual(r.profile.locks, []);
  assert.match(r.profile.code, new RegExp(`^[${CODE_ALPHABET}]{4}-[${CODE_ALPHABET}]{2}$`));
  assert.equal(r.profile.handle, null, "never pre-filled");
  assert.equal((await h.call("PUT", "/v1/me/age", "a", { month: 3, year: 1988 })).status, 200, "same band may be repeated");
  const p = /** @type {any} */ ((await h.call("PUT", "/v1/friends/me", "a", { handle: "sunny_sam" })).body);
  assert.match(p.handle, /^sunny_sam#\d{4}$/);
  const me = /** @type {any} */ ((await h.call("GET", "/v1/me", "a")).body);
  assert.equal(me.ageRequired, false); assert.equal(me.friends.handle, p.handle);
});

test("share switches and on/off; unknown fields refused", async () => {
  const h = await harness();
  await h.call("PUT", "/v1/me/age", "a", { month: 3, year: 1988 });
  const p = /** @type {any} */ ((await h.call("PUT", "/v1/friends/me", "a", { enabled: false, searchable: false, share: { workouts: false, score: false } })).body);
  assert.equal(p.enabled, false); assert.equal(p.searchable, false);
  assert.deepEqual(p.share, { workouts: false, streak: true, week: true, bests: true, score: false });
  assert.equal((await h.call("PUT", "/v1/friends/me", "a", { share: { calories: true } })).status, 400);
  assert.equal((await h.call("PUT", "/v1/friends/me", "a", { realName: "Sam" })).status, 400);
  assert.equal((await h.call("PUT", "/v1/friends/me", "a", { handle: "f_u_c_k" })).status, 400);
});

test("teen: search and score locked off until 18", async () => {
  const h = await harness();
  const r = /** @type {any} */ ((await h.call("PUT", "/v1/me/age", "t", { month: 6, year: 2010 })).body);
  assert.equal(r.band, "teen");
  assert.equal(r.profile.searchable, false); assert.equal(r.profile.share.score, false);
  assert.deepEqual(r.profile.locks, ["searchable", "share.score"]);
  assert.equal(r.profile.share.workouts, true);
  assert.equal((await h.call("PUT", "/v1/friends/me", "t", { searchable: true })).status, 400);
  assert.equal((await h.call("PUT", "/v1/friends/me", "t", { share: { score: true } })).status, 400);
  assert.equal((await h.call("PUT", "/v1/friends/me", "t", { share: { streak: false } })).status, 200);
});

test("teen becomes adult at adultFrom; defaults don't loosen by themselves", async () => {
  let t = NOW;
  const h = await harness(() => t);
  await h.call("PUT", "/v1/me/age", "t", { month: 6, year: 2010 });
  t = Date.parse("2028-07-01T00:00:00Z");
  const p = /** @type {any} */ ((await h.call("GET", "/v1/friends/me", "t")).body);
  assert.equal(p.ageBand, "adult"); assert.equal(p.searchable, false); assert.deepEqual(p.locks, []);
  assert.equal((await h.call("PUT", "/v1/friends/me", "t", { searchable: true, share: { score: true } })).status, 200);
});

test("under 13: no profile, account removal requested", async () => {
  const h = await harness();
  const r = /** @type {any} */ ((await h.call("PUT", "/v1/me/age", "k", { month: 1, year: 2016 })).body);
  assert.deepEqual(r, { band: "under13", removed: true });
  assert.deepEqual(h.removed, ["k"]);
  assert.equal(await h.social.getProfile("k"), null);
});

test("handles are unique per name+number, changeable once in 30 days; old key released", async () => {
  let t = NOW;
  const h = await harness(() => t);
  await h.call("PUT", "/v1/me/age", "a", { month: 3, year: 1988 });
  await h.call("PUT", "/v1/me/age", "b", { month: 3, year: 1990 });
  const pa = /** @type {any} */ ((await h.call("PUT", "/v1/friends/me", "a", { handle: "sam" })).body);
  const pb = /** @type {any} */ ((await h.call("PUT", "/v1/friends/me", "b", { handle: "Sam" })).body);
  assert.notEqual(pa.handle.split("#")[1], pb.handle.split("#")[1], "same name, different numbers");
  assert.equal((await h.call("PUT", "/v1/friends/me", "a", { handle: "sammy" })).status, 400, "30-day limit");
  t += 31 * 86_400_000;
  const pa2 = /** @type {any} */ ((await h.call("PUT", "/v1/friends/me", "a", { handle: "sammy" })).body);
  assert.match(pa2.handle, /^sammy#/);
  assert.equal(await h.social.owner(`handle#sam#${pa.handle.split("#")[1]}`), null, "old handle released");
  assert.equal(await h.social.owner(`handle#sammy#${pa2.handle.split("#")[1]}`), "a");
});

test("age corrections preserve profile identity and choices; log only band changes", async () => {
  const h = await harness();
  await h.call("PUT", "/v1/me/age", "a", { month: 3, day: 12, year: 1988 });
  await h.call("PUT", "/v1/friends/me", "a", { handle: "sunny_sam", enabled: false, share: { workouts: false } });
  const before = await h.social.getProfile("a");
  assert.equal((await h.call("PUT", "/v1/me/age", "a", { month: 3, year: 1988 })).status, 200);
  assert.deepEqual(await h.social.getProfile("a"), before);
  assert.deepEqual(await h.social.query("ath#a", "audit#"), []);
  const teen = await h.call("PUT", "/v1/me/age", "a", { month: 6, day: 15, year: 2010 });
  assert.equal(teen.status, 200);
  const p = await h.social.getProfile("a");
  for (const k of ["handle", "number", "code", "createdAt", "handleChangedAt", "enabled"]) assert.equal(p[k], before[k], k);
  assert.equal(p.share.workouts, false); assert.equal(p.searchable, false); assert.equal(p.share.score, false);
  assert.equal(p.adultFrom, "2028-07");
  assert.deepEqual(p.birthday, { month: 6, day: 15 });
  assert.equal((await h.call("PUT", "/v1/friends/me", "a", { searchable: true })).status, 400);
  assert.equal((await h.call("PUT", "/v1/friends/me", "a", { share: { score: true } })).status, 400);
  await h.call("PUT", "/v1/me/age", "a", { month: 6, year: 2010 });
  await h.call("PUT", "/v1/me/age", "a", { month: 3, year: 1988 });
  const adult = await h.social.getProfile("a");
  assert.equal(adult.searchable, false); assert.equal(adult.share.score, false);
  assert.equal(adult.adultFrom, undefined);
  assert.deepEqual(adult.notify, p.notify, "no notification opt-ins when becoming adult");
  const log = await h.social.query("ath#a", "audit#");
  assert.equal(log.length, 2);
  assert.deepEqual(log.map(({ from, to }) => [from, to]), [["adult", "teen"], ["teen", "adult"]]);
  for (const x of log) assert.deepEqual(Object.keys(x).sort(), ["action", "at", "from", "sk", "to"]);
  assert.equal(adult.month, undefined); assert.equal(adult.year, undefined);
});

test("adult correction to under13 removes existing profile and unique keys", async () => {
  const h = await harness();
  await h.call("PUT", "/v1/me/age", "a", { month: 3, day: 12, year: 1988 });
  await h.call("PUT", "/v1/friends/me", "a", { handle: "sunny_sam" });
  const p = await h.social.getProfile("a");
  await h.social.put("ath#a", "friend#b", { since: new Date(NOW).toISOString() });
  await h.social.put("ath#b", "friend#a", { since: new Date(NOW).toISOString() });
  await h.social.put("ath#a", "out#c", { at: new Date(NOW).toISOString() });
  await h.social.put("ath#c", "in#a", { at: new Date(NOW).toISOString() });
  const r = await h.call("PUT", "/v1/me/age", "a", { month: 1, day: 10, year: 2016 });
  assert.deepEqual(r.body, { band: "under13", removed: true });
  assert.deepEqual(h.removed, ["a"]);
  assert.equal(await h.social.getProfile("a"), null);
  assert.equal(await h.social.owner(`code#${p.code}`), null);
  assert.equal(await h.social.owner(`handle#${p.handle.toLowerCase()}#${p.number}`), null);
  assert.equal(await h.social.get("ath#b", "friend#a"), null);
  assert.equal(await h.social.get("ath#c", "in#a"), null);
  assert.deepEqual(await h.social.query("ath#a", "friend#"), []);
  assert.deepEqual(await h.social.query("ath#a", "out#"), []);
});

test("under13 age route erases rights and all age audits, retaining other athletes and SMS legal proof", async () => {
  const h = await harness();
  for (const a of ["a", "b"]) {
    assert.equal((await h.call("PUT", "/v1/me/age", a, { month: 3, year: 1988 })).status, 200);
    assert.equal((await h.call("PUT", "/v1/me/rights", a, { accepted: true })).status, 200);
    assert.equal((await h.call("PUT", "/v1/me/age", a, { month: 6, year: 2010 })).status, 200);
    const logs = await h.social.query(`ath#${a}`, "audit#");
    assert.equal(logs.length, 1);
    assert.deepEqual([logs[0].from, logs[0].to], ["adult", "teen"]);
  }
  assert.equal((await h.call("PUT", "/v1/me/age", "a", { month: 3, year: 1988 })).status, 200);
  assert.equal((await h.social.query("ath#a", "audit#")).length, 2, "multiple historical band audits exist");
  assert.ok(await h.social.get("ath#a", "rights"));
  const otherProfile = await h.social.getProfile("b");
  const otherRows = await h.social.query("ath#b", "");
  const phone = "+12025550123", smsPk = `sms#${phone}`;
  const consent = { athleteId: "a", at: "2026-12-01T12:00:00.000Z", version: "synthetic-v1", text: "Synthetic consent proof", method: "web double opt-in" };
  const priorOptout = { athleteId: "a", at: "2026-11-01T12:00:00.000Z", via: "settings" };
  await h.social.put(smsPk, `consent#${consent.at}`, consent);
  await h.social.put(smsPk, `optout#${priorOptout.at}`, priorOptout);
  await h.social.put(smsPk, "owner", { athleteId: "a" });
  const p = await h.social.getProfile("a");
  await h.social.putProfile("a", { ...p, notify: { ...p.notify, sms: { phone } } });
  await h.social.put("ath#a", "smspending", { phone });

  const r = await h.call("PUT", "/v1/me/age", "a", { month: 1, year: 2016 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { band: "under13", removed: true });
  assert.deepEqual(h.removed, ["a"]);
  assert.equal(await h.social.getProfile("a"), null);
  assert.equal(await h.social.get("ath#a", "rights"), null);
  assert.deepEqual(await h.social.query("ath#a", "audit#"), [], "no historical or new under13 audit survives");
  assert.deepEqual(await h.social.getProfile("b"), otherProfile);
  assert.deepEqual(await h.social.query("ath#b", ""), otherRows, "other athlete rights and adult-to-teen audit survive");
  assert.equal(await h.social.get("ath#a", "smspending"), null);
  assert.equal(await h.social.get(smsPk, "owner"), null);
  const [{ sk, exp, ...retainedConsent }] = await h.social.query(smsPk, "consent#");
  assert.equal(sk, `consent#${consent.at}`);
  assert.deepEqual(retainedConsent, consent);
  assert.ok(exp > Date.now() / 1000, "existing stopSms adds legal retention expiry");
  assert.deepEqual(await h.social.get(smsPk, `optout#${priorOptout.at}`), priorOptout);
  const optouts = await h.social.query(smsPk, "optout#");
  assert.equal(optouts.length, 2);
  assert.ok(optouts.some((x) => x.via === "age_change" && x.athleteId === "a" && x.exp > Date.now() / 1000));
});

test("friend code rotates; the old one stops resolving", async () => {
  const h = await harness();
  const r = /** @type {any} */ ((await h.call("PUT", "/v1/me/age", "a", { month: 3, year: 1988 })).body);
  const old = r.profile.code.replace("-", "");
  assert.equal(await h.social.owner(`code#${old}`), "a");
  const p = /** @type {any} */ ((await h.call("POST", "/v1/friends/code/rotate", "a")).body);
  assert.notEqual(p.code, r.profile.code);
  assert.equal(await h.social.owner(`code#${old}`), null);
  assert.equal(await h.social.owner(`code#${p.code.replace("-", "")}`), "a");
});
