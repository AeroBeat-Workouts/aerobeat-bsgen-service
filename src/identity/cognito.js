// @ts-check
// Athlete identity from Amazon Cognito ID tokens.
//
// The game signs athletes in through Cognito's hosted pages and sends the ID token as
// `Authorization: Bearer <token>`. This verifies it locally (RS256 against the pool's
// public keys, cached), with no AWS call per request, and maps it to a principal.
//
// Tier comes from the `custom:tier` attribute, which only the service can write (the
// game's app client cannot). Missing means `free`: every new account starts free.
// A tier change shows up when the athlete's token next refreshes (at most an hour).

import { createPublicKey, createVerify } from "node:crypto";

const TIERS = new Set(["free", "paid", "admin"]);

/**
 * @param {{region: string, userPoolId: string, clientId: string, fetch?: typeof globalThis.fetch, now?: () => number}} o
 * @returns {(token: string | undefined) => Promise<{subject: string, tier: string, verified: boolean, email?: string} | null>}
 */
export function createCognitoIdentity({ region, userPoolId, clientId, fetch = globalThis.fetch, now = Date.now }) {
  const issuer = `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;
  /** @type {Map<string, import("node:crypto").KeyObject>} */
  let keys = new Map();
  let fetchedAt = 0;

  /** @param {string} kid */
  async function keyFor(kid) {
    if (!keys.has(kid) && now() - fetchedAt > 60_000) {
      const res = await fetch(`${issuer}/.well-known/jwks.json`);
      if (!res.ok) throw Object.assign(new Error(`cannot load sign-in keys (${res.status})`), { code: "internal" });
      const { keys: list } = /** @type {{keys: Array<Record<string, string>>}} */ (await res.json());
      keys = new Map(list.map((k) => [k.kid, createPublicKey({ key: /** @type {any} */ (k), format: "jwk" })]));
      fetchedAt = now();
    }
    return keys.get(kid) ?? null;
  }

  return async function resolveIdentity(token) {
    if (!token) return null;
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    /** @type {any} */ let header; /** @type {any} */ let claims;
    try {
      header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
      claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    } catch {
      return null;
    }
    if (header.alg !== "RS256" || typeof header.kid !== "string") return null;
    const key = await keyFor(header.kid);
    if (!key) return null;
    const ok = createVerify("RSA-SHA256").update(`${parts[0]}.${parts[1]}`).verify(key, Buffer.from(parts[2], "base64url"));
    if (!ok) return null;
    if (claims.iss !== issuer || claims.aud !== clientId || claims.token_use !== "id") return null;
    if (typeof claims.exp !== "number" || claims.exp * 1000 <= now()) return null;
    if (typeof claims.sub !== "string" || !claims.sub) return null;
    const raw = String(claims["custom:tier"] ?? "free");
    return {
      subject: claims.sub,
      tier: TIERS.has(raw) ? raw : "free",
      verified: claims.email_verified === true || claims.email_verified === "true" || Array.isArray(claims.identities),
      ...(typeof claims.email === "string" ? { email: claims.email } : {}),
    };
  };
}

/**
 * Try each resolver in order; the first non-null principal wins.
 * @param {...((token: string | undefined) => Promise<any>)} resolvers
 */
export function firstIdentity(...resolvers) {
  return async (/** @type {string | undefined} */ token) => {
    for (const r of resolvers) {
      const p = await r(token);
      if (p) return p;
    }
    return null;
  };
}
