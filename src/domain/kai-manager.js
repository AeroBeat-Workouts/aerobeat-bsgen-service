import { ServiceError } from "./errors.js";

export const KAI_FEATURES = Object.freeze([
  "multiplayer", "leaderboard-and-rankings", "in-game-purchases", "custom-username",
]);
const text = value => typeof value === "string" && value.trim().length > 0;
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const invalid = () => new ServiceError("provider_payload", "Kai did not return a matching current session.");

// Pure application manager: no framework, browser globals, secret or supplier import.
// The caller authenticates the verified normal parent and supplies trusted stored
// bindings, enforces enrollment expiry/terminal state, and persists server IDs.
export function createKaiManager({ client, appIconUrl = "https://www.aerobeat-workouts.com/favicon.ico", now = Date.now }) {
  if (!client || ["claim", "getChallengeStatus", "getSession", "deleteSession"].some(name => typeof client[name] !== "function")) {
    throw new TypeError("Kai manager requires its server vendor client");
  }
  const publicConfiguration = Object.freeze({
    sdkBaseUrl: client.publicConfiguration.sdkBaseUrl,
    // AeroBeat TEST-only publishable SDK key; intentionally public, never a server secret.
    publishableKey: "kgp_test_cu6y6vglppaaafejiq4esxaf6cmzzjd2idaqgaci74gb4n2feg3ocbuidyaw77a",
    appName: "AeroBeat", appIconUrl, supportEmail: "aerobeat.workouts@gmail.com",
    permissions: KAI_FEATURES,
  });
  // Never copy arbitrary vendor DTOs, callback fields, emails or tokens into storage.
  function stored(binding, parentAthleteId = binding.parentAthleteId) {
    return Object.fromEntries(["jurisdiction", "ageYears", "challengeId", "sessionId", "kuid"]
      .filter(key => binding[key] !== undefined).map(key => [key, binding[key]])
      .concat(parentAthleteId === undefined ? [] : [["parentAthleteId", parentAthleteId]]));
  }
  function owner(binding, parentAthleteId) {
    if (!object(binding) || !text(parentAthleteId) ||
        (binding.parentAthleteId !== undefined && binding.parentAthleteId !== parentAthleteId)) {
      throw new ServiceError("unauthenticated", "Use the verified managing parent's normal sign-in.");
    }
  }
  async function supplier(operation, argument) {
    try {
      return await client[operation](argument);
    } catch (error) {
      if (operation === "claim" && ["CLAIM_TOKEN_INVALID", "CLAIM_TOKEN_CLAIMED"].includes(error?.providerCode)) {
        throw new ServiceError("invalid_request", "The Kai claim token is invalid or already used.");
      }
      if (error?.code === "KAI_PROTOCOL_ERROR") throw invalid();
      throw new ServiceError("provider_unavailable", "Kai is currently unavailable.");
    }
  }
  function result(binding, response, parentAthleteId) {
    if (response === null) return { status: "refused", binding: stored(binding, parentAthleteId) };
    if (!object(response) || !["PASS", "FAIL", "PENDING", "IN_PROGRESS"].includes(response.status) ||
        ["sessionId", "challengeId"].some(key => response[key] !== undefined && !text(response[key]))) throw invalid();
    for (const key of ["sessionId", "challengeId"]) {
      if (binding[key] !== undefined && response[key] !== undefined && binding[key] !== response[key]) throw invalid();
    }
    if (response.status === "PASS" && !text(response.sessionId)) throw invalid();
    const next = stored(binding, parentAthleteId);
    for (const key of ["sessionId", "challengeId"]) if (response[key] !== undefined) next[key] = response[key];
    if (["PENDING", "IN_PROGRESS"].includes(response.status) && !text(next.challengeId)) throw invalid();
    return { status: response.status === "FAIL" ? "refused" : response.status === "PASS" ? "approved" : "pending", binding: next };
  }
  function age(session) {
    // Derive current exact age only from a real calendar DOB, never declared age.
    if (text(session.dateOfBirth)) {
      const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?Z)?$/.exec(session.dateOfBirth);
      if (match) {
        const [, y, m, d] = match.map(Number), date = new Date(0), today = new Date(now());
        date.setUTCFullYear(y, m - 1, d);
        date.setUTCHours(0, 0, 0, 0);
        if (y > 0 && date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d &&
            Number.isFinite(Date.parse(session.dateOfBirth)) && date <= today) {
          return today.getUTCFullYear() - y - (today.getUTCMonth() < m - 1 || (today.getUTCMonth() === m - 1 && today.getUTCDate() < d) ? 1 : 0);
        }
      }
    }
    // This is the actual optional integer field in the raw client schema.
    const verifiedAge = session.ageVerification?.verifiedAge;
    return Number.isInteger(verifiedAge) && verifiedAge >= 0 ? verifiedAge : undefined;
  }
  return Object.freeze({
    publicConfiguration,
    async createConsentRequest({ jurisdiction, age: ageYears }) {
      // The SDK performs the vendor flow. Starting limited enrollment creates no
      // supplier session/challenge, athlete or login and needs no server age gate.
      return { status: "pending", binding: { jurisdiction, ageYears }, publicConfiguration };
    },
    async claim(binding, claimToken, { parentAthleteId } = {}) {
      owner(binding, parentAthleteId);
      if (!text(claimToken)) throw new ServiceError("invalid_request", "A Kai claim token is required.");
      return result(binding, await supplier("claim", claimToken), parentAthleteId);
    },
    async onSession(binding, { parentAthleteId } = {}) {
      owner(binding, parentAthleteId);
      // A callback is a signal only. A bound session never repolls its challenge.
      if (text(binding.sessionId)) return { status: "approved", binding: stored(binding, parentAthleteId) };
      if (!text(binding.challengeId)) throw new ServiceError("authorization_pending", "Exchange the SDK claim token first.");
      return result(binding, await supplier("getChallengeStatus", binding.challengeId), parentAthleteId);
    },
    async verifyCurrentGrant(binding, { parentAthleteId } = {}) {
      owner(binding, parentAthleteId);
      if (!binding.sessionId) return { status: "pending" };
      const session = await supplier("getSession", binding.sessionId);
      if (session === null) return { status: "revoked", reason: "session-not-found" };
      if (!object(session) || session.sessionId !== binding.sessionId || session.status !== "ACTIVE" ||
          session.jurisdiction !== binding.jurisdiction || (binding.kuid !== undefined && session.kuid !== binding.kuid) || !text(session.kuid)) throw invalid();
      // C4: claimed capability + verified authenticated enrollment ownership replace
      // obsolete approver-email comparison. Age-only ACTIVE sessions are insufficient.
      if (session.hasApproverEmail !== true) return { status: "refused", reason: "parental-consent-not-established" };
      if (!Array.isArray(session.permissions) || session.permissions.some(p => !object(p) || !text(p.name) || typeof p.enabled !== "boolean") ||
          new Set(session.permissions.map(p => p.name)).size !== session.permissions.length ||
          ["ageCategory", "ageStatus"].some(key => session[key] !== undefined && !text(session[key]))) throw invalid();
      const ageYears = age(session);
      const permissions = Object.fromEntries(KAI_FEATURES.map(name => [name, session.permissions.some(p => p.name === name && p.enabled === true)]));
      return {
        status: "approved", sessionId: session.sessionId, kuid: session.kuid,
        jurisdiction: session.jurisdiction, parentIdentityMatched: true, scopes: ["private-account"],
        ...(ageYears === undefined ? {} : { ageYears }),
        ...(session.ageCategory === undefined ? {} : { ageCategory: session.ageCategory }),
        ...(session.ageStatus === undefined ? {} : { ageStatus: session.ageStatus }),
        permissions,
      };
    },
    async deleteConsentData(binding) {
      if (!binding?.sessionId) return { deleted: false, reason: "session-id-unavailable" };
      const confirmation = await supplier("deleteSession", binding.sessionId);
      return confirmation?.deleted === true ? { deleted: true, scope: "session-and-embedded-consent" }
        : { deleted: false, reason: "session-erasure-unconfirmed" };
    },
  });
}
