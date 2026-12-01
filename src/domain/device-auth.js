// @ts-check
// Device-code sign-in for headsets (RFC 8628 style): the headset shows a short code and a
// QR link; the athlete approves on a phone or PC where they are already signed in; the
// headset then receives an AeroBeat session token.
//
// AeroBeat session tokens are HMAC-signed by the service (not Cognito):
//   abs1.<base64url(JSON {sub, typ: "id"|"refresh", exp})>.<base64url(HMAC-SHA256)>
// The id token lasts 24 h, the refresh token 90 days. They resolve to the same athlete
// record as a Cognito sign-in, so every route treats them alike.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "BCDFGHJKLMNPQRSTVWXZ23456789"; // no vowels (no words), no 0/1/O/I
export const DEVICE_TTL_SEC = 600, POLL_INTERVAL_SEC = 5, ID_TTL_SEC = 86_400, REFRESH_TTL_SEC = 90 * 86_400;

const b64u = (/** @type {Buffer | string} */ b) => Buffer.from(b).toString("base64url");

/** @param {string} key */
export function createSessionTokens(key) {
  const k = Buffer.from(key);
  const sign = (/** @type {string} */ body) => b64u(createHmac("sha256", k).update(body).digest());
  return {
    /** @param {string} sub @param {"id" | "refresh"} typ @param {number} now */
    issue(sub, typ, now) {
      const body = b64u(JSON.stringify({ sub, typ, exp: Math.floor(now / 1000) + (typ === "id" ? ID_TTL_SEC : REFRESH_TTL_SEC) }));
      return `abs1.${body}.${sign(body)}`;
    },
    /** @param {string} token @param {"id" | "refresh"} typ @param {number} now @returns {string | null} athleteId */
    verify(token, typ, now) {
      const [v, body, sig] = String(token).split(".");
      if (v !== "abs1" || !body || !sig) return null;
      const want = Buffer.from(sign(body)), got = Buffer.from(sig);
      if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
      try {
        const c = JSON.parse(Buffer.from(body, "base64url").toString());
        return c.typ === typ && c.exp * 1000 > now && typeof c.sub === "string" ? c.sub : null;
      } catch { return null; }
    },
  };
}

/** @param {() => number} [rnd] */
function userCode(rnd = () => randomBytes(1)[0]) {
  let s = ""; for (let i = 0; i < 8; i++) s += ALPHABET[rnd() % ALPHABET.length];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}
/** @param {string} c */
export const normalizeUserCode = (c) => String(c ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");

/**
 * @param {{store: {get: (k: string) => Promise<any>, put: (k: string, v: any, ttlSec: number) => Promise<void>, del: (k: string) => Promise<void>},
 *   tokens: ReturnType<typeof createSessionTokens>, verificationUri: string, now?: () => number}} o
 */
export function createDeviceAuth({ store, tokens, verificationUri, now = Date.now }) {
  const err = (/** @type {string} */ code, /** @type {string} */ message, status = 400) => Object.assign(new Error(message), { code, status });
  return {
    async start() {
      const deviceCode = randomBytes(24).toString("base64url");
      const code = userCode();
      const t = now();
      await store.put(`device#${deviceCode}`, { userCode: code, status: "pending", expiresAt: t + DEVICE_TTL_SEC * 1000, lastPoll: 0 }, DEVICE_TTL_SEC);
      await store.put(`usercode#${code}`, { deviceCode, expiresAt: t + DEVICE_TTL_SEC * 1000 }, DEVICE_TTL_SEC);
      return { deviceCode, userCode: code, verificationUri, verificationUriComplete: `${verificationUri}?user_code=${code}`, expiresIn: DEVICE_TTL_SEC, interval: POLL_INTERVAL_SEC };
    },
    /** @param {string} code @param {string} athleteId */
    async approve(code, athleteId) {
      const uc = normalizeUserCode(code);
      const link = await store.get(`usercode#${uc}`);
      if (!link || link.expiresAt < now()) throw err("invalid_request", "That code is not valid or has expired. Start again on the headset.");
      const d = await store.get(`device#${link.deviceCode}`);
      if (!d || d.status !== "pending") throw err("invalid_request", "That code was already used.");
      await store.put(`device#${link.deviceCode}`, { ...d, status: "approved", athleteId }, Math.ceil((d.expiresAt - now()) / 1000));
      await store.del(`usercode#${uc}`);
      return { approved: true };
    },
    /** @param {string} deviceCode */
    async poll(deviceCode) {
      const d = deviceCode ? await store.get(`device#${deviceCode}`) : null;
      const t = now();
      if (!d || d.expiresAt < t) throw err("expired_token", "The code expired. Start again.");
      if (d.status === "pending") {
        const tooFast = t - d.lastPoll < (POLL_INTERVAL_SEC - 1) * 1000;
        await store.put(`device#${deviceCode}`, { ...d, lastPoll: t }, Math.ceil((d.expiresAt - t) / 1000));
        if (tooFast) throw err("slow_down", "Polling too fast.", 429);
        throw err("authorization_pending", "Waiting for approval.");
      }
      await store.del(`device#${deviceCode}`); // one use
      return { idToken: tokens.issue(d.athleteId, "id", t), refreshToken: tokens.issue(d.athleteId, "refresh", t), expiresIn: ID_TTL_SEC };
    },
    /** @param {string} refreshToken */
    refresh(refreshToken) {
      const t = now();
      const sub = tokens.verify(refreshToken, "refresh", t);
      if (!sub) throw err("unauthenticated", "Sign in again.", 401);
      return { idToken: tokens.issue(sub, "id", t), refreshToken: tokens.issue(sub, "refresh", t), expiresIn: ID_TTL_SEC };
    },
  };
}
