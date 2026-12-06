// @ts-check
// Legacy/private and batch admission rules. Public ordinary Flow is admitted by
// the API through normal pipeline intake before account quota reads. These legacy
// caps do not determine access to public music or released playlists.
//
// Legacy product decisions encoded here:
// - Tiers change queue priority and daily allowance, never the code path.
// - No authenticated tier is excluded from cold generation.
// - Guests cannot trigger cold generation but always get cached songs.
// - Playlists and batch upload are paid-tier because they consume quota far faster.
//
// Keep this module dependency-free so the rules stay readable and testable.

/** @typedef {"guest" | "free" | "paid" | "admin"} Tier */

/** YouTube is an experimental paid feature (Derrick, 2026-11-29), capped per athlete per hour. */
/** @type {Readonly<Record<Tier, {coldQuota: number, priority: number, playlists: boolean, batch: boolean, youtubePerHour: number}>>} */
export const TIERS = Object.freeze({
  guest: { coldQuota: 0, priority: 0, playlists: false, batch: false, youtubePerHour: 0 },
  free: { coldQuota: 3, priority: 1, playlists: false, batch: false, youtubePerHour: 0 },
  paid: { coldQuota: 50, priority: 2, playlists: true, batch: true, youtubePerHour: 10 },
  admin: { coldQuota: Number.POSITIVE_INFINITY, priority: 3, playlists: true, batch: true, youtubePerHour: Number.POSITIVE_INFINITY },
});

/** @typedef {"single" | "playlist" | "batch"} RequestKind */

/**
 * @typedef {object} Principal
 * @property {string} subject
 * @property {Tier} tier
 * @property {boolean} verified
 */

/**
 * @typedef {object} AdmissionRequest
 * @property {RequestKind} kind
 * @property {number} items        How many songs this request covers. A playlist is many.
 * @property {number} usedToday    Cold generations already consumed in this window.
 */

/**
 * Cost in quota units. A playlist is charged per song, which is why it is paid-only:
 * not because the songs are worth more, but because one request can consume a day's
 * allowance in a single click.
 * @param {RequestKind} kind
 * @param {number} items
 */
export function quotaCost(kind, items) {
  if (!Number.isInteger(items) || items < 1) {
    throw Object.assign(new Error("items must be a positive integer"), { code: "invalid_request" });
  }
  if (kind === "single") return 1;
  if (kind === "playlist" || kind === "batch") return items;
  throw Object.assign(new Error(`unknown request kind: ${kind}`), { code: "invalid_request" });
}

/**
 * Decide whether a cold-generation request is admitted.
 *
 * @param {Principal | null} principal
 * @param {AdmissionRequest} request
 * @returns {{admitted: true, priority: number, cost: number} | {admitted: false, code: string, message: string}}
 */
export function admitColdGeneration(principal, request) {
  if (!principal) {
    return {
      admitted: false,
      code: "unauthenticated",
      message: "Sign in to request a new song. Cached songs work without an account.",
    };
  }
  const tier = TIERS[principal.tier];
  if (!tier) {
    return { admitted: false, code: "invalid_request", message: `Unknown tier: ${principal.tier}` };
  }
  if (request.kind === "playlist" && !tier.playlists) {
    return { admitted: false, code: "forbidden_tier", message: "Playlists need a paid account." };
  }
  if (request.kind === "batch" && !tier.batch) {
    return { admitted: false, code: "forbidden_tier", message: "Batch upload needs a paid account." };
  }
  const cost = quotaCost(request.kind, request.items);
  if (request.usedToday + cost > tier.coldQuota) {
    return {
      admitted: false,
      code: "quota_exhausted",
      message: "You have used today's new-song allowance. Cached songs still work.",
    };
  }
  return { admitted: true, priority: tier.priority, cost };
}

/**
 * Guests are served from cache and never from compute. This is not an error: the
 * caller checks the cache first and only calls admission on a miss.
 * @param {Principal | null} principal
 */
export function canReadCache(principal) {
  void principal;
  return true;
}

/**
 * Build a principal from an identity-service response. The service never owns
 * accounts; it consumes exactly this much trust.
 *
 * @param {{subject: string, tier: string, verified: boolean} | null | undefined} claims
 * @returns {Principal | null}
 */
export function principalFromClaims(claims) {
  if (!claims || typeof claims.subject !== "string" || claims.subject.length === 0) return null;
  const tier = /** @type {Tier} */ (claims.tier);
  if (!(tier in TIERS)) {
    throw Object.assign(new Error(`identity returned an unknown tier: ${claims.tier}`), {
      code: "invalid_request",
    });
  }
  return { subject: claims.subject, tier, verified: claims.verified === true };
}

/**
 * Per-athlete YouTube cap. Separate from the shared hourly cap in the YouTube vendor,
 * which bounds all athletes together.
 * @param {Principal} principal
 * @param {number} usedThisHour
 * @returns {{ok: true} | {ok: false, code: string, message: string}}
 */
export function admitYouTube(principal, usedThisHour) {
  const cap = TIERS[principal.tier]?.youtubePerHour ?? 0;
  if (cap === 0) return { ok: false, code: "forbidden_tier", message: "YouTube songs are an experimental paid feature." };
  if (usedThisHour >= cap) return { ok: false, code: "rate_limited", message: `You can request up to ${cap} YouTube songs an hour. Try again later.` };
  return { ok: true };
}
