// @ts-check
// Account seams: who an athlete is, what tier they have, and how they pay.
//
// AeroBeat owns the athlete record. A sign-in provider only proves "this request comes
// from identity X"; a payment provider only reports "customer for athlete Y subscribed".
// Neither owns the tier. Swapping either vendor keeps every athlete and their plan.

/**
 * A verified sign-in. `identity` is namespaced by provider, e.g. "cognito:<sub>".
 * @typedef {{identity: string, email?: string, emailVerified: boolean}} VerifiedIdentity
 */

/**
 * Verifies a bearer token from the client.
 * @typedef {(token: string | undefined) => Promise<VerifiedIdentity | null>} IdentityProvider
 */

/**
 * @typedef {"free" | "paid" | "admin"} AthleteTier
 * @typedef {object} Athlete
 * @property {string} athleteId      AeroBeat's own id (stable across vendors)
 * @property {AthleteTier} tier
 * @property {string[]} identities   Linked sign-in identities
 * @property {string} [email]
 * @property {string} [billingRef]   Payment provider's customer reference
 * @property {boolean} [deleting]    Minimal pending-removal row; cannot authenticate or accept updates.
 * @property {string} [deletionRequestedAt]  Retry metadata only; erased with the final identity row.
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * Canonical athlete records.
 * @typedef {object} AthleteStore
 * @property {(identity: string, email?: string) => Promise<Athlete>} findOrCreateByIdentity  New athletes start free.
 * @property {(identity: string, binding: {enrollmentId: string, parentAthleteId: string}) => Promise<Athlete>} createChildByIdentity  After current consent only: atomically create a free private child with prefs.childEnrollmentId, prefs.managingParentId and captureOptOut:true. Exact-binding retries reuse it; ordinary/conflicting/deleting identities never convert.
 * @property {() => Promise<Array<{athleteId: string, enrollmentId: string, parentAthleteId: string}>>} managedChildren  Read-only protected-child inventory, independent of consent links; excludes ordinary, malformed and deleting records.
 * @property {(athleteId: string) => Promise<Athlete | null>} get
 * @property {(athleteId: string, tier: AthleteTier) => Promise<void>} setTier
 * @property {(athleteId: string, prefs: Record<string, unknown>) => Promise<void>} setPrefs  Athlete-controlled settings (e.g. captureOptOut).
 * @property {(athleteId: string, roles: string[]) => Promise<void>} setRoles  Capability flags ("admin", "dev"), separate from the paid tier.
 * @property {(athleteId: string, billingRef: string) => Promise<void>} setBillingRef
 * @property {(email: string) => Promise<Athlete | null>} findByEmail
 */

/**
 * Payment provider. Works in athlete ids; never sets tiers itself.
 * @typedef {object} BillingProvider
 * @property {(athlete: Athlete) => Promise<{url: string, billingRef: string}>} checkout
 * @property {(athlete: Athlete) => Promise<{url: string}>} portal
 * @property {(rawBody: Uint8Array | string, signature: string | undefined) => {athleteId: string, entitled: boolean, event: string} | null} interpret
 *   Verifies a provider event; returns whether the athlete is now entitled to paid.
 */

export const ACCOUNT_SEAM_METHODS = Object.freeze({
  AthleteStore: ["findOrCreateByIdentity", "createChildByIdentity", "managedChildren", "get", "setTier", "setRoles", "setPrefs", "setBillingRef", "findByEmail"],
  BillingProvider: ["checkout", "portal", "interpret"],
});
