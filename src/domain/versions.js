// @ts-check
// Version tiers (Derrick, 2026-11-29): one legacy, one stable, one preview.
//
// - stable: the default. Backfilled (precompute and cold generation both allowed).
// - preview: cold generation on request, never backfilled.
// - legacy: served from cache only. No new generation, never backfilled.
//
// A request for any version outside these three is refused with a clear error,
// rather than generating against an unsupported model.

/** @typedef {"legacy" | "stable" | "preview"} Tier */

/**
 * @typedef {object} TierConfig
 * @property {string} version         bsgen version, e.g. "1.5.3"
 * @property {string} weightsHash
 */

/**
 * @typedef {Record<Tier, TierConfig | null>} VersionTable
 */

/** @type {Readonly<Record<Tier, {coldGeneration: boolean, backfill: boolean}>>} */
export const TIER_POLICY = Object.freeze({
  stable: { coldGeneration: true, backfill: true },
  preview: { coldGeneration: true, backfill: false },
  legacy: { coldGeneration: false, backfill: false },
});

/**
 * Resolve a client's version request to a tier and its pinned version.
 * Accepts a tier name, an exact version string, or nothing (stable).
 *
 * @param {VersionTable} table
 * @param {string | undefined} requested
 * @returns {{tier: Tier, version: string, weightsHash: string}}
 */
export function resolveVersion(table, requested) {
  const want = requested ?? "stable";
  for (const tier of /** @type {Tier[]} */ (["stable", "preview", "legacy"])) {
    const cfg = table[tier];
    if (!cfg) continue;
    if (want === tier || want === cfg.version) return { tier, version: cfg.version, weightsHash: cfg.weightsHash };
  }
  const offered = /** @type {Tier[]} */ (["stable", "preview", "legacy"])
    .map((t) => (table[t] ? `${t}=${table[t]?.version}` : null))
    .filter(Boolean)
    .join(", ");
  throw Object.assign(new Error(`bsgen version "${want}" is not served. Available: ${offered}`), {
    code: "version_unavailable",
  });
}

/**
 * @param {Tier} tier
 * @param {"cold" | "backfill"} purpose
 */
export function assertGenerationAllowed(tier, purpose) {
  const policy = TIER_POLICY[tier];
  const allowed = purpose === "backfill" ? policy.backfill : policy.coldGeneration;
  if (!allowed) {
    throw Object.assign(
      new Error(
        purpose === "backfill"
          ? `${tier} is never backfilled`
          : `${tier} serves cached charts only; request stable or preview for a new chart`,
      ),
      { code: "version_unavailable" },
    );
  }
}
