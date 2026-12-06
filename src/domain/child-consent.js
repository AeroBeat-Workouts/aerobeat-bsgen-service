import { randomUUID } from "node:crypto";
import { ServiceError } from "./errors.js";
import { evaluateChildEligibility } from "./child-eligibility.js";

const PK = "parental-consent", WEEK = 7 * 86400000;
const missing = () => new ServiceError("provider_not_found", "This enrollment is not available to this parent.");

// No child athlete or history exists during pending. Authenticated parent/child
// identities are supplied by the transport, not accepted from body claims.
export function createChildConsent({ social, provider, bootstrapChild, sendNotice, athletes, activity, exportChild, removeChild, eraseProviderData, noticeVersion: currentNoticeVersion, now = Date.now, newId = randomUUID }) {
  const get = (id, suffix = "") => {
    // Public pending IDs must never address private sibling keys such as :parent.
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new ServiceError("invalid_request", "Invalid enrollment ID.");
    return social.get(PK, id + suffix);
  };
  const child = id => get(id, ":child");
  const stopped = id => get(id, ":stopped");
  async function owned(parent, id) {
    if (!parent?.athleteId || parent.emailVerified !== true || !parent.email) throw new ServiceError("unauthenticated", "A verified parent sign-in is required.");
    const row = await get(id), binding = await get(id, ":parent");
    if (!row || (binding ? binding.athleteId !== parent.athleteId : row.parentEmail !== parent.email)) throw missing();
    return row;
  }
  async function eraseRecords(id) {
    for (const suffix of ["", ":parent", ":proof", ":claim", ":identity", ":stopped", ":reminded"]) await social.del(PK, id + suffix);
  }
  async function erasePending(id) {
    // An expired pending row can still have a real athlete after an interrupted
    // bootstrap. Never discard its only ownership/retry binding instead of bytes.
    const linked = athletes ? (await links()).filter(r => r.enrollmentId === id) : [];
    if (linked.length) {
      for (const link of linked) await cleanup(link);
    } else if (await get(id, ":proof") || await get(id, ":claim")) {
      await stop(id);
      await eraseCompleted(id);
    } else await eraseRecords(id);
  }
  async function expired(row) {
    if (Date.parse(row.expiresAt) > now() || await child(row.enrollmentId)) return false;
    if (athletes?.managedChildren && await get(row.enrollmentId, ":proof") && (await athletes.managedChildren()).some(r => r.enrollmentId === row.enrollmentId)) return false;
    return true;
  }
  function view(row, status) { return { enrollmentId: row.enrollmentId, country: row.country, status, expiresAt: row.expiresAt }; }
  async function deliver(row) {
    if (typeof sendNotice !== "function") throw new ServiceError("provider_unavailable", "Parent notice delivery is not configured.");
    await sendNotice({ to: row.parentEmail, enrollmentId: row.enrollmentId, noticeVersion: row.noticeVersion });
  }
  async function parentUnavailable(a) {
    const account = athletes ? await athletes.get(a) : undefined;
    return Boolean(await parentDeletion(a)) || Boolean(athletes && (!account || account.deleting));
  }
  async function fresh(parent, id) {
    const row = await owned(parent, id);
    if (await stopped(id) || await parentUnavailable(parent.athleteId)) return { row, status: "revoked" };
    if (await expired(row)) { await erasePending(id); return { row, status: "expired" }; }
    const protocol = await get(id, ":claim"), proof = await get(id, ":proof");
    // Polling cannot turn a browser callback, pending challenge or unclaimed
    // enrollment into a grant. Only the server's claimed session is addressable.
    if (!protocol?.sessionId) return { row, status: "pending" };
    if (protocol.parentAthleteId !== parent.athleteId || (await get(id, ":parent"))?.athleteId !== parent.athleteId) throw missing();
    const binding = { ...row.binding, ...protocol, ...(proof?.kuid ? { kuid: proof.kuid } : {}) };
    const grant = await provider.verifyCurrentGrant(binding, { parentAthleteId: parent.athleteId });
    const latest = await get(id);
    if (!latest || await stopped(id) || await parentUnavailable(parent.athleteId)) return { row, status: "revoked" };
    if (await expired(latest)) { await erasePending(id); return { row, status: "expired" }; }
    if (grant.status === "refused" || grant.status === "revoked") {
      await stop(id);
      return { row, status: grant.status };
    }
    if (grant.status !== "approved") return { row, status: grant.status };
    if (grant.parentIdentityMatched !== true || grant.sessionId !== protocol.sessionId || !grant.kuid || grant.jurisdiction !== row.binding.jurisdiction || !grant.scopes?.includes("private-account")) throw new ServiceError("provider_payload", "A matching current claimed parental session is required.");
    const recorded = { sessionId: grant.sessionId, kuid: grant.kuid, verifiedAt: new Date(now()).toISOString(), method: "SDK_CLAIM_PARENTAL_CONSENT", scopes: ["private-account"] };
    await social.putIfAbsent(PK, `${id}:proof`, recorded);
    const pinned = await get(id, ":proof");
    if (pinned?.sessionId !== grant.sessionId || pinned?.kuid !== grant.kuid) throw new ServiceError("input_stale", "The consent session changed.");
    if (await stopped(id) || !(await get(id)) || await parentUnavailable(parent.athleteId)) return { row, status: "revoked" };
    return { row, status: "approved", current: {
      ...(Number.isInteger(grant.ageYears) ? { ageYears: grant.ageYears } : {}),
      ...(grant.ageCategory ? { ageCategory: grant.ageCategory } : {}),
      ...(grant.ageStatus ? { ageStatus: grant.ageStatus } : {}),
      permissions: grant.permissions,
    } };
  }
  async function acceptClaimResult(parent, row, response) {
    const id = row.enrollmentId, prior = await get(id, ":claim");
    const source = response?.binding;
    if (!["approved", "pending", "refused"].includes(response?.status) || !source || source.jurisdiction !== row.binding.jurisdiction || source.parentAthleteId !== parent.athleteId || (response.status === "approved" && !source.sessionId)) throw new ServiceError("provider_payload", "Invalid claimed Kai result.");
    for (const key of ["sessionId", "challengeId"]) if (prior?.[key] && source[key] !== prior[key]) throw new ServiceError("input_stale", "The claimed session cannot be replaced.");
    const proof = await get(id, ":proof");
    if (proof?.sessionId && source.sessionId && proof.sessionId !== source.sessionId) throw new ServiceError("input_stale", "The consent session cannot be replaced.");
    // Persist only authoritative IDs, never the SDK token or a raw vendor object.
    await social.put(PK, `${id}:claim`, { parentAthleteId: parent.athleteId, jurisdiction: source.jurisdiction,
      ...(source.challengeId ? { challengeId: source.challengeId } : {}), ...(source.sessionId ? { sessionId: source.sessionId } : {}) });
    const latest = await get(id), wasStopped = await stopped(id);
    const isExpired = latest ? await expired(latest) : Date.parse(row.expiresAt) <= now();
    if (!latest || wasStopped || isExpired || await parentUnavailable(parent.athleteId) || response.status === "refused") {
      await stop(id);
      let deletionPending = false;
      try { await erasePending(id); } catch { deletionPending = true; }
      return { ...view(row, response.status === "refused" ? "refused" : isExpired ? "expired" : "revoked"), ...(deletionPending ? { deletionPending: true } : {}) };
    }
    return publicState(await fresh(parent, id));
  }
  function publicState(state) {
    return { ...view(state.row, state.status), ...(state.current ? { current: state.current } : {}), ...(state.status === "pending" ? { publicConfiguration: provider.publicConfiguration } : {}) };
  }
  const parentDeletion = a => social.get(PK, `deleting-parent#${a}`);
  async function links() {
    const out = new Map();
    for (const r of await social.query(PK, "")) if (r.sk.endsWith(":child")) {
      const id = r.sk.slice(0, -6), p = await get(id, ":parent");
      out.set(r.athleteId, { athleteId: r.athleteId, enrollmentId: id, parentAthleteId: r.parentAthleteId ?? p?.athleteId });
    }
    // Recover a crash after atomic athlete creation but before consent :child write.
    if (athletes?.managedChildren) for (const r of await athletes.managedChildren()) out.set(r.athleteId, r);
    return [...out.values()];
  }
  async function stop(id) {
    await social.putIfAbsent(PK, `${id}:stopped`, { at: new Date(now()).toISOString() });
    const row = await get(id);
    if (row) await social.put(PK, id, { enrollmentId: id, country: row.country, noticeVersion: row.noticeVersion, expiresAt: row.expiresAt });
    const proof = await get(id, ":proof"), protocol = await get(id, ":claim");
    if (proof) await social.put(PK, `${id}:proof`, { sessionId: proof.sessionId });
    if (protocol?.sessionId) await social.put(PK, `${id}:claim`, { sessionId: protocol.sessionId });
    // Do not delete a pending exchange/status record from a stale snapshot: its
    // in-flight response may be about to publish the only erasable session ID.
    await social.del(PK, `${id}:identity`);
    await social.del(PK, `${id}:reminded`);
  }
  async function eraseCompleted(id) {
    const proof = await get(id, ":proof"), protocol = await get(id, ":claim"), state = await stopped(id);
    if (protocol?.inFlight) throw new ServiceError("provider_unavailable", "A Kai response is still pending; cleanup will retry without restoring access.");
    const sessionId = proof?.sessionId ?? protocol?.sessionId;
    if (sessionId && !state?.providerSessionErasedAt) {
      if (typeof eraseProviderData !== "function") throw new ServiceError("provider_unavailable", "Provider session erasure requires authorized configuration.");
      const result = await eraseProviderData({ sessionId });
      if (result?.deleted !== true) throw new ServiceError("provider_unavailable", "Provider session erasure is not confirmed.");
      await social.put(PK, `${id}:stopped`, { ...state, providerSessionErasedAt: new Date(now()).toISOString() });
    }
    await social.del(PK, `${id}:child`);
    await social.del(PK, `${id}:inactivity`);
    await social.del(PK, `${id}:retained`);
    await eraseRecords(id);
  }
  async function cleanup(link) {
    await social.putIfAbsent(PK, `${link.enrollmentId}:child`, { athleteId: link.athleteId, parentAthleteId: link.parentAthleteId });
    await stop(link.enrollmentId);
    if (await athletes.get(link.athleteId)) {
      if (typeof removeChild !== "function") throw new ServiceError("provider_unavailable", "Full child cleanup is not configured.");
      await removeChild(link.athleteId);
      if (await athletes.get(link.athleteId)) throw new ServiceError("internal", "Child account cleanup is still pending.", { deletionPending: true });
    }
    await eraseCompleted(link.enrollmentId);
  }
  async function rights(parent, id) {
    const row = await owned(parent, id), p = await get(id, ":parent"), c = await child(id);
    if (p?.athleteId !== parent.athleteId || !c) throw missing();
    if (!athletes?.get) throw new ServiceError("provider_unavailable", "Child data rights are not configured.");
    const a = await athletes.get(c.athleteId);
    if (a && !a.deleting && (a.prefs?.childEnrollmentId !== id || a.prefs?.managingParentId !== parent.athleteId)) throw missing();
    return { row, childAthleteId: c.athleteId, account: a };
  }
  return {
    async list(parent) {
      if (!parent?.athleteId || parent.emailVerified !== true || !parent.email) throw new ServiceError("unauthenticated", "A verified parent sign-in is required.");
      const out = [];
      for (const link of await links()) if (link.parentAthleteId === parent.athleteId) {
        const row = await get(link.enrollmentId);
        out.push({ enrollmentId: link.enrollmentId, childAthleteId: link.athleteId, country: row?.country, status: await stopped(link.enrollmentId) ? "deleting" : "active" });
      }
      return { children: out };
    },
    async review(parent, id) {
      const state = await rights(parent, id);
      return { enrollmentId: id, childAthleteId: state.childAthleteId, country: state.row.country, noticeVersion: state.row.noticeVersion, scopes: await stopped(id) ? [] : ["private-account"], status: !state.account ? "deletionPending" : await stopped(id) || state.account.deleting ? "deleting" : "active" };
    },
    async export(parent, id) {
      const state = await rights(parent, id);
      if (typeof exportChild !== "function") throw new ServiceError("provider_unavailable", "Child export is not configured.");
      if (!state.account) return { deleted: false, deletionPending: true, data: null };
      return exportChild(state.childAthleteId);
    },
    async inventory(a) {
      const out = [];
      for (const link of await links()) if (link.athleteId === a || link.parentAthleteId === a) {
        const row = await get(link.enrollmentId), proof = await get(link.enrollmentId, ":proof");
        out.push({ ...link, role: link.athleteId === a ? "child" : "parent", country: row?.country, noticeVersion: row?.noticeVersion, consent: proof, stoppedAt: (await stopped(link.enrollmentId))?.at });
      }
      return out;
    },
    async beforeRemove(a) {
      const all = await links(), children = all.filter(r => r.parentAthleteId === a), own = all.filter(r => r.athleteId === a);
      const approved = (await social.query(PK, "")).filter(r => r.sk.endsWith(":parent") && r.athleteId === a);
      if (children.length || approved.length) await social.putIfAbsent(PK, `deleting-parent#${a}`, { athleteId: a, requestedAt: new Date(now()).toISOString() });
      // Deny every linked child before attempting any possibly failing cleanup.
      for (const id of new Set([...children, ...own].map(r => r.enrollmentId).concat(approved.map(r => r.sk.slice(0, -7))))) await stop(id);
      for (const link of children) {
        try { await cleanup(link); }
        catch (cause) {
          // A minimized identity marker or absent athlete means application bytes
          // are gone. Its independent retry may outlive the parent's own deletion.
          const remaining = await athletes.get(link.athleteId);
          if (remaining && !remaining.deleting) throw new ServiceError("internal", "Family cleanup is pending automatic retry.", { deletionPending: true, familyDeletionPending: true });
        }
      }
    },
    async afterRemove(a) {
      try {
        for (const link of await links()) if (link.athleteId === a) await eraseCompleted(link.enrollmentId);
        for (const r of await social.query(PK, "")) if (r.sk.endsWith(":parent") && r.athleteId === a) {
          const id = r.sk.slice(0, -7), c = await child(id);
          if (c && await athletes.get(c.athleteId)) throw new Error("Child identity cleanup is still pending");
          await eraseCompleted(id);
        }
        await social.del(PK, `deleting-parent#${a}`);
      } catch (cause) {
        const error = new ServiceError("internal", "Application data was removed; family/provider finalization is pending automatic retry.", { deletionPending: true, familyDeletionPending: true });
        error.cause = cause; throw error;
      }
    },
    async start({ parentEmail, ageYears, country, residenceConfirmed, applicableCanadianProvince, noticeVersion, childAgreement = false }) {
      if (typeof parentEmail !== "string" || parentEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentEmail)) throw new ServiceError("invalid_request", "A parent contact email is required.");
      if (!currentNoticeVersion || typeof sendNotice !== "function") throw new ServiceError("provider_unavailable", "The direct parent notice is not configured.");
      if (noticeVersion !== currentNoticeVersion) throw new ServiceError("invalid_request", "Review the current direct notice before continuing.");
      const eligibility = evaluateChildEligibility({ ageYears, country, residenceConfirmed, applicableCanadianProvince });
      if (!eligibility.canStartChildEnrollment || !eligibility.managedChildModel) throw new ServiceError("age_required", "This request cannot start a managed-child enrollment.", { accountRoute: eligibility.accountRoute });
      if (eligibility.consentRequirement === "parent_and_child" && childAgreement !== true) throw new ServiceError("invalid_request", "The child's agreement is also required for this country.");
      const jurisdiction = country === "CA" && applicableCanadianProvince ? `CA-${applicableCanadianProvince}` : country;
      const request = await provider.createConsentRequest({ jurisdiction, age: ageYears });
      if (request.status !== "pending" || request.binding?.jurisdiction !== jurisdiction || !request.publicConfiguration) throw new ServiceError("provider_payload", "Kai SDK configuration is not available.");
      const row = { enrollmentId: newId(), parentEmail, country,
        eligibility: { managedChild: true, consentRequirement: eligibility.consentRequirement, ruleVersion: eligibility.ruleVersion },
        noticeVersion, ...(childAgreement ? { childAgreement: true } : {}), expiresAt: new Date(now() + WEEK).toISOString(),
        binding: { jurisdiction } };
      if (!(await social.putIfAbsent(PK, row.enrollmentId, row))) throw new ServiceError("internal", "Enrollment creation failed.");
      try { await deliver(row); } catch (cause) {
        await erasePending(row.enrollmentId);
        const error = new ServiceError("provider_unavailable", "The parent notice could not be delivered; please retry."); error.cause = cause; throw error;
      }
      return { ...view(row, "pending"), publicConfiguration: request.publicConfiguration };
    },
    async peek(id) {
      const row = await get(id);
      if (!row) throw missing();
      if (await expired(row)) { await erasePending(id); return view(row, "expired"); }
      const status = await stopped(id) ? "revoked" : await child(id) ? "ready" : await get(id, ":proof") ? "approved" : "pending";
      const [local, domain] = row.parentEmail?.split("@") ?? [];
      return { ...view(row, status), ...(local && domain ? { destination: `${local[0]}***@${domain}` } : {}) };
    },
    async cancel(id) {
      if (!(await get(id))) throw missing();
      if (await get(id, ":proof") || await get(id, ":claim") || await child(id)) throw new ServiceError("forbidden_tier", "A claimed enrollment requires its authenticated parent to withdraw consent.");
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
    async claim(parent, id, claimToken) {
      const row = await owned(parent, id);
      if (await stopped(id) || await parentUnavailable(parent.athleteId)) return view(row, "revoked");
      if (await expired(row)) { await erasePending(id); return view(row, "expired"); }
      if (typeof claimToken !== "string" || !claimToken.trim()) throw new ServiceError("invalid_request", "An SDK claim token is required.");
      if (await get(id, ":proof") || await child(id)) throw new ServiceError("input_stale", "This enrollment already has a bound consent session.");
      // The parent is authenticated by the API, not by a browser callback or
      // supplier email comparison. Pin that immutable ID before exchanging tokens.
      await social.putIfAbsent(PK, `${id}:parent`, { athleteId: parent.athleteId });
      if ((await get(id, ":parent"))?.athleteId !== parent.athleteId) throw missing();
      const binding = { jurisdiction: row.binding.jurisdiction, parentAthleteId: parent.athleteId };
      if (!(await social.putIfAbsent(PK, `${id}:claim`, { ...binding, inFlight: true }))) throw new ServiceError("input_stale", "This enrollment has already started a claim exchange.");
      if (await stopped(id) || !(await get(id)) || await parentUnavailable(parent.athleteId)) {
        await social.del(PK, `${id}:claim`);
        await stop(id); await erasePending(id); return view(row, "revoked");
      }
      let result;
      try { result = await provider.claim(binding, claimToken, { parentAthleteId: parent.athleteId }); }
      catch (error) {
        // A rejected/expired/reused token can be replaced by a new SDK token, but
        // no token or error DTO becomes durable state. No automatic exchange retry.
        if (!(await get(id, ":claim"))?.sessionId && !(await get(id, ":claim"))?.challengeId) await social.del(PK, `${id}:claim`);
        throw error;
      }
      return acceptClaimResult(parent, row, result);
    },
    async onSession(parent, id) {
      const row = await owned(parent, id);
      if (await stopped(id) || await parentUnavailable(parent.athleteId)) return view(row, "revoked");
      if (await expired(row)) { await erasePending(id); return view(row, "expired"); }
      const binding = await get(id, ":claim");
      if (!binding || binding.parentAthleteId !== parent.athleteId || (!binding.challengeId && !binding.sessionId)) throw new ServiceError("authorization_pending", "Exchange the SDK claim token first.");
      if (binding.inFlight) throw new ServiceError("input_stale", "A Kai response is already pending.");
      if (!binding.sessionId) await social.put(PK, `${id}:claim`, { ...binding, inFlight: true });
      let result;
      try { result = await provider.onSession(binding, { parentAthleteId: parent.athleteId }); }
      catch (error) {
        const current = await get(id, ":claim");
        if (current?.inFlight && !current.sessionId) await social.put(PK, `${id}:claim`, binding);
        throw error;
      }
      return acceptClaimResult(parent, row, result);
    },
    async poll(parent, id) {
      return publicState(await fresh(parent, id));
    },
    async bootstrap(parent, id, verifiedIdentity) {
      const state = await fresh(parent, id);
      if (state.status !== "approved") throw new ServiceError("authorization_pending", "Current parental consent is required before creating a child account.", { status: state.status });
      if (!verifiedIdentity?.identity) throw new ServiceError("unauthenticated", "Verify the child's sign-in before linking it.");
      if (!(await child(id)) && state.current?.ageYears >= 13) throw new ServiceError("age_required", "Use the normal account flow for a new age-13-or-older account.", { accountRoute: "existing_account_flow" });
      await social.putIfAbsent(PK, `${id}:identity`, { identity: verifiedIdentity.identity });
      if ((await get(id, ":identity"))?.identity !== verifiedIdentity.identity) throw new ServiceError("input_stale", "This consent is already bound to another child.");
      const existing = await child(id);
      if (existing) return { childAthleteId: existing.athleteId, scopes: ["private-account"] };
      const current = await fresh(parent, id);
      if (current.status !== "approved") throw new ServiceError("authorization_pending", "Consent is no longer current.");
      if (current.current?.ageYears >= 13) throw new ServiceError("age_required", "Use the normal account flow for a new age-13-or-older account.", { accountRoute: "existing_account_flow" });
      const result = await bootstrapChild({ verifiedIdentity, enrollmentId: id, parentAthleteId: parent.athleteId, country: state.row.country });
      if (!result?.athleteId || result.athleteId === parent.athleteId) throw new ServiceError("internal", "A separate private child identity is required.");
      await social.putIfAbsent(PK, `${id}:child`, { athleteId: result.athleteId, parentAthleteId: parent.athleteId });
      if (await stopped(id) || !(await get(id)) || Date.parse(state.row.expiresAt) <= now() || await parentDeletion(parent.athleteId) || (athletes && !(await athletes.get(parent.athleteId)))) {
        await stop(id);
        throw new ServiceError("authorization_pending", "Consent changed while the child account was being created; cleanup is scheduled.");
      }
      return { childAthleteId: result.athleteId, scopes: ["private-account"] };
    },
    async authorizeChild(parentAthleteId, id, childAthleteId) {
      const linked = await child(id), row = await get(id), parentBinding = await get(id, ":parent");
      if (linked?.athleteId !== childAthleteId || !row || parentBinding?.athleteId !== parentAthleteId || await stopped(id) || await parentDeletion(parentAthleteId)) return false;
      return (await fresh({ athleteId: parentAthleteId, email: row.parentEmail, emailVerified: true }, id)).status === "approved";
    },
    async revoke(parent, id) {
      const row = await owned(parent, id), sessionId = (await get(id, ":proof"))?.sessionId ?? (await get(id, ":claim"))?.sessionId;
      await stop(id);
      if (!athletes) {
        if (!(await child(id))) await erasePending(id);
        return view(row, "revoked");
      }
      try {
        const link = (await links()).find(r => r.enrollmentId === id);
        if (link) await cleanup(link);
        else if (sessionId) await eraseCompleted(id);
        else await erasePending(id);
        return { ...view(row, "deleted"), deleted: true, providerErasureScope: sessionId ? "session-and-embedded-consent" : "no-attested-session" };
      } catch {
        return { ...view(row, "deleting"), deleted: false, deletionPending: true };
      }
    },
    async retain(parent, id) {
      await rights(parent, id);
      if ((await fresh(parent, id)).status !== "approved") throw new ServiceError("authorization_pending", "Current consent is required to retain an active child account.");
      await social.put(PK, `${id}:retained`, { at: new Date(now()).toISOString() });
      await social.del(PK, `${id}:inactivity`);
      return { retained: true };
    },
    async expire() {
      let removed = 0, completed = 0, failed = 0, notices = 0, overdue = 0;
      const linked = new Set(athletes ? (await links()).map(r => r.enrollmentId) : []);
      for (const row of await social.query(PK, "")) {
        if (!row.enrollmentId || row.sk !== row.enrollmentId) continue;
        try {
          const state = await stopped(row.enrollmentId);
          if (athletes && state && !linked.has(row.enrollmentId)) {
            if (now() - Date.parse(state.at) > 30 * 86400000) overdue++;
            // A stopped proof without an athlete is still retry work NOW, not
            // seven days later when the original pending deadline happens to pass.
            await eraseCompleted(row.enrollmentId); removed++;
          } else if (await expired(row)) {
            await erasePending(row.enrollmentId); removed++;
          }
        } catch { failed++; }
      }
      if (!athletes) return { removed };
      for (const link of await links()) {
        const id = link.enrollmentId;
        try {
          await social.putIfAbsent(PK, `${id}:child`, { athleteId: link.athleteId, parentAthleteId: link.parentAthleteId });
          const row = await get(id), p = await get(id, ":parent"), proof = await get(id, ":proof"), parent = await athletes.get(link.parentAthleteId);
          if (!row || !proof || p?.athleteId !== link.parentAthleteId || !parent || parent.deleting || await stopped(id) || await parentDeletion(link.parentAthleteId)) {
            if (now() - Date.parse((await stopped(id))?.at) > 30 * 86400000) overdue++;
            await cleanup(link); completed++; continue;
          }
          const current = await fresh({ athleteId: link.parentAthleteId, email: row.parentEmail, emailVerified: true }, id);
          if (current.status !== "approved") { await cleanup(link); completed++; continue; }
          if (activity?.recent) {
            const stamp = v => typeof v === "number" ? v : Date.parse(v);
            const account = await athletes.get(link.athleteId), retained = await get(id, ":retained");
            const dates = [Date.parse(row.expiresAt) - WEEK, stamp(account?.createdAt), stamp(retained?.at), ...(await activity.recent(link.athleteId, "0000-01-01")).map(r => stamp(r.at ?? r.day))].filter(Number.isFinite);
            if (now() - Math.max(...dates) >= 365 * 86400000) {
              const notice = await get(id, ":inactivity");
              if (!notice) {
                if (typeof sendNotice !== "function") throw new ServiceError("provider_unavailable", "Inactivity notice delivery is not configured.");
                const deleteAfter = new Date(now() + 30 * 86400000).toISOString();
                await sendNotice({ to: row.parentEmail, enrollmentId: id, noticeVersion: row.noticeVersion, reason: "inactivity", deleteAfter });
                await social.putIfAbsent(PK, `${id}:inactivity`, { sentAt: new Date(now()).toISOString(), deleteAfter }); notices++;
              } else if (Date.parse(notice.deleteAfter) <= now()) { await cleanup(link); completed++; }
            } else if (await get(id, ":inactivity")) await social.del(PK, `${id}:inactivity`);
          }
        } catch { failed++; }
      }
      for (const row of await social.query(PK, "deleting-parent#")) {
        try {
          if (await athletes.get(row.athleteId)) await removeChild(row.athleteId);
          else {
            for (const link of await links()) if (link.parentAthleteId === row.athleteId) await cleanup(link);
            for (const p of await social.query(PK, "")) if (p.sk.endsWith(":parent") && p.athleteId === row.athleteId) await eraseCompleted(p.sk.slice(0, -7));
            await social.del(PK, row.sk);
          }
          completed++;
        } catch { failed++; }
      }
      // Recover interrupted metadata erasure even when its base and athlete are gone.
      for (const id of new Set((await social.query(PK, "")).filter(r => !r.sk.includes("#")).map(r => r.sk.split(":")[0]))) {
        if (!(await get(id)) && !(await child(id))) {
          try { await eraseCompleted(id); removed++; } catch { failed++; }
        }
      }
      return { removed, completed, failed, notices, overdue };
    },
  };
}
