// @ts-check
// Friends, slice 6: notifications. Plan: aerobeat-web-assembly/.plans/2026-12-01-friends-design.md §7.
//
// Channels: in-game (always), email (per-event switches), SMS (adults only, explicit
// double opt-in). Sending stays OFF until the providers are ready (SES production access,
// a registered toll-free number): `notify.email.enabled` and `notify.sms.enabled` settings.
// Until then messages are only queued and logged, never sent.
//
// SMS rules: consent text versioned and kept 5 years (TCPA); STOP/HELP keywords; quiet hours
// 9 am–8 pm in the athlete's time zone (anything else waits until 9 am); at most 1 a day and
// 3 a week. Message bodies never include another athlete's handle.

import { randomInt, randomUUID, createHmac } from "node:crypto";
import { renderNotificationEmail } from "./notify-email.js";
import { ServiceError } from "./errors.js";
import { isDeepStrictEqual } from "node:util";

/** Apply only the notification fields, never an old handle. Retry an unrelated profile change.
 * @param {any} social @param {string} a @param {any} p @param {any} patch */
async function saveNotify(social, a, p, patch) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const next = { ...p, notify: { ...p.notify, ...patch } };
    if (await social.putProfile(a, next, p)) return;
    const fresh = await social.getProfile(a);
    if (!fresh || fresh.ageBand !== p.ageBand || fresh.adultFrom !== p.adultFrom ||
        fresh.createdAt !== p.createdAt || !isDeepStrictEqual(fresh.notify, p.notify)) break;
    p = fresh;
  }
  throw new ServiceError("input_stale", "Your profile changed. Reload and try again.");
}

const OPS_NIGHTLY_TO = "aerobeat.workouts@gmail.com";
const OPS_NIGHTLY_SUBJECT = "AeroBeat nightly readiness needs attention";
/** @param {any} m */
const isOpsNightly = (m) => m.event === "ops-nightly" && m.tag === "ops-nightly" && m.channel === "email" && m.to === OPS_NIGHTLY_TO && m.subject === OPS_NIGHTLY_SUBJECT && !m.athleteId && !m.copyright && Boolean(m.notificationId);

export const EVENTS = ["friend_request", "request_accepted", "reactions_digest", "weekly_digest", "referral_earned"];
const EMAIL_DEFAULT = { friend_request: true, request_accepted: true, reactions_digest: false, weekly_digest: false, referral_earned: true };
// Teens: email only for friend requests (plan §2); they can't earn referrals.
const EMAIL_DEFAULT_TEEN = { friend_request: true, request_accepted: false, reactions_digest: false, weekly_digest: false, referral_earned: false };
const SMS_EVENTS = new Set(["friend_request", "referral_earned"]);
export const CONSENT_VERSION = "2026-12-01";
export const CONSENT_TEXT = "Text me AeroBeat friend alerts. Up to 3 msgs/week. Msg & data rates may apply. Reply STOP to cancel, HELP for help. Consent is not required to use AeroBeat.";
const SMS_TEXT = {
  friend_request: "AeroBeat: you have a new friend request. Reply STOP to opt out.",
  referral_earned: "AeroBeat: a friend you invited subscribed, so you've earned a free month. Reply STOP to opt out.",
};
const HELP_TEXT = "AeroBeat friend alerts. Help: aerobeat.workouts@gmail.com. Reply STOP to opt out.";
const QUIET_START = 9, QUIET_END = 20; // local hours allowed: [9, 20)
const DAY = 86_400_000;
// Store expiries (TTL) use the wall clock, since stores compare against it; logic uses now().

const err = (/** @type {string} */ code, /** @type {string} */ m) => Object.assign(new Error(m), { code });
const bad = (/** @type {string} */ m) => { throw err("invalid_request", m); };

/** US numbers only for now, E.164. @param {unknown} p */
export function normalizePhone(p) {
  const d = String(p ?? "").replace(/[^\d+]/g, "");
  const m = /^(?:\+?1)?([2-9]\d{2}[2-9]\d{6})$/.exec(d);
  if (!m) bad("enter a US mobile number");
  return `+1${/** @type {RegExpExecArray} */ (m)[1]}`;
}

/** Local hour in a time zone. @param {number} t @param {string} tz */
export function localHour(t, tz) {
  return Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(new Date(t)));
}
/** Next time (≥ t) inside 9 am–8 pm local. @param {number} t @param {string} tz */
export function nextSendable(t, tz) {
  let x = t;
  for (let i = 0; i < 48 && !(localHour(x, tz) >= QUIET_START && localHour(x, tz) < QUIET_END); i++) x = Math.ceil((x + 1) / 3_600_000) * 3_600_000;
  return x;
}
/** @param {unknown} tz */
function checkTz(tz) {
  try { new Intl.DateTimeFormat("en-US", { timeZone: String(tz) }); return String(tz); } catch { return bad("unknown time zone"); }
}

/** Preserve email opt-outs while enforcing the teen event allowlist. @param {any} p */
export function teenNotifyPreferences(p) {
  return { ...(p?.notify ?? {}), sms: null, email: { ...EMAIL_DEFAULT_TEEN, friend_request: p?.notify?.email?.friend_request ?? true } };
}

/** Shared by Settings/STOP and age corrections; retain consent proof, not SMS ownership.
 * @param {import("./friend-graph.js").SocialItems & {getProfile: (a: string) => Promise<any>, putProfile: (a: string, p: any, expected: any) => Promise<boolean>}} social
 * @param {string} a @param {string} via @param {number} now
 */
export async function stopSms(social, a, via, now) {
  await social.del(`ath#${a}`, "smspending");
  const p = await social.getProfile(a);
  const phone = p?.notify?.sms?.phone;
  if (!phone) return { on: false };
  const at = new Date(now).toISOString();
  const keep = Math.floor(Date.now() / 1000) + 5 * 365 * 86_400;
  await social.put(`sms#${phone}`, `optout#${at}`, { athleteId: a, at, via }, keep);
  for (const c of await social.query(`sms#${phone}`, "consent#")) if (!c.exp) { const { sk, exp: _e, ...d } = c; await social.put(`sms#${phone}`, sk, d, keep); }
  await social.del(`sms#${phone}`, "owner");
  await saveNotify(social, a, p, { sms: null });
  return { on: false };
}

/**
 * @param {{social: import("./friend-graph.js").SocialItems & {getProfile: (a: string) => Promise<any>, putProfile: (a: string, p: any, expected: any) => Promise<boolean>},
 *   athletes: {get: (a: string) => Promise<any>}, settings?: {all: () => Promise<Record<string, unknown>>},
 *   email?: {send: (to: string, subject: string, text: string, unsubscribeUrl: string, html?: string, tracking?: {notificationId: string}) => Promise<void | {messageId: string}>},
 *   sms?: {send: (to: string, text: string) => Promise<void>},
 *   unsubscribeSecret?: string, now?: () => number}} o
 */
export function createNotify({ social, athletes, settings, email, sms, unsubscribeSecret = "dev", now = Date.now }) {
  const conf = async () => ({ "notify.email.enabled": false, "notify.sms.enabled": false, ...(settings ? await settings.all() : {}) });
  const P = (/** @type {string} */ a) => `ath#${a}`;
  const iso = () => new Date(now()).toISOString();
  const adult = (/** @type {any} */ p) => p?.ageBand === "adult" || (p?.ageBand === "teen" && p.adultFrom && iso().slice(0, 7) >= p.adultFrom);
  /** Time zone: the athlete's browser zone once the game sends it; null until then (SMS waits for it). @param {any} p */
  const prefsOf = (p) => ({ email: adult(p) ? { ...EMAIL_DEFAULT, ...(p?.notify?.email ?? {}) } : teenNotifyPreferences(p).email, sms: adult(p) ? p?.notify?.sms ?? null : null, tz: p?.notify?.tz ?? null });
  const unsubToken = (/** @type {string} */ a) => createHmac("sha256", unsubscribeSecret).update(`unsub:${a}`).digest("base64url").slice(0, 24);

  return {
    CONSENT_TEXT,
    /** @param {string} a */
    async get(a) {
      const p = await social.getProfile(a);
      if (!p?.ageBand) throw err("age_required", "age is required first");
      const n = prefsOf(p);
      return { email: n.email, sms: n.sms ? { phone: `***-***-${n.sms.phone.slice(-4)}`, on: true } : { on: false, available: adult(p) }, tz: n.tz, consentText: adult(p) ? CONSENT_TEXT : null };
    },
    /** Email switches and time zone. @param {string} a @param {any} b */
    async update(a, b) {
      const p = await social.getProfile(a);
      if (!p?.ageBand) throw err("age_required", "age is required first");
      const n = prefsOf(p);
      if (b?.email !== undefined) {
        if (!b.email || typeof b.email !== "object") bad("email must be an object");
        for (const [k, v] of Object.entries(b.email)) {
          if (!EVENTS.includes(k)) bad(`unknown event ${k}`); if (typeof v !== "boolean") bad(`email.${k} must be true or false`);
          if (!adult(p) && v && k !== "friend_request") bad("athletes under 18 get email only for friend requests");
          n.email[k] = v;
        }
      }
      if (b?.tz !== undefined) n.tz = checkTz(b.tz);
      await saveNotify(social, a, p, { email: n.email, tz: n.tz });
      return this.get(a);
    },

    /** SMS step 1: phone + explicit consent; sends a 6-digit code. Adults only. @param {string} a @param {any} b @param {string} [ip] */
    async smsStart(a, b, ip) {
      const p = await social.getProfile(a);
      if (!adult(p)) bad("text messages are for athletes 18 and over");
      if (b?.consent !== true) bad("tick the box to agree to text messages");
      const phone = normalizePhone(b?.phone);
      // Quiet hours need the athlete's own time zone: the game sends the browser's.
      const tz = b?.tz !== undefined ? checkTz(b.tz) : prefsOf(p).tz;
      if (!tz) bad("time zone is required (the game sends the browser's)");
      if (tz !== prefsOf(p).tz) await saveNotify(social, a, p, { tz });
      const n = await social.bump(`smsstart#${a}#${iso().slice(0, 10)}`, 2 * 86_400);
      if (n > 5) throw err("rate_limited", "too many codes today");
      const code = String(randomInt(1_000_000)).padStart(6, "0");
      await social.put(P(a), "smspending", { phone, code, ip: ip ?? null, at: iso(), tries: 0 }, Math.floor(Date.now() / 1000) + 900);
      const c = await conf();
      if (c["notify.sms.enabled"] === true && sms) await sms.send(phone, `AeroBeat code: ${code}. Reply STOP to opt out.`);
      return { sent: c["notify.sms.enabled"] === true && Boolean(sms), ...(c["notify.sms.enabled"] === true ? {} : { pending: "text messages aren't switched on yet" }) };
    },
    /** SMS step 2: the code proves the phone; consent is recorded. @param {string} a @param {any} b */
    async smsConfirm(a, b) {
      const p = await social.getProfile(a);
      if (!adult(p)) bad("text messages are for athletes 18 and over");
      const pend = await social.get(P(a), "smspending");
      if (!pend) bad("start again: the code expired");
      if (pend.tries >= 5) bad("too many tries; start again");
      if (String(b?.code ?? "") !== pend.code) { await social.put(P(a), "smspending", { ...pend, tries: pend.tries + 1 }, Math.floor(Date.now() / 1000) + 900); bad("that code doesn't match"); }
      await social.del(P(a), "smspending");
      // Proof of consent, kept 5 years after opt-out (TCPA's 4-year window plus margin).
      await social.put(`sms#${pend.phone}`, `consent#${iso()}`, { athleteId: a, version: CONSENT_VERSION, text: CONSENT_TEXT, at: iso(), ip: pend.ip, method: "web double opt-in" });
      await social.put(`sms#${pend.phone}`, "owner", { athleteId: a });
      await saveNotify(social, a, p, { sms: { phone: pend.phone, since: iso(), version: CONSENT_VERSION } });
      return { on: true };
    },
    /** Opt out (Settings, or STOP). @param {string} a @param {string} via */
    async smsStop(a, via = "settings") {
      return stopSms(social, a, via, now());
    },
    /** Inbound keyword (from the SMS provider). @param {string} phone @param {string} text */
    async inbound(phone, text) {
      const kw = String(text ?? "").trim().toUpperCase();
      const owner = (await social.get(`sms#${phone}`, "owner"))?.athleteId;
      if (["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"].includes(kw)) { if (owner) await this.smsStop(owner, "STOP"); return { reply: null }; }
      if (kw === "HELP" || kw === "INFO") return { reply: HELP_TEXT };
      return { reply: null };
    },

    /** One-click email unsubscribe (link and List-Unsubscribe). @param {string} a @param {string} token */
    async unsubscribe(a, token) {
      if (token !== unsubToken(a)) bad("invalid unsubscribe link");
      const p = await social.getProfile(a);
      if (!p) return { unsubscribed: true };
      await saveNotify(social, a, p, { email: Object.fromEntries(EVENTS.map((e) => [e, false])) });
      return { unsubscribed: true };
    },
    unsubscribeUrl: (/** @type {string} */ a) => `https://api.aerobeat-workouts.com/v1/notify/unsubscribe?a=${encodeURIComponent(a)}&t=${unsubToken(a)}`,

    /**
     * Queue an event for an athlete. In-game alerts read the queue; email and SMS go out from
     * deliver() when enabled. @param {string} a @param {string} event
     */
    async notify(a, event) {
      if (!EVENTS.includes(event)) bad(`unknown event ${event}`);
      const p = await social.getProfile(a);
      if (!p?.ageBand) return { queued: false };
      const n = prefsOf(p);
      const wantSms = Boolean(n.sms && n.tz && SMS_EVENTS.has(event) && adult(p));
      // SMS replaces email for that event (one alert, not two); email remains the fallback.
      const channels = wantSms ? ["sms"] : n.email[event] ? ["email"] : [];
      const id = `${iso()}#${randomInt(1e6)}`;
      for (const ch of channels) await social.put("notifyq", `${ch}#${id}#${a}`, { athleteId: a, event, channel: ch, at: iso(), notBefore: ch === "sms" ? nextSendable(now(), /** @type {string} */ (n.tz)) : now() }, Math.floor(Date.now() / 1000) + 7 * 86_400);
      return { queued: channels };
    },

    /** Queue protected transactional mail. Copyright metadata is supplied only by the DMCA domain.
     * @param {{athleteId?: string, to?: string, subject: string, text: string, copyright?: {noticeId: string, kind: "notice" | "counter_notice"}}} m */
    async transactional(m) {
      const notificationId = randomUUID();
      if (m.copyright) {
        if (!m.copyright.noticeId || !["notice", "counter_notice"].includes(m.copyright.kind)) bad("invalid copyright notification");
        // Durable receipt contains no recipient, message text or private mailing footer.
        await social.put("notifydelivery", notificationId, { notificationId, copyright: m.copyright, at: iso(), status: "queued" });
      }
      await social.put("notifyq", `email#${notificationId}`, { ...m, notificationId, event: "transactional", channel: "email", at: iso(), notBefore: now() }, Math.floor(Date.now() / 1000) + 30 * 86_400);
      return { queued: ["email"], notificationId };
    },

    /** Internal nightly controller only. No caller-controlled recipient, subject or tag.
     * @param {{text: string}} m */
    async opsNightly(m) {
      if (!m || typeof m.text !== "string" || !m.text.trim() || Object.keys(m).some(k => k !== "text")) bad("invalid nightly operations notification");
      const notificationId = randomUUID();
      await social.put("notifydelivery", notificationId, { notificationId, tag: "ops-nightly", at: iso(), status: "queued" });
      await social.put("notifyq", `email#${notificationId}`, { notificationId, tag: "ops-nightly", event: "ops-nightly", channel: "email", to: OPS_NIGHTLY_TO, subject: OPS_NIGHTLY_SUBJECT, text: m.text, at: iso(), notBefore: now() }, Math.floor(Date.now() / 1000) + 30 * 86_400);
      return { queued: ["email"], notificationId };
    },

    /** Internal provider seam only; never expose this through an unauthenticated API.
     * Immutable event rows avoid races with send acceptance and duplicate provider events.
     * @param {{notificationId: string, messageId: string, type: "Delivery" | "Bounce" | "Complaint", at: string}} e */
    async recordEmailEvent(e) {
      if (!e.notificationId || !e.messageId || !["Delivery", "Bounce", "Complaint"].includes(e.type) || !Number.isFinite(Date.parse(e.at))) bad("invalid email event");
      const receipt = await social.get("notifydelivery", e.notificationId);
      if (!receipt?.copyright && receipt?.tag !== "ops-nightly") return { recorded: false };
      await social.put("notifydelivery", `${e.notificationId}#${e.type}#${e.messageId}`, { notificationId: e.notificationId, messageId: e.messageId, type: e.type, at: e.at });
      return { recorded: true };
    },

    /** Protected operator/internal read. Delivery means recipient mail-server acceptance, not inbox arrival.
     * @param {string} notificationId */
    async emailDelivery(notificationId) {
      const receipt = await social.get("notifydelivery", notificationId);
      if (!receipt) return null;
      const events = await social.query("notifydelivery", `${notificationId}#`);
      const has = (/** @type {string} */ type) => events.some((e) => e.type === type);
      const status = has("Complaint") ? "complained" : has("Bounce") ? "bounced" : has("Delivery") ? "delivered" : has("suppressed") ? "suppressed" : has("accepted") ? "accepted" : has("no_recipient") ? "no_recipient" : "queued";
      return { ...receipt, status, events };
    },

    /** Deliver due messages (scheduled). Sending stays off until enabled. */
    async deliver() {
      const c = await conf();
      const out = { emailed: 0, texted: 0, held: 0, dropped: 0 };
      /** Known bounce/complaint suppression is permanent; other failures retain the queued row.
       * @param {string} to @param {string} subject @param {string} text @param {string} unsub @param {string} postal @param {string} [notificationId] @param {boolean} [opsNightly] */
      const sendEmail = async (to, subject, text, unsub, postal, notificationId, opsNightly = false) => {
        const view = renderNotificationEmail({ subject, text, unsubscribeUrl: unsub, postalAddress: postal, opsNightly });
        try {
          const accepted = await /** @type {any} */ (email).send(to, subject, view.text, unsub, view.html, notificationId ? { notificationId } : undefined);
          if (notificationId) {
            if (!accepted?.messageId) throw err("email_acceptance_unknown", "Provider did not return a message identifier");
            await social.put("notifydelivery", `${notificationId}#accepted#${accepted.messageId}`, { notificationId, messageId: accepted.messageId, type: "accepted", at: iso() });
          }
          out.emailed++;
        } catch (e) {
          if (/** @type {any} */ (e).code !== "email_suppressed") throw e;
          if (notificationId) await social.put("notifydelivery", `${notificationId}#suppressed`, { notificationId, type: "suppressed", at: iso() });
          out.dropped++;
        }
      };
      for (const m of await social.query("notifyq", "")) {
        if (m.notBefore > now()) { out.held++; continue; }
        // Only exact internal ops rows bypass global/postal gates; malformed tags never fall through.
        if (m.event === "ops-nightly" || m.tag !== undefined) {
          if (!isOpsNightly(m) || c["notify.opsNightly.email.enabled"] !== true || !email) { out.held++; continue; }
          const receipt = await this.emailDelivery(m.notificationId);
          if (receipt?.tag !== "ops-nightly") { out.held++; continue; }
          if (!receipt.events.some(e => ["accepted", "Delivery", "Bounce", "Complaint", "suppressed"].includes(e.type))) {
            await sendEmail(OPS_NIGHTLY_TO, OPS_NIGHTLY_SUBJECT, m.text, "", "", m.notificationId, true);
          }
          await social.del("notifyq", m.sk);
          continue;
        }
        // Existing social/transactional mail still requires the sender's postal address.
        const postal = String(c["notify.postalAddress"] ?? "").trim();
        const copyright = m.event === "transactional" && m.copyright && m.notificationId;
        // The narrow copyright switch never enables social email or SMS. Provider events
        // must be installed first; untagged historical transactional rows stay globally gated.
        const dmcaOn = copyright && c["notify.dmca.email.enabled"] === true && c["notify.dmca.email.deliveryEventsReady"] === true;
        const on = m.channel === "email" ? (c["notify.email.enabled"] === true || dmcaOn) && email && postal : c["notify.sms.enabled"] === true && sms;
        if (!on) { out.held++; continue; }
        const p = await social.getProfile(m.athleteId);
        const n = prefsOf(p);
        if (m.channel === "sms") {
          if (!adult(p) || !n.sms) { await social.del("notifyq", m.sk); out.dropped++; continue; }
          const h = localHour(now(), n.tz ?? "UTC");
          if (h < QUIET_START || h >= QUIET_END) { out.held++; continue; }
          const day = await social.bump(`smsday#${m.athleteId}#${iso().slice(0, 10)}`, 2 * 86_400);
          const wk = (await social.query(P(m.athleteId), "smssent#")).filter((x) => now() - Date.parse(x.at) < 7 * DAY).length;
          if (day > 1 || wk >= 3) {
            // Over the text cap: fall back to email (if that event's email is on), else in game only.
            await social.del("notifyq", m.sk);
            if (n.email[m.event]) await social.put("notifyq", `email#${m.sk.slice(4)}`, { ...m, sk: undefined, channel: "email", notBefore: now() }, Math.floor(Date.now() / 1000) + 7 * 86_400);
            out.dropped++; continue;
          }
          await /** @type {any} */ (sms).send(n.sms.phone, SMS_TEXT[/** @type {keyof typeof SMS_TEXT} */ (m.event)] ?? "AeroBeat: you have a new friend update. Reply STOP to opt out.");
          await social.put(P(m.athleteId), `smssent#${iso()}`, { at: iso() }, Math.floor(Date.now() / 1000) + 8 * 86_400);
          out.texted++;
        } else if (m.event === "transactional") {
          // Legally required notices (DMCA): not a marketing switch, so no per-event opt-out.
          const to = m.to ?? (m.athleteId ? (await athletes.get(m.athleteId))?.email : null);
          if (!to) {
            if (copyright) await social.put("notifydelivery", `${m.notificationId}#no_recipient`, { notificationId: m.notificationId, type: "no_recipient", at: iso() });
            await social.del("notifyq", m.sk); out.dropped++; continue;
          }
          // A persisted acceptance or provider event prevents a resend if queue deletion failed.
          const prior = copyright ? await this.emailDelivery(m.notificationId) : null;
          if (!prior?.events.some((e) => ["accepted", "Delivery", "Bounce", "Complaint", "suppressed"].includes(e.type))) {
            await sendEmail(to, m.subject, m.text, "", postal, copyright ? m.notificationId : undefined);
          }
        } else {
          const ath = await athletes.get(m.athleteId);
          if (!p?.ageBand || !ath?.email || !n.email[m.event]) { await social.del("notifyq", m.sk); out.dropped++; continue; }
          const subj = { friend_request: "You have a new friend request on AeroBeat", request_accepted: "Your AeroBeat friend request was accepted", reactions_digest: "Your friends cheered your workouts", weekly_digest: "Your AeroBeat week", referral_earned: "You've earned a free month of AeroBeat" }[/** @type {"friend_request"} */ (m.event)];
          const text = { friend_request: "Someone would like to workout with you. Say hello on AeroBeat.", request_accepted: "You're connected! Your next workout has a little more encouragement.", reactions_digest: "Your friends sent some encouragement. Take a look at their cheers.", weekly_digest: "Another week of moving, together. See your latest progress.", referral_earned: "Thanks for sharing AeroBeat. Enjoy your free month." }[/** @type {"friend_request"} */ (m.event)];
          await sendEmail(ath.email, subj, text, this.unsubscribeUrl(m.athleteId), postal);
        }
        await social.del("notifyq", m.sk);
      }
      return out;
    },

    /** In-game alerts: pending friend requests count (the dot). @param {string} a */
    async alerts(a) { return { requests: (await social.query(P(a), "in#")).length }; },
  };
}
