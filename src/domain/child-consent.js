import { randomUUID } from "node:crypto";
import { ServiceError } from "./errors.js";
import { evaluateChildEligibility } from "./child-eligibility.js";

const PK = "parental-consent", WEEK = 7 * 86400000;
const missing = () => new ServiceError("provider_not_found", "This enrollment is not available to this parent.");

// No child athlete or history exists during pending. Authenticated parent/child
// identities are supplied by the transport, not accepted from body claims.
export function createChildConsent({ social, provider, bootstrapChild, sendNotice, noticeVersion: currentNoticeVersion, now = Date.now, newId = randomUUID }) {
  const get = (id, suffix = "") => social.get(PK, id + suffix);
  const child = id => get(id, ":child");
  const stopped = id => get(id, ":stopped");
  async function owned(parent, id) {
    if (!parent?.athleteId || parent.emailVerified !== true || !parent.email) throw new ServiceError("unauthenticated", "A verified parent sign-in is required.");
    const row = await get(id), binding = await get(id, ":parent");
    if (!row || (binding ? binding.athleteId !== parent.athleteId : row.parentEmail !== parent.email)) throw missing();
    return row;
  }
  async function erasePending(id) {
    for (const suffix of ["", ":parent", ":proof", ":identity", ":stopped", ":reminded"]) await social.del(PK, id + suffix);
  }
  async function expired(row) { return Date.parse(row.expiresAt) <= now() && !(await child(row.enrollmentId)); }
  function view(row, status) { return { enrollmentId: row.enrollmentId, country: row.country, status, expiresAt: row.expiresAt }; }
  async function deliver(row) {
    if (typeof sendNotice !== "function") throw new ServiceError("provider_unavailable", "Parent notice delivery is not configured.");
    await sendNotice({ to: row.parentEmail, enrollmentId: row.enrollmentId, noticeVersion: row.noticeVersion });
  }
  async function fresh(parent, id) {
    const row = await owned(parent, id);
    if (await stopped(id)) return { row, status: "revoked" };
    if (await expired(row)) { await erasePending(id); return { row, status: "expired" }; }
    const proof = await get(id, ":proof");
    const binding = { ...row.binding, ...(proof ? { status: "approved", sessionId: proof.sessionId, kuid: proof.kuid } : { status: "pending" }) };
    const grant = await provider.verifyCurrentGrant(binding, { expectedApproverEmail: row.parentEmail });
    // Never apply a response started before a completed refusal/revocation/expiry.
    const latest = await get(id);
    if (!latest || await stopped(id)) return { row, status: "revoked" };
    if (await expired(latest)) { await erasePending(id); return { row, status: "expired" }; }
    if (grant.status === "refused" || grant.status === "revoked") {
      await social.putIfAbsent(PK, `${id}:stopped`, { at: new Date(now()).toISOString() });
      if (!(await child(id))) await erasePending(id);
      return { row, status: grant.status };
    }
    if (grant.status !== "approved") return { row, status: grant.status };
    if (grant.parentIdentityMatched !== true || !grant.sessionId || !grant.kuid || !grant.scopes?.includes("private-account")) throw new ServiceError("provider_payload", "The verified approver is not bound to this signed-in parent.");
    // Pin an already authenticated adult ID. Never find or merge accounts by email.
    await social.putIfAbsent(PK, `${id}:parent`, { athleteId: parent.athleteId });
    if ((await get(id, ":parent"))?.athleteId !== parent.athleteId) throw missing();
    const recorded = { sessionId: grant.sessionId, kuid: grant.kuid, verifiedAt: new Date(now()).toISOString(), method: "CHALLENGE_PARENTAL_CONSENT", scopes: ["private-account"] };
    await social.putIfAbsent(PK, `${id}:proof`, recorded);
    const pinned = await get(id, ":proof");
    if (pinned.sessionId !== grant.sessionId || pinned.kuid !== grant.kuid) throw new ServiceError("input_stale", "The consent session changed.");
    if (await stopped(id) || !(await get(id))) return { row, status: "revoked" };
    return { row, status: "approved" };
  }
  return {
    async start({ parentEmail, ageYears, country, residenceConfirmed, applicableCanadianProvince, noticeVersion, childAgreement = false }) {
      if (typeof parentEmail !== "string" || parentEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentEmail)) throw new ServiceError("invalid_request", "A parent contact email is required.");
      if (!currentNoticeVersion || typeof sendNotice !== "function") throw new ServiceError("provider_unavailable", "The direct parent notice is not configured.");
      if (noticeVersion !== currentNoticeVersion) throw new ServiceError("invalid_request", "Review the current direct notice before continuing.");
      const eligibility = evaluateChildEligibility({ ageYears, country, residenceConfirmed, applicableCanadianProvince });
      if (!eligibility.canStartChildEnrollment || !eligibility.managedChildModel) throw new ServiceError("age_required", "This request cannot start a managed-child enrollment.", { accountRoute: eligibility.accountRoute });
      if (eligibility.consentRequirement === "parent_and_child" && childAgreement !== true) throw new ServiceError("invalid_request", "The child's agreement is also required for this country.");
      const jurisdiction = country === "CA" && applicableCanadianProvince ? `CA-${applicableCanadianProvince}` : country;
      const request = await provider.createConsentRequest({ jurisdiction, age: ageYears });
      if (request.status !== "pending" || !request.binding?.challengeId || request.binding.jurisdiction !== jurisdiction || !request.verificationUrl) throw new ServiceError("provider_payload", "Hosted parental verification is not configured.");
      const row = { enrollmentId: newId(), parentEmail, country,
        eligibility: { managedChild: true, consentRequirement: eligibility.consentRequirement, ruleVersion: eligibility.ruleVersion },
        noticeVersion, ...(childAgreement ? { childAgreement: true } : {}), expiresAt: new Date(now() + WEEK).toISOString(),
        binding: { challengeId: request.binding.challengeId, jurisdiction }, verificationUrl: request.verificationUrl };
      if (!(await social.putIfAbsent(PK, row.enrollmentId, row))) throw new ServiceError("internal", "Enrollment creation failed.");
      try { await deliver(row); } catch (cause) {
        await erasePending(row.enrollmentId);
        const error = new ServiceError("provider_unavailable", "The parent notice could not be delivered; please retry."); error.cause = cause; throw error;
      }
      return view(row, "pending");
    },
    async peek(id) {
      const row = await get(id);
      if (!row) throw missing();
      if (await expired(row)) { await erasePending(id); return view(row, "expired"); }
      const status = await stopped(id) ? "revoked" : await child(id) ? "ready" : await get(id, ":proof") ? "approved" : "pending";
      const [local, domain] = row.parentEmail.split("@");
      return { ...view(row, status), destination: `${local[0]}***@${domain}` };
    },
    async cancel(id) {
      if (!(await get(id))) throw missing();
      if (await get(id, ":proof") || await child(id)) throw new ServiceError("forbidden_tier", "An approved account requires its authenticated parent to withdraw consent.");
      await social.putIfAbsent(PK, `${id}:stopped`, { at: new Date(now()).toISOString() });
      await erasePending(id);
      return { cancelled: true };
    },
    async remind(id) {
      const row = await get(id);
      if (!row || await stopped(id) || await expired(row) || await get(id, ":proof")) throw missing();
      if (!(await social.putIfAbsent(PK, `${id}:reminded`, { at: new Date(now()).toISOString() }))) throw new ServiceError("rate_limited", "A reminder has already been requested.");
      await deliver(row);
      return { reminderSent: true };
    },
    async poll(parent, id) {
      const state = await fresh(parent, id);
      return { ...view(state.row, state.status), ...(state.status === "pending" ? { verificationUrl: state.row.verificationUrl } : {}) };
    },
    async bootstrap(parent, id, verifiedIdentity) {
      const state = await fresh(parent, id);
      if (state.status !== "approved") throw new ServiceError("authorization_pending", "Current parental consent is required before creating a child account.", { status: state.status });
      if (!verifiedIdentity?.identity) throw new ServiceError("unauthenticated", "Verify the child's sign-in before linking it.");
      await social.putIfAbsent(PK, `${id}:identity`, { identity: verifiedIdentity.identity });
      if ((await get(id, ":identity"))?.identity !== verifiedIdentity.identity) throw new ServiceError("input_stale", "This consent is already bound to another child.");
      const existing = await child(id);
      if (existing) return { childAthleteId: existing.athleteId, scopes: ["private-account"] };
      if ((await fresh(parent, id)).status !== "approved") throw new ServiceError("authorization_pending", "Consent is no longer current.");
      const result = await bootstrapChild({ verifiedIdentity, enrollmentId: id, parentAthleteId: parent.athleteId, country: state.row.country });
      if (!result?.athleteId || result.athleteId === parent.athleteId) throw new ServiceError("internal", "A separate private child identity is required.");
      await social.putIfAbsent(PK, `${id}:child`, { athleteId: result.athleteId });
      return { childAthleteId: result.athleteId, scopes: ["private-account"] };
    },
    async authorizeChild(parentAthleteId, id, childAthleteId) {
      const linked = await child(id), row = await get(id), parentBinding = await get(id, ":parent");
      if (linked?.athleteId !== childAthleteId || !row || parentBinding?.athleteId !== parentAthleteId) return false;
      // Identity equality was attested when the immutable parent link was created;
      // provider consent/session/approver equality is nevertheless re-read now.
      return (await fresh({ athleteId: parentAthleteId, email: row.parentEmail, emailVerified: true }, id)).status === "approved";
    },
    async revoke(parent, id) {
      const row = await owned(parent, id);
      await social.putIfAbsent(PK, `${id}:stopped`, { at: new Date(now()).toISOString() });
      if (!(await child(id))) await erasePending(id);
      return view(row, "revoked");
    },
    async expire() {
      let removed = 0;
      for (const row of await social.query(PK, "")) {
        if (!row.enrollmentId || row.sk !== row.enrollmentId) continue;
        if (await expired(row)) { await erasePending(row.enrollmentId); removed++; }
      }
      return { removed };
    },
  };
}
