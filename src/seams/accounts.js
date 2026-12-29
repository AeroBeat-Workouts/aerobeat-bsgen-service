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
 * @property {boolean} [testAccount] Server-managed; never an athlete preference.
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
 * @property {(athleteId: string) => Promise<Athlete | null>} get
 * @property {(athleteId: string, tier: AthleteTier) => Promise<void>} setTier
 * @property {(athleteId: string, prefs: Record<string, unknown>) => Promise<void>} setPrefs  Athlete-controlled settings (e.g. captureOptOut).
 * @property {(athleteId: string, roles: string[]) => Promise<void>} setRoles  Capability flags ("admin", "dev"), separate from the paid tier.
 * @property {(athleteId: string, billingRef: string) => Promise<void>} setBillingRef
 * @property {(athleteId: string, facts: SubscriptionFacts) => Promise<void>} setSubscription  Replaces the stored subscription facts.
 * @property {(email: string) => Promise<Athlete | null>} findByEmail
 */

/**
 * Payment provider. Works in athlete ids; never sets tiers itself.
 * @typedef {object} BillingProvider
 * @property {(athlete: Athlete, opts?: {trialDays?: number, returnPath?: string}) => Promise<{url: string, billingRef: string}>} checkout
 * @property {(athlete: Athlete, opts?: {returnPath?: string}) => Promise<{url: string}>} portal
 *   returnPath: optional same-site path to return to; the provider must allowlist it and fall
 *   back to the site root, never to another host.
 * @property {(rawBody: Uint8Array | string, signature: string | undefined) => {athleteId: string, entitled: boolean | null, event: string, subscription?: SubscriptionFacts} | null} interpret
 *   Verifies a provider event; returns whether the athlete is now entitled to paid
 *   (null: no tier change) and any subscription facts to record.
 */

/**
 * Provider subscription facts kept on the athlete. Ids are server-only.
 * @typedef {{subscriptionId: string, status?: string | null, currentPeriodEnd?: string | null, cancelAtPeriodEnd?: boolean, priceId?: string | null, eventAt: number | null}} SubscriptionFacts
 */

export const ACCOUNT_SEAM_METHODS = Object.freeze({
  AthleteStore: ["findOrCreateByIdentity", "get", "setTier", "setRoles", "setPrefs", "setBillingRef", "setSubscription", "findByEmail"],
  BillingProvider: ["checkout", "portal", "interpret"],
});
