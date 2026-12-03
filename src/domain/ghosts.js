// @ts-check
// Per-run consent, private numeric recordings, and the existing current Friends graph.
import { createHash } from "node:crypto";
import { ServiceError } from "./errors.js";
import { currentBand } from "./friends.js";
import { getFriendsModeration } from "./friends-moderation.js";
import { validateGhostBytes, MAX_GHOST_BYTES } from "./ghost-format.js";

export const GHOST_MAX_BYTES = MAX_GHOST_BYTES; // existing Capture Data upload cap
export const GHOST_URL_SECONDS = 3600; // existing private download lifetime
export const GHOST_IDENTITY_FIELDS = Object.freeze(["package", "variant", "chart", "mode", "ruleset", "recipe", "mapHash", "scoreIdentityHash", "modifiers", "inputKind", "gameSetup"]);
const bad = message => { throw new ServiceError("invalid_request", message); };
const missing = () => { throw new ServiceError("provider_not_found", "ghost unavailable"); };
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
function canonical(value, depth = 0) {
  if (depth > 32) bad("identity nesting is too deep");
  if (value === null || typeof value === "boolean" || typeof value === "string" || typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(v => canonical(v, depth + 1)).join(",")}]`;
  if (object(value)) return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k], depth + 1)}`).join(",")}}`;
  bad("identity must be JSON values");
}
export function ghostIdentityKey(identity) {
  if (!object(identity) || Object.keys(identity).length !== GHOST_IDENTITY_FIELDS.length || !GHOST_IDENTITY_FIELDS.every(k => Object.hasOwn(identity, k) && identity[k] !== undefined)) bad("complete compatibleIdentity is required");
  if (!Array.isArray(identity.modifiers) || !identity.modifiers.every(v => typeof v === "string") || identity.modifiers.some((v, i, a) => i > 0 && a[i - 1] >= v)) bad("modifiers must be unique sorted strings");
  if (!["camera", "xr"].includes(identity.inputKind)) bad("inputKind must be camera or xr");
  const text = canonical(identity);
  if (Buffer.byteLength(text) > 64 * 1024) bad("compatibleIdentity exceeds 64KiB");
  return text;
}

/** files uses the existing size-locked private upload/download convention.
 * blobs is the existing BlobStore; social is the existing SocialItems store.
 * A separate published key prevents a still-valid PUT URL from replacing validated bytes.
 */
export function createGhosts({ social, blobs, files, graph, now = Date.now }) {
  const P = a => `ath#${a}`;
  const read = id => social.get(`ghost#${id}`, "meta");
  const withdrawn = async id => Boolean(await social.get(`ghost#${id}`, "withdrawn"));
  const idValid = id => typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
  async function active(a, required = false) {
    const p = await social.getProfile(a), band = currentBand(p, now());
    if (!["adult", "teen"].includes(band)) { if (required) throw new ServiceError("age_required", "age is required first"); return null; }
    if (!p.enabled || (await getFriendsModeration(social, a)).restricted) { if (required) throw new ServiceError("forbidden_tier", "Friends must be enabled and unrestricted"); return null; }
    return p;
  }
  function consumer(tier) { if (!["paid", "admin"].includes(tier)) throw new ServiceError("forbidden_tier", "Friends ghosts require AeroBeat Premium"); }
  async function allowed(a, owner) {
    if (!await active(owner) || !await active(a)) return false;
    return (await graph.friendIds(a)).includes(owner) && (await graph.friendIds(owner)).includes(a)
      && !await social.get(P(a), `block#${owner}`) && !await social.get(P(owner), `block#${a}`);
  }
  const view = async row => {
    const p = await social.getProfile(row.owner);
    return { ghostId: row.ghostId, athleteId: row.owner, name: p?.handle ? `${p.handle}#${p.number}` : "Athlete", score: row.score, format: row.format, schemaVersion: row.schemaVersion, compatibleIdentity: row.compatibleIdentity };
  };
  return {
    // Actual account removal only. Friends profile/reset actions deliberately do not call this.
    async forget(a) {
      for (const pointer of await social.query(P(a), "ghost#")) {
        const row = await read(pointer.ghostId);
        if (!row || row.owner !== a) continue;
        await social.put(`ghost#${row.ghostId}`, "withdrawn", { at: new Date(now()).toISOString() });
        await blobs.delete(row.pendingKey);
        await blobs.delete(row.objectKey);
        await social.del(`ghost#${row.ghostId}`, "meta");
        await social.del(P(a), `ghost#${row.ghostId}`);
      }
    },
    async list(a) {
      const ghosts = [];
      for (const pointer of await social.query(P(a), "ghost#")) {
        const row = await read(pointer.ghostId);
        if (!row || row.owner !== a || await withdrawn(row.ghostId)) continue;
        ghosts.push({ ghostId: row.ghostId, score: row.score, format: row.format, schemaVersion: row.schemaVersion, compatibleIdentity: row.compatibleIdentity, published: row.state === "published", createdAt: row.createdAt });
      }
      return { ghosts };
    },
    async create(a, body) {
      await active(a, true);
      if (!object(body) || body.shareWithFriends !== true || body.completed !== true) bad("explicit per-run consent and completed:true are required");
      if (typeof body.requestId !== "string" || !/^[A-Za-z0-9_.:-]{1,128}$/.test(body.requestId)) bad("requestId is required (1–128 identifier characters)");
      const identityKey = ghostIdentityKey(body.compatibleIdentity);
      if (!Number.isSafeInteger(body.byteSize) || body.byteSize <= 0 || body.byteSize > GHOST_MAX_BYTES) bad(`byteSize must be 1..${GHOST_MAX_BYTES}`);
      if (!Number.isFinite(body.score) || body.score < 0) bad("score must be a finite nonnegative number");
      const camera = body.format === "aerobeat/play_movement_recording" && body.schemaVersion === 2;
      const xr = body.format === "aerobeat-xr-capture" && body.schemaVersion === 1;
      if (!camera && !xr || body.compatibleIdentity.inputKind !== (camera ? "camera" : "xr")) bad("unsupported numeric format/input kind");
      const ghostId = createHash("sha256").update(JSON.stringify([a, body.requestId])).digest("hex");
      if (await withdrawn(ghostId)) missing();
      const row = { ghostId, owner: a, shareWithFriends: true, compatibleIdentity: body.compatibleIdentity, identityKey, score: body.score, format: body.format, schemaVersion: body.schemaVersion, byteSize: body.byteSize };
      const existing = await read(ghostId);
      if (existing && canonical(row) !== canonical(Object.fromEntries(Object.keys(row).map(k => [k, existing[k]])))) bad("requestId already describes a different run");
      const pendingKey = `ghosts/pending/${ghostId}.gz`, objectKey = `ghosts/published/${ghostId}.gz`;
      if (!existing) {
        await social.put(`ghost#${ghostId}`, "meta", { ...row, pendingKey, objectKey, state: "pending", createdAt: new Date(now()).toISOString() });
        await social.put(P(a), `ghost#${ghostId}`, { ghostId });
      }
      return { ghostId, uploadUrl: await files.presignPut(pendingKey, body.byteSize), expiresIn: GHOST_URL_SECONDS, maxBytes: GHOST_MAX_BYTES, byteSize: body.byteSize };
    },
    async complete(a, id) {
      if (!idValid(id)) missing();
      const row = await read(id);
      if (!row || row.owner !== a || await withdrawn(id)) missing();
      await active(a, true);
      if (row.state === "published") return { ghostId: id, published: true };
      const bytes = await blobs.get(row.pendingKey);
      if (!bytes || bytes.byteLength !== row.byteSize || bytes.byteLength > GHOST_MAX_BYTES) bad("stored upload is missing or its byteSize differs");
      await validateGhostBytes(bytes, { format: row.format, schemaVersion: row.schemaVersion });
      await blobs.put(row.objectKey, bytes);
      await social.put(`ghost#${id}`, "meta", { ...row, state: "published" });
      if (await withdrawn(id)) missing();
      return { ghostId: id, published: true };
    },
    async find(a, tier, body) {
      consumer(tier); await active(a, true);
      const identityKey = ghostIdentityKey(body?.compatibleIdentity), ghosts = [];
      for (const owner of await graph.friendIds(a)) {
        if (!await allowed(a, owner)) continue;
        for (const pointer of await social.query(P(owner), "ghost#")) {
          const row = await read(pointer.ghostId);
          if (row?.state === "published" && row.shareWithFriends === true && row.identityKey === identityKey && !await withdrawn(row.ghostId)) ghosts.push(await view(row));
        }
      }
      return { ghosts };
    },
    async get(a, tier, id) {
      if (!idValid(id)) missing();
      const row = await read(id);
      if (!row || row.state !== "published" || row.shareWithFriends !== true || await withdrawn(id)) missing();
      if (a !== row.owner) { consumer(tier); if (!await allowed(a, row.owner)) missing(); }
      return { ...await view(row), byteSize: row.byteSize, downloadUrl: await files.presignGet(row.objectKey), expiresIn: GHOST_URL_SECONDS };
    },
    async withdraw(a, id) {
      if (!idValid(id)) missing();
      const row = await read(id);
      if (!row || row.owner !== a) missing();
      await social.put(`ghost#${id}`, "withdrawn", { at: new Date(now()).toISOString() });
      return { ghostId: id, withdrawn: true };
    },
  };
}
