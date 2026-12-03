// @ts-check
// Adjudicated Friends standing is independent of profiles and copyright standing.
import { createHash } from "node:crypto";
import { ServiceError } from "./errors.js";

/** @param {string} message */
const bad = message => { throw new ServiceError("invalid_request", message); };
const hash = (/** @type {any} */ value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
/** @typedef {import("./friend-graph.js").SocialItems & {claim: (key: string, value: string) => Promise<boolean>}} Store */

/** No profile counters: a strongly consistent query counts distinct confirmed conduct.
 * @param {Pick<Store, "query">} social @param {string} athlete
 */
export async function getFriendsModeration(social, athlete) {
  const strikes = (await social.query(`moderation#${athlete}`, "strike#")).length;
  return { strikes, warnings: Math.min(strikes, 2), restricted: strikes >= 3 };
}

/** @param {any} body */
function validate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) bad("moderation body must be an object");
  if (Object.keys(body).some(k => !["status", "decision", "reason"].includes(k))) bad("unknown moderation field");
  const decision = body.decision ?? null;
  if (Object.hasOwn(body, "decision") && !["uphold_handle", "reporter_abuse"].includes(decision)) bad("invalid moderation decision");
  const status = Object.hasOwn(body, "status") ? body.status : (decision ? "actioned" : null);
  if (!["open", "actioned", "dismissed"].includes(status)) bad("status must be open, actioned or dismissed");
  if (decision && status !== "actioned") bad("moderation decisions require actioned status");
  if (Object.hasOwn(body, "reason") && (typeof body.reason !== "string" || body.reason.length > 1000)) bad("admin reason must be a string of at most 1000 characters");
  return { status, decision, reason: body.reason?.trim() ?? "" };
}

/** @param {any} snapshot */
function validSnapshot(snapshot) {
  return snapshot && typeof snapshot.handle === "string" && /^[^#]+#\d+$/.test(snapshot.handle)
    && (snapshot.changedAt === null || (typeof snapshot.changedAt === "string" && Number.isFinite(Date.parse(snapshot.changedAt))));
}

/** The caller authenticates/admin-authorizes actor; no body/header actor is accepted.
 * resetReportedHandle must compare the stored full handle AND generation before resetting.
 * reset:false means the current handle no longer needs changing, not that the admin's
 * confirmed original conduct is retracted. A thrown callback failure is retried.
 * @param {{social: Store, resetReportedHandle: (target: string, snapshot: {handle: string, changedAt: string | null}) => Promise<{reset: boolean}>, now?: () => number}} options
 */
export function createFriendsModeration({ social, resetReportedHandle, now = Date.now }) {
  return {
    /** @param {string} id @param {any} body @param {string} actor */
    async closeReport(id, body, actor) {
      const request = validate(body);
      if (typeof actor !== "string" || !actor.trim()) bad("authenticated admin actor is required");
      const pk = `report#${id}`;
      const report = await social.get(pk, "report");
      if (!report) throw new ServiceError("provider_not_found", "no such report");
      const finalKey = `moderation-report#${id}`;
      let serialized = await social.owner(finalKey);
      if (!serialized) {
        // Historical closed reports never acquire new punitive effects.
        const historical = report.status === "actioned" || report.status === "dismissed";
        if (!historical && request.status === "open") return report;
        if (!historical && request.decision === "uphold_handle") {
          if (report.reason !== "offensive_handle" || typeof report.target !== "string" || !report.target) bad("uphold_handle requires an offensive_handle athlete report");
          if (!validSnapshot(report.handleSnapshot)) bad("report has no safe reported handle snapshot");
        }
        if (!historical && request.decision === "reporter_abuse" && (typeof report.reporter !== "string" || !report.reporter)) bad("reporter_abuse requires an authenticated reporter");
        const candidate = {
          status: historical ? report.status : request.status,
          decision: historical ? null : request.decision,
          reason: historical ? "" : request.reason,
          actor: historical ? (report.finalDecision?.actor ?? null) : actor,
          at: historical ? (report.finalDecision?.at ?? report.at ?? null) : new Date(now()).toISOString(),
          target: report.target ?? null, reporter: report.reporter ?? null,
          ...(report.handleSnapshot ? { handleSnapshot: report.handleSnapshot } : {}),
        };
        serialized = JSON.stringify(candidate);
        if (!await social.claim(finalKey, serialized)) serialized = await social.owner(finalKey);
        if (!serialized) throw new Error("final moderation decision unavailable after claim");
      }
      // Always finish the chosen immutable decision, even after a contradictory retry.
      const finalDecision = JSON.parse(serialized);
      let strike = null;
      if (finalDecision.decision) {
        const uphold = finalDecision.decision === "uphold_handle";
        const athlete = uphold ? finalDecision.target : finalDecision.reporter;
        const eventId = uphold ? hash(["handle", athlete, finalDecision.handleSnapshot.handle, finalDecision.handleSnapshot.changedAt]) : hash(["reporter_abuse", id]);
        const eventKey = `moderation-strike#${athlete}#${eventId}`;
        let event = await social.owner(eventKey);
        if (!event) {
          // The upheld decision confirms the stored original conduct. Reset only the
          // still-matching handle; an already-safe/new handle does not erase that conduct.
          if (uphold) await resetReportedHandle(athlete, finalDecision.handleSnapshot);
          const candidate = JSON.stringify({ reportId: id, decision: finalDecision.decision, at: finalDecision.at, actor: finalDecision.actor });
          event = await social.claim(eventKey, candidate) ? candidate : await social.owner(eventKey);
        }
        if (event) {
          // Deterministic key + immutable value recover a failed put without double counting.
          await social.put(`moderation#${athlete}`, `strike#${eventId}`, JSON.parse(event));
          strike = { athlete, eventId };
        }
      }
      if (strike) {
        // Reuse the existing in-game inbox, not a separate queue or delivery channel.
        // One event-keyed message survives retries without resetting a read warning.
        const inbox = `inbox#friends-moderation-${strike.eventId}`;
        if (!await social.get(`ath#${strike.athlete}`, inbox)) {
          const standing = await getFriendsModeration(social, strike.athlete);
          await social.put(`ath#${strike.athlete}`, inbox, {
            kind: "friends_moderation", title: standing.restricted ? "Friends are restricted" : "Friends conduct warning",
            body: standing.restricted
              ? "Three confirmed conduct strikes have restricted Friends requests, invites, discovery, sharing and reactions. Safety actions and your private fitness and music remain available."
              : `A moderator confirmed a Friends conduct report. This is warning ${standing.warnings} of 2; a third confirmed strike restricts Friends.`,
            at: finalDecision.at, read: false,
          });
        }
      }
      const result = { ...report, status: finalDecision.status, finalDecision, moderation: { strike } };
      await social.put(pk, "report", result);
      return result;
    },
  };
}
