// @ts-check
// Ordinary content and legacy athlete reports share the existing admin report store.
// Authorization and final moderation decisions belong to the handler/integrator.
import { randomBytes } from "node:crypto";
import { ServiceError } from "./errors.js";

export const REPORT_REASONS = ["offensive_handle", "harassment", "cheating"];
const CATEGORIES = ["offensive", "broken", "other"];
const bad = (/** @type {string} */ message) => { throw new ServiceError("invalid_request", message); };
/** @param {any} value @param {string[]} keys @param {string} label */
function shape(value, keys, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) bad(`${label} must be an object`);
  if (Object.keys(value).some(key => !keys.includes(key))) bad(`unknown ${label} field`);
}
/** @param {any} value @param {number} max @param {string} label @param {boolean} [required] */
function text(value, max, label, required = false) {
  if (typeof value !== "string" || value.length > max) bad(`${label} must be a string of at most ${max} characters`);
  const result = value.trim();
  if (required && !result) bad(`${label} is required`);
  return result;
}
/** @param {any} body */
function content(body) {
  shape(body, ["category", "details", "context", "contact"], "report");
  if (!CATEGORIES.includes(body.category)) bad("category must be offensive, broken or other");
  const result = { category: body.category, details: text(body.details, 4000, "details", true) };
  if (Object.hasOwn(body, "context")) {
    shape(body.context, ["playlistSource", "playlistId", "songKeys"], "context");
    const context = {};
    if (Object.hasOwn(body.context, "playlistSource")) {
      if (!["aerobeat", "beatsaver"].includes(body.context.playlistSource)) bad("invalid playlistSource");
      context.playlistSource = body.context.playlistSource;
    }
    if (Object.hasOwn(body.context, "playlistId")) context.playlistId = text(body.context.playlistId, 256, "playlistId");
    if (Object.hasOwn(body.context, "songKeys")) {
      if (!Array.isArray(body.context.songKeys) || body.context.songKeys.length > 20) bad("songKeys must be an array of at most 20 identifiers");
      context.songKeys = body.context.songKeys.map((/** @type {any} */ key) => text(key, 256, "song key", true));
    }
    Object.assign(result, { context });
  }
  if (Object.hasOwn(body, "contact")) {
    shape(body.contact, ["name", "email"], "contact");
    const contact = {};
    if (Object.hasOwn(body.contact, "name")) contact.name = text(body.contact.name, 100, "name");
    if (Object.hasOwn(body.contact, "email")) {
      contact.email = text(body.contact.email, 254, "email");
      if (contact.email && !/^[^\s@]+@[^\s@]+$/.test(contact.email)) bad("invalid email");
    }
    Object.assign(result, { contact });
  }
  return result;
}

/**
 * @param {{social: Pick<import("./friend-graph.js").SocialItems, "getProfile" | "put" | "get" | "scan" | "bump">, now?: () => number}} o
 */
export function createReports({ social, now = Date.now }) {
  /** @param {string} id */
  async function get(id) {
    const report = await social.get(`report#${id}`, "report");
    if (!report) throw new ServiceError("provider_not_found", "no such report");
    return report;
  }
  return {
    /** Anonymous subjects are permitted only for content; contact is not identity. @param {string | null} a @param {any} body */
    async submit(a, body) {
      if (a !== null && (typeof a !== "string" || !a.trim())) bad("invalid reporter");
      shape(body, ["athlete", "reason", "category", "details", "context", "contact"], "report");
      const legacy = Object.hasOwn(body, "athlete") || Object.hasOwn(body, "reason");
      let fields;
      if (legacy) {
        shape(body, ["athlete", "reason"], "athlete report");
        if (a === null) bad("athlete reports require an authenticated reporter");
        if (!REPORT_REASONS.includes(body.reason)) bad(`reason must be one of ${REPORT_REASONS.join(", ")}`);
        if (typeof body.athlete !== "string" || !body.athlete.trim() || body.athlete === a) bad("athlete is required and must not be yourself");
        fields = { target: body.athlete, reason: body.reason };
        if (body.reason === "offensive_handle") {
          const profile = await social.getProfile(body.athlete);
          if (profile?.handle && profile?.number) {
            Object.assign(fields, { handleSnapshot: { handle: `${profile.handle}#${profile.number}`, changedAt: profile.handleChangedAt ?? null } });
          }
        }
      } else fields = content(body);
      // Validate the entire body before either the counter or report is written.
      const at = new Date(now()).toISOString();
      if (a !== null) {
        const n = await social.bump(`report#${a}#${at.slice(0, 10)}`, 2 * 86_400);
        if (n > 20) throw new ServiceError("rate_limited", "too many reports today");
      }
      const id = `${at}#${randomBytes(3).toString("hex")}`;
      await social.put(`report#${id}`, "report", { id, reporter: a, ...fields, at, status: "open" });
      return legacy ? { reported: true } : { reported: true, id };
    },
    async list() {
      return (await social.scan("report#")).filter(r => r.sk === "report")
        .map(({ pk: _p, sk: _s, ...r }) => r).sort((x, y) => String(y.at).localeCompare(String(x.at)));
    },
    get,
    /** Baseline legacy close only; no final-decision or strike side effects. @param {string} id @param {string} status */
    async close(id, status) {
      if (!["open", "actioned", "dismissed"].includes(status)) bad("status must be open, actioned or dismissed");
      const report = { ...await get(id), status };
      await social.put(`report#${id}`, "report", report);
      return report;
    },
  };
}
