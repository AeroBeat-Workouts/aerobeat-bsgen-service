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
    sms: { async send(to, text) { sentSms.push({ to, text }); } }, email: { async send(to, subject, text, unsub, html, tracking) { if (emailFailure) throw emailFailure; sentEmail.push({ to, subject, text, unsub, html, tracking }); return { messageId: `ses-${sentEmail.length}` }; } } });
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
  assert.match(h.sentEmail[0].html, /font-size:14px;color:#41657B/);
  assert.doesNotMatch(h.sentEmail[0].html.split("<body")[1].replace(/<[^>]*>/g, ""), /https?:\/\//);
});

test("copyright-only readiness sends notice and counter copy, never social or legacy mail", async () => {
  const h = await harness();
  await h.setup("a");
  await h.notify.notify(await h.id("a"), "friend_request");
  await h.notify.transactional({ to: "owned@example.test", subject: "Legacy", text: "Held" });
  const notice = await h.notify.transactional({ to: "owned@example.test", subject: "Synthetic notice", text: "Complete required notice text", copyright: { noticeId: "synthetic-notice", kind: "notice" } });
  const counter = await h.notify.transactional({ to: "owned@example.test", subject: "Synthetic counter", text: "Complete required counter text", copyright: { noticeId: "synthetic-notice", kind: "counter_notice" } });
  await h.settings.set({ "notify.dmca.email.enabled": true, "notify.postalAddress": "Synthetic postal fixture" });
  assert.equal((await h.notify.deliver()).held, 4, "event readiness is required");
  await h.settings.set({ "notify.dmca.email.deliveryEventsReady": true });
  assert.deepEqual(await h.notify.deliver(), { emailed: 2, texted: 0, held: 2, dropped: 0 });
  for (const [i, queued] of [notice, counter].entries()) {
    assert.deepEqual(h.sentEmail[i].tracking, { notificationId: queued.notificationId });
    assert.equal(h.sentEmail[i].unsub, "");
    assert.doesNotMatch(h.sentEmail[i].html, />Unsubscribe</);
    const receipt = await h.notify.emailDelivery(queued.notificationId);
    assert.equal(receipt.status, "accepted", "SES send acceptance is NOT delivered");
    assert.equal(receipt.events[0].messageId, `ses-${i + 1}`);
    assert.doesNotMatch(JSON.stringify(receipt), /owned@example|Complete required|Synthetic postal/);
  }
  assert.equal((await h.notify.deliver()).emailed, 0, "accepted mail does not resend");
});

test("trusted event seam records durable delivery, bounce and complaint without status downgrade", async () => {
  const h = await harness();
  const { notificationId } = await h.notify.transactional({ to: "owned@example.test", subject: "Synthetic", text: "Protected", copyright: { noticeId: "synthetic", kind: "notice" } });
  const e = { notificationId, messageId: "ses-1", type: /** @type {const} */ ("Delivery"), at: "2026-12-01T17:01:00Z" };
  assert.deepEqual(await h.notify.recordEmailEvent({ ...e, notificationId: "unknown" }), { recorded: false });
  await h.notify.recordEmailEvent(e); await h.notify.recordEmailEvent(e);
  assert.equal((await h.notify.emailDelivery(notificationId)).status, "delivered");
  assert.equal((await h.notify.emailDelivery(notificationId)).events.length, 1, "duplicates overwrite only the same immutable event key");
  await h.notify.recordEmailEvent({ ...e, type: "Bounce" });
  await h.notify.recordEmailEvent(e);
  assert.equal((await h.notify.emailDelivery(notificationId)).status, "bounced");
  await h.notify.recordEmailEvent({ ...e, type: "Complaint" });
  assert.equal((await h.notify.emailDelivery(notificationId)).status, "complained");
  await assert.rejects(h.notify.recordEmailEvent({ ...e, at: "invalid" }), { code: "invalid_request" });
  // Events may arrive before the sender stores acceptance. No second email is sent.
  await h.settings.set({ "notify.dmca.email.enabled": true, "notify.dmca.email.deliveryEventsReady": true, "notify.postalAddress": "Synthetic postal fixture" });
  assert.equal((await h.notify.deliver()).emailed, 0);
  assert.equal((await h.social.query("notifyq", "")).length, 0);
  const reloaded = createNotify({ social: h.social, athletes: { get: async () => null } });
  assert.equal((await reloaded.emailDelivery(notificationId)).status, "complained", "state survives dispatcher recreation");
});

test("a Delivery event during send is not overwritten by later send acceptance", async () => {
  const h = await harness();
  const notify = createNotify({ social: h.social, athletes: { get: async () => null }, settings: h.settings, email: {
    async send(_to, _subject, _text, _unsub, _html, tracking) {
      await notify.recordEmailEvent({ notificationId: tracking.notificationId, messageId: "ses-race", type: "Delivery", at: "2026-12-01T17:01:00Z" });
      return { messageId: "ses-race" };
    },
  } });
  const { notificationId } = await notify.transactional({ to: "owned@example.test", subject: "Synthetic", text: "Protected", copyright: { noticeId: "synthetic", kind: "notice" } });
  await h.settings.set({ "notify.dmca.email.enabled": true, "notify.dmca.email.deliveryEventsReady": true, "notify.postalAddress": "Synthetic postal fixture" });
  assert.equal((await notify.deliver()).emailed, 1);
  const receipt = await notify.emailDelivery(notificationId);
  assert.equal(receipt.status, "delivered");
  assert.deepEqual(receipt.events.map((e) => e.type).sort(), ["Delivery", "accepted"]);
});

test("copyright suppression is durable and provider failures stay queued", async () => {
  for (const suppressed of [true, false]) {
    const h = await harness(Object.assign(new Error("provider failure"), suppressed ? { code: "email_suppressed" } : {}));
    const { notificationId } = await h.notify.transactional({ to: "owned@example.test", subject: "Synthetic", text: "Protected", copyright: { noticeId: "synthetic", kind: "notice" } });
    await h.settings.set({ "notify.dmca.email.enabled": true, "notify.dmca.email.deliveryEventsReady": true, "notify.postalAddress": "Synthetic postal fixture" });
    if (suppressed) assert.equal((await h.notify.deliver()).dropped, 1);
    else await assert.rejects(h.notify.deliver(), /provider failure/);
    assert.equal((await h.notify.emailDelivery(notificationId)).status, suppressed ? "suppressed" : "queued");
    assert.equal((await h.social.query("notifyq", "")).length, suppressed ? 0 : 1);
  }
});

test("ops-only flag sends fixed internal mail without footer and preserves legacy/social/copyright holds", async () => {
  const h = await harness();
  await h.setup("a");
  await h.notify.notify(await h.id("a"), "friend_request");
  await h.optIn("a");
  await h.notify.notify(await h.id("a"), "referral_earned");
  await h.notify.transactional({ to: "legacy@example.test", subject: "Old queue", text: "Held" });
  await h.notify.transactional({ to: "legal@example.test", subject: "Notice", text: "Held", copyright: { noticeId: "n", kind: "notice" } });
  const { notificationId } = await h.notify.opsNightly({ text: "Synthetic readiness failure <escaped>" });
  assert.equal((await h.notify.deliver()).held, 5);
  await h.settings.set({ "notify.opsNightly.email.enabled": "true" });
  assert.equal((await h.notify.deliver()).emailed, 0, "only actual boolean true enables ops");
  await h.settings.set({ "notify.opsNightly.email.enabled": true });
  assert.deepEqual(await h.notify.deliver(), { emailed: 1, texted: 0, held: 4, dropped: 0 });
  const m = h.sentEmail[0];
  assert.equal(m.to, "aerobeat.workouts@gmail.com");
  assert.equal(m.subject, "AeroBeat nightly readiness needs attention");
  assert.equal(m.text, "Synthetic readiness failure <escaped>");
  assert.match(m.html, /&lt;escaped&gt;/);
  assert.match(m.html, /AeroBeat by Gambit Games LLC<\/div>Internal operations<\/div>/);
  assert.doesNotMatch(m.html + m.text, /Unsubscribe|Open AeroBeat|postal|123 Test St/i);
  assert.equal(m.unsub, ""); assert.deepEqual(m.tracking, { notificationId });
  assert.equal((await h.notify.emailDelivery(notificationId)).status, "accepted");
  await h.notify.recordEmailEvent({ notificationId, messageId: "ses-1", type: "Delivery", at: "2026-12-01T17:01:00Z" });
  const reloaded = createNotify({ social: h.social, athletes: { get: async () => null } });
  assert.equal((await reloaded.emailDelivery(notificationId)).status, "delivered");
  assert.equal((await h.notify.deliver()).emailed, 0);
});

test("ops rejects overrides and malformed persisted tags/recipients, even with global enabled", async () => {
  const h = await harness();
  for (const extra of [{ to: "other@example.test" }, { subject: "Other" }, { tag: "other" }]) {
    await assert.rejects(h.notify.opsNightly({ text: "failure", ...extra }), { code: "invalid_request" });
  }
  for (const change of [{ to: "other@example.test" }, { tag: "wrong" }, { tag: undefined }, { channel: "sms" }, { event: "transactional" }]) {
    const { notificationId } = await h.notify.opsNightly({ text: "failure" });
    const sk = `email#${notificationId}`;
    await h.social.put("notifyq", sk, { ...await h.social.get("notifyq", sk), ...change });
  }
  await h.settings.set({ "notify.email.enabled": true, "notify.sms.enabled": true, "notify.postalAddress": "Synthetic postal", "notify.opsNightly.email.enabled": true });
  assert.equal((await h.notify.deliver()).held, 5);
  assert.equal(h.sentEmail.length + h.sentSms.length, 0);
  const valid = await h.notify.opsNightly({ text: "held when ops off" });
  await h.settings.set({ "notify.opsNightly.email.enabled": false });
  assert.equal((await h.notify.deliver()).emailed, 0, "global flag never enables ops");
  assert.equal((await h.notify.emailDelivery(valid.notificationId)).status, "queued");
  assert.equal((await h.call("POST", "/v1/notify/event", "a", { event: "ops-nightly" })).status >= 400, true);
  await assert.rejects(h.notify.notify("a", "ops-nightly"), { code: "invalid_request" });
});

test("narrow ops setting uses existing admin-only boolean settings contract", async () => {
  const h = await harness();
  const api = createApi({ pipeline: /** @type {any} */ ({}), settings: h.settings,
    resolveIdentity: async token => token ? { subject: token, tier: token === "admin" ? "admin" : "free", verified: true } : null });
  const put = (token, value) => api.handle({ method: "PUT", path: "/v1/admin/settings", headers: token ? { authorization: `Bearer ${token}` } : {}, body: { reason: "Synthetic ops test", changes: { "notify.opsNightly.email.enabled": value } } });
  assert.equal((await put(null, true)).status, 401);
  assert.equal((await put("athlete", true)).status, 403);
  for (const v of ["true", 1, null, {}]) assert.equal((await put("admin", v)).status, 400);
  for (const v of [true, false]) {
    assert.equal((await put("admin", v)).status, 200);
    assert.equal((await h.settings.all())["notify.opsNightly.email.enabled"], v);
  }
});

test("no postal address: email stays queued even when enabled", async () => {
  const h = await harness();
  await h.settings.set({ "notify.email.enabled": true });
  const code = await h.setup("a"); await h.setup("b");
  await h.call("POST", "/v1/friends/requests", "b", { code });
  assert.equal((await h.notify.deliver()).emailed, 0); assert.equal(h.sentEmail.length, 0);
});
