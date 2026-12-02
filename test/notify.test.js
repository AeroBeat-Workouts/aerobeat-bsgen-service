// @ts-check
// Friends slice 6: notifications (sending off by default), SMS consent, quiet hours, caps, STOP, unsubscribe.
import assert from "node:assert/strict";
import { suite, test } from "../scripts/run-tests.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLocalSocialStore, createLocalSettingsStore } from "../src/local/settings-picks.js";
import { createLocalAthleteStore } from "../src/local/athlete-store.js";
import { createFriends } from "../src/domain/friends.js";
import { createFriendGraph } from "../src/domain/friend-graph.js";
import { createNotify, nextSendable, normalizePhone, localHour } from "../src/domain/notify.js";
import { createAccounts } from "../src/domain/accounts.js";
import { createApi } from "../src/api/handler.js";

/** @param {Error|null} [emailFailure] */
async function harness(emailFailure = null) {
  let t = Date.parse("2026-12-01T17:00:00Z"); // noon New York
  const now = () => t;
  const root = await mkdtemp(join(tmpdir(), "notify-"));
  const social = createLocalSocialStore({ root }), settings = createLocalSettingsStore({ root });
  const athletes = createLocalAthleteStore({ root, now });
  const sentSms = /** @type {any[]} */ ([]), sentEmail = /** @type {any[]} */ ([]);
  const notify = createNotify({ social, athletes, settings, now,
    sms: { async send(to, text) { sentSms.push({ to, text }); } }, email: { async send(to, subject, text, unsub, html) { if (emailFailure) throw emailFailure; sentEmail.push({ to, subject, text, unsub, html }); } } });
  const identity = async (/** @type {string | undefined} */ tk) => (tk ? { identity: `test:${tk}`, email: `${tk}@x.com`, emailVerified: true } : null);
  const accounts = createAccounts({ identity, athletes });
  const api = createApi({ pipeline: /** @type {any} */ ({}), ...accounts, friends: createFriends({ social, now }), graph: createFriendGraph({ social, settings, now }), notify, settings });
  const call = async (/** @type {string} */ method, /** @type {string} */ path, /** @type {string | null} */ tok, /** @type {any} */ body, query = {}) => {
    const r = await api.handle({ method, path, query, headers: tok ? { authorization: `Bearer ${tok}` } : {}, body });
    return { status: r.status, body: /** @type {any} */ (r.body) };
  };
  const setup = async (/** @type {string} */ tk, year = 1990) => { await call("PUT", "/v1/me/age", tk, { month: 1, year }); return (await call("GET", "/v1/friends/me", tk)).body.code; };
  const id = async (/** @type {string} */ tk) => (await call("GET", "/v1/me", tk)).body.athleteId;
  const optIn = async (/** @type {string} */ tk) => {
    await call("POST", "/v1/notify/sms/start", tk, { phone: "(415) 555-2671", consent: true, tz: "America/New_York" });
    const pend = await social.get(`ath#${await id(tk)}`, "smspending");
    return call("POST", "/v1/notify/sms/confirm", tk, { code: pend.code });
  };
  return { call, setup, id, optIn, social, settings, sentSms, sentEmail, notify, advance: (/** @type {number} */ h) => { t += h * 3_600_000; }, now };
}

suite("notify");

test("phone and quiet-hours helpers", () => {
  assert.equal(normalizePhone("(415) 555-2671"), "+14155552671");
  assert.throws(() => normalizePhone("12345"));
  const late = Date.parse("2026-12-02T02:00:00Z"); // 21:00 New York
  const next = nextSendable(late, "America/New_York");
  assert.equal(localHour(next, "America/New_York"), 9);
});

test("defaults: email on for requests/accepts/referrals; SMS off; teens can't opt in", async () => {
  const h = await harness();
  await h.setup("a"); await h.setup("t", 2011);
  const me = (await h.call("GET", "/v1/notify/me", "a")).body;
  assert.deepEqual(me.email, { friend_request: true, request_accepted: true, reactions_digest: false, weekly_digest: false, referral_earned: true });
  assert.equal(me.sms.on, false); assert.equal(me.sms.available, true); assert.match(me.consentText, /Reply STOP/);
  const tm = (await h.call("GET", "/v1/notify/me", "t")).body;
  assert.equal(tm.sms.available, false); assert.equal(tm.consentText, null);
  assert.equal((await h.call("POST", "/v1/notify/sms/start", "t", { phone: "4155552671", consent: true })).status, 400);
});

test("SMS needs ticked consent and the code; consent proof is kept", async () => {
  const h = await harness();
  await h.setup("a");
  assert.equal((await h.call("POST", "/v1/notify/sms/start", "a", { phone: "4155552671" })).status, 400, "consent unticked");
  assert.equal((await h.call("POST", "/v1/notify/sms/start", "a", { phone: "4155552671", consent: true })).status, 400, "time zone required");
  const s = (await h.call("POST", "/v1/notify/sms/start", "a", { phone: "4155552671", consent: true, tz: "America/Los_Angeles" })).body;
  assert.equal(s.sent, false, "sending is off"); assert.equal(h.sentSms.length, 0);
  assert.equal((await h.call("POST", "/v1/notify/sms/confirm", "a", { code: "000000x" })).status, 400);
  const pend = await h.social.get(`ath#${await h.id("a")}`, "smspending");
  assert.equal((await h.call("POST", "/v1/notify/sms/confirm", "a", { code: pend.code })).body.on, true);
  const proof = await h.social.query("sms#+14155552671", "consent#");
  assert.equal(proof.length, 1); assert.match(proof[0].text, /Consent is not required/);
  assert.equal((await h.call("GET", "/v1/notify/me", "a")).body.sms.phone, "***-***-2671");
});

test("friend request queues alerts; nothing is sent while sending is off", async () => {
  const h = await harness();
  const code = await h.setup("a"); await h.setup("b");
  await h.optIn("a");
  await h.call("POST", "/v1/friends/requests", "b", { code });
  assert.equal((await h.call("GET", "/v1/notify/alerts", "a")).body.requests, 1);
  const r = await h.notify.deliver();
  assert.deepEqual(r, { emailed: 0, texted: 0, held: 1, dropped: 0 }, "SMS replaces email for that alert");
  assert.equal(h.sentSms.length + h.sentEmail.length, 0);
});

test("when enabled: email with unsubscribe link; SMS without handles; quiet hours; 1/day cap", async () => {
  const h = await harness();
  await h.settings.set({ "notify.email.enabled": true, "notify.sms.enabled": true, "notify.postalAddress": "Gambit Games LLC, 123 Test St, Testville, FL 00000" });
  const code = await h.setup("a"); await h.setup("b"); await h.setup("c");
  await h.optIn("a"); h.sentSms.length = 0;
  await h.call("POST", "/v1/friends/requests", "b", { code });
  await h.notify.deliver();
  assert.equal(h.sentEmail.length, 0, "texted instead of emailed");
  assert.equal(h.sentSms.length, 1); assert.doesNotMatch(h.sentSms[0].text, /b_|#\d{4}/); assert.match(h.sentSms[0].text, /STOP/);
  await h.call("POST", "/v1/friends/requests", "c", { code });
  await h.notify.deliver(); await h.notify.deliver();
  assert.equal(h.sentSms.length, 1, "1 text a day");
  assert.equal(h.sentEmail.length, 1, "over the cap falls back to email"); assert.match(h.sentEmail[0].text, /123 Test St/); assert.match(h.sentEmail[0].unsub, /\/v1\/notify\/unsubscribe\?a=/);
  const emailCopy = "Someone would like to workout with you. Say hello on AeroBeat.";
  assert.ok(h.sentEmail[0].text.startsWith(emailCopy));
  assert.ok(h.sentEmail[0].html.includes(emailCopy));
  assert.doesNotMatch(h.sentEmail[0].text, /\bmove\b/);
  assert.equal(h.sentSms[0].text, "AeroBeat: you have a new friend request. Reply STOP to opt out.");
  // Quiet hours: 22:00 New York → held until 9 am.
  const h2 = await harness();
  await h2.settings.set({ "notify.sms.enabled": true });
  const code2 = await h2.setup("a"); await h2.setup("b"); await h2.optIn("a"); h2.sentSms.length = 0;
  h2.advance(10);
  await h2.call("POST", "/v1/friends/requests", "b", { code: code2 });
  assert.equal((await h2.notify.deliver()).texted, 0);
  h2.advance(11);
  assert.equal((await h2.notify.deliver()).texted, 1);
});

test("STOP opts out; HELP replies; one-click email unsubscribe", async () => {
  const h = await harness();
  await h.setup("a"); await h.optIn("a");
  assert.match((await h.notify.inbound("+14155552671", "help")).reply, /STOP/);
  await h.notify.inbound("+14155552671", "STOP");
  assert.equal((await h.call("GET", "/v1/notify/me", "a")).body.sms.on, false);
  assert.equal((await h.social.query("sms#+14155552671", "optout#")).length, 1);
  const a = await h.id("a");
  const url = new URL(h.notify.unsubscribeUrl(a));
  assert.equal((await h.call("GET", "/v1/notify/unsubscribe", null, undefined, { a, t: "forged" })).status, 400);
  assert.equal((await h.call("GET", "/v1/notify/unsubscribe", null, undefined, { a, t: url.searchParams.get("t") })).status, 200);
  assert.equal((await h.call("POST", "/v1/notify/unsubscribe", null, "List-Unsubscribe=One-Click", { a, t: "forged" })).status, 400);
  assert.equal((await h.call("POST", "/v1/notify/unsubscribe", null, "List-Unsubscribe=One-Click", { a, t: url.searchParams.get("t") })).status, 200, "mailbox one-click POST works without sign-in");
  assert.ok(Object.values((await h.call("GET", "/v1/notify/me", "a")).body.email).every((v) => v === false));
});

test("teen email defaults: friend requests only; can't turn others on; consent proof expires after opt-out", async () => {
  const h = await harness();
  await h.setup("t", 2011);
  const m = (await h.call("GET", "/v1/notify/me", "t")).body;
  assert.deepEqual(m.email, { friend_request: true, request_accepted: false, reactions_digest: false, weekly_digest: false, referral_earned: false });
  assert.equal(m.tz, null, "no New York default");
  assert.equal((await h.call("PUT", "/v1/notify/me", "t", { email: { weekly_digest: true } })).status, 400);
  await h.setup("a"); await h.optIn("a");
  assert.equal((await h.social.query("sms#+14155552671", "consent#"))[0].exp, undefined);
  await h.call("DELETE", "/v1/notify/sms", "a");
  assert.ok((await h.social.query("sms#+14155552671", "consent#"))[0].exp > Date.now() / 1000 + 4 * 365 * 86400);
});

test("adult to teen cancels SMS ownership/pending and unsafe queued email; adult again does not opt in", async () => {
  const h = await harness();
  await h.setup("a"); await h.optIn("a");
  const a = await h.id("a");
  assert.equal((await h.call("PUT", "/v1/me/prefs", "a", { captureOptOut: true, regionOptOut: true })).status, 200);
  await h.call("PUT", "/v1/notify/me", "a", { email: { friend_request: false, weekly_digest: true, reactions_digest: true } });
  await h.notify.notify(a, "friend_request"); // queued SMS while adult
  for (const event of ["request_accepted", "weekly_digest", "reactions_digest", "referral_earned"]) await h.notify.notify(a, event);
  await h.call("POST", "/v1/notify/sms/start", "a", { phone: "4155552671", consent: true });
  const pend = await h.social.get(`ath#${a}`, "smspending");
  assert.ok(pend);
  assert.equal((await h.call("PUT", "/v1/me/age", "a", { month: 1, year: 2011 })).status, 200);
  assert.equal(await h.social.get(`ath#${a}`, "smspending"), null);
  assert.equal(await h.social.get("sms#+14155552671", "owner"), null);
  assert.ok((await h.social.query("sms#+14155552671", "consent#"))[0].exp, "existing opt-out proof expiry retained");
  const prefs = (await h.call("GET", "/v1/notify/me", "a")).body;
  assert.equal(prefs.sms.on, false); assert.equal(prefs.sms.available, false);
  assert.ok(Object.values(prefs.email).every((v) => v === false), "friend-request opt-out preserved");
  assert.equal((await h.call("POST", "/v1/notify/sms/start", "a", { phone: "4155552671", consent: true })).status, 400);
  // Even a pending record left by an old request cannot activate SMS for a teen.
  await h.social.put(`ath#${a}`, "smspending", pend);
  assert.equal((await h.call("POST", "/v1/notify/sms/confirm", "a", { code: pend.code })).status, 400);
  await h.call("PUT", "/v1/me/age", "a", { month: 1, year: 2011 });
  await h.settings.set({ "notify.email.enabled": true, "notify.sms.enabled": true, "notify.postalAddress": "Gambit Games LLC, 123 Test St" });
  const delivered = await h.notify.deliver();
  assert.equal(delivered.texted, 0); assert.equal(delivered.emailed, 0); assert.ok(delivered.dropped >= 4);
  assert.equal(h.sentSms.length + h.sentEmail.length, 0);
  await h.call("PUT", "/v1/me/age", "a", { month: 1, year: 1990 });
  const adult = (await h.call("GET", "/v1/notify/me", "a")).body;
  assert.equal(adult.sms.on, false); assert.deepEqual(adult.email, prefs.email);
  assert.deepEqual((await h.call("GET", "/v1/me", "a")).body.prefs, { captureOptOut: true, regionOptOut: true }, "athlete preferences survive every correction");
});

test("delivery rechecks teen rules even with stale adult notification settings", async () => {
  const h = await harness();
  await h.setup("a"); await h.optIn("a");
  const a = await h.id("a");
  await h.notify.notify(a, "friend_request");
  await h.notify.notify(a, "request_accepted");
  const p = await h.social.getProfile(a);
  await h.social.putProfile(a, { ...p, ageBand: "teen", adultFrom: "2030-01" });
  await h.settings.set({ "notify.email.enabled": true, "notify.sms.enabled": true, "notify.postalAddress": "Gambit Games LLC, 123 Test St" });
  assert.equal((await h.notify.deliver()).dropped, 2);
  assert.equal(h.sentSms.length + h.sentEmail.length, 0);
  await h.notify.notify(a, "friend_request");
  assert.equal((await h.notify.deliver()).emailed, 1, "friend-request email still allowed");
});

test("bounce/complaint suppression drops standard and transactional mail without retry", async () => {
  const h = await harness(Object.assign(new Error("suppressed"), { code: "email_suppressed" }));
  await h.settings.set({ "notify.email.enabled": true, "notify.postalAddress": "Gambit Games LLC, 123 Test St" });
  await h.setup("a");
  await h.notify.notify(await h.id("a"), "friend_request");
  await h.notify.transactional({ to: "owned@example.test", subject: "Test notice", text: "Test only" });
  assert.deepEqual(await h.notify.deliver(), { emailed: 0, texted: 0, held: 0, dropped: 2 });
  assert.equal((await h.social.query("notifyq", "")).length, 0);
});

test("temporary email failure retains queued mail for retry", async () => {
  const h = await harness(new Error("temporary provider failure"));
  await h.settings.set({ "notify.email.enabled": true, "notify.postalAddress": "Gambit Games LLC, 123 Test St" });
  await h.setup("a"); await h.notify.notify(await h.id("a"), "friend_request");
  await assert.rejects(h.notify.deliver(), /temporary provider failure/);
  assert.equal((await h.social.query("notifyq", "")).length, 1);
});

test("complete postal setting is retained below the company line once", async () => {
  const h = await harness();
  const postal = "Gambit Games LLC, 123 Test St, Testville, FL 00000";
  await h.settings.set({ "notify.email.enabled": true, "notify.postalAddress": postal });
  await h.setup("a"); await h.notify.notify(await h.id("a"), "friend_request");
  assert.equal((await h.notify.deliver()).emailed, 1);
  assert.ok(h.sentEmail[0].text.endsWith("\n\nAeroBeat by Gambit Games LLC\n123 Test St, Testville, FL 00000"));
  assert.equal(h.sentEmail[0].text.split("Gambit Games LLC").length - 1, 1);
  const footer = h.sentEmail[0].html.split('<div style="max-width:520px')[1].split("</body>")[0];
  const lines = [...footer.matchAll(/<div(?: style="[^"]*")?>([^<]*)<\/div>/g)].map((m) => m[1]);
  assert.deepEqual(lines, ["AeroBeat by Gambit Games LLC", "123 Test St, Testville, FL 00000"]);
  assert.equal(footer.split("Gambit Games LLC").length - 1, 1);
  assert.match(h.sentEmail[0].html, />Open AeroBeat<\/a>/);
  assert.match(h.sentEmail[0].html, />Unsubscribe<\/a>/);
  assert.match(h.sentEmail[0].html, /font-size:11px;color:#737B84/);
  assert.doesNotMatch(h.sentEmail[0].html.replace(/<[^>]*>/g, ""), /https?:\/\//);
});

test("no postal address: email stays queued even when enabled", async () => {
  const h = await harness();
  await h.settings.set({ "notify.email.enabled": true });
  const code = await h.setup("a"); await h.setup("b");
  await h.call("POST", "/v1/friends/requests", "b", { code });
  assert.equal((await h.notify.deliver()).emailed, 0); assert.equal(h.sentEmail.length, 0);
});
