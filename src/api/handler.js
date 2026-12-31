// @ts-check
// HTTP API layer.
//
// Deliberately framework-free: a request handler takes a plain object and returns
// {status, body}. That keeps the whole API testable without a server, and lets the
// AWS Lambda adapter and a local dev server share one implementation.
//
// Shape of the surface (see docs/api.md):
//   GET  /v1/maps/:provider/:mapId          cached artifact metadata, or 404
//   GET  /v1/maps/:provider/:mapId/package  the package bytes
//   POST /v1/requests                       cold generation request
//   GET  /v1/requests/:id                   job status
//
// Status codes come straight from the error taxonomy, so the client has one rule set.

import { ServiceError, toClientError } from "../domain/errors.js";
import { normalizeBodyMetrics } from "../domain/body-metrics.js";
import { appearanceUpdate, friendResponse, publicAppearance } from "../domain/profile-appearance.js";
import { admitColdGeneration, admitYouTube, principalFromClaims } from "../domain/admission.js";
import { normalizeEvent, popularity, forYou, communityTotals, isPrivateActivityKey, isTestAccount, isSongWorkout, canonicalSongKey, ACTIVITY_SCHEMA } from "../domain/activity.js";
import { combinedFinish, isCombined, planCatchup } from "../domain/combined-finish.js";
import { checkPlaylist } from "../domain/playlist-check.js";
import { createForYouWorkouts } from "../domain/for-you-service.js";
import { readRadio, radioServes, checkRadioPlay } from "../domain/radio-read.js";
import { summarizeReviewQueue } from "../domain/dmca-review.js";
import { applyPlay, ratingView, claimGuest, replayRatings } from "../domain/rating.js";
import { historyPage, nameRows, runEvents } from "../domain/workout-history.js";
import { randomUUID, createHash } from "node:crypto";
import { normalizeMusicalVariants } from "../domain/musical-variants.js";
import { normalizeRecipe } from "../domain/identity.js";
import { lifetimeProgress } from "../domain/levels.js";
import { athleteStats, lifetimeWorkoutTotals, DEFAULT_WEEKS, MAX_WEEKS } from "../domain/athlete-stats.js";
import { normalizeSelectedMusicalProfile } from "../domain/selected-musical-profile.js";

/** @param {number} days */
const validGoalDays = (days) => Number.isInteger(days) && days >= 1 && days <= 7;

/** Keep the first eligible server time, independent of storage read order.
 * @template {{at: string}} T
 * @param {Map<string | T, T>} rows
 * @param {string | undefined} completionId
 * @param {T} row
 */
function keepEarliest(rows, completionId, row) {
  const key = completionId || row; // Unidentified plays are distinct.
  const previous = rows.get(key);
  if (!previous || row.at < previous.at) rows.set(key, row);
}

// Inspect explicit selection, not the normalized default dual-mode bundle.
function premiumRecipe(input = {}) {
  const recipe = input ?? {};
  normalizeRecipe({ ...recipe, bsgenVersion: recipe.bsgenVersion ?? "admission", weightsHash: recipe.weightsHash ?? "admission" });
  const selection = normalizeMusicalVariants(recipe.musicalVariants);
  const defaultBundle = recipe.modes?.length === 2 && recipe.modes.includes("flow") && recipe.modes.includes("boxing");
  return (recipe.modes != null && !defaultBundle && recipe.modes.some(mode => mode !== "flow")) ||
    Boolean(selection && (selection.profile !== "selected-v1" || selection.mode !== "flow" || selection.lane !== "off" || selection.knees));
}

function publicRef(ref) {
  return (ref.provider === "beatsaver" && /^[0-9a-f]+$/i.test(ref.mapId)) ||
    (ref.provider === "youtube" && /^(?:[A-Za-z0-9_-]{11}|https?:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)[A-Za-z0-9_-]{11}(?:[?&].*)?)$/.test(ref.mapId));
}

function selectedProfile(recipe) {
  const value = recipe?.musicalVariants;
  return value && Object.hasOwn(value, "profile") ? normalizeSelectedMusicalProfile(value) : null;
}
function pollLocation(jobId, recipe) {
  const selection = selectedProfile(recipe);
  return `/v1/requests/${jobId}` + (selection ? `?musicalVariants=${encodeURIComponent(JSON.stringify(selection))}` : "");
}
function selectedResult(record) {
  return record?.selectedMusicalProfile ? { selectedMusicalProfile: record.selectedMusicalProfile,
    ...(typeof record.laneChangesAvailable === "boolean" ? { laneChangesAvailable: record.laneChangesAvailable } : {}),
    ...(typeof record.kneeStrikesAvailable === "boolean" ? { kneeStrikesAvailable: record.kneeStrikesAvailable } : {}),
    ...(typeof record.modeSwitchesAvailable === "boolean" ? { modeSwitchesAvailable: record.modeSwitchesAvailable } : {}),
    ...(record.message ? { message: record.message } : {}) } : {};
}

/**
 * @typedef {object} ApiRequest
 * @property {string} method
 * @property {string} path
 * @property {Record<string, string>} [query]
 * @property {Record<string, string> | null} [headers]
 * @property {unknown} [body]
 */

/**
 * @typedef {object} ApiResponse
 * @property {number} status
 * @property {unknown} body
 * @property {Record<string, string>} [headers]
 */

/**
 * @param {object} deps
 * @param {ReturnType<typeof import("../pipeline/generate.js").createPipeline>} deps.pipeline
 * @param {(token: string | undefined, options?: {readOnly?: boolean}) => Promise<{subject: string, tier: string, verified: boolean} | null>} deps.resolveIdentity
 * @param {{read: (subject: string) => Promise<{coldToday: number, youtubeThisHour: number}>, charge: (subject: string, cost: {cold: number, youtube: number}) => Promise<void>}} [deps.usage]
 * @param {(subject: string) => Promise<number>} [deps.usedToday]  Deprecated: read-only stand-in for usage.
 * @param {{stage: (bytes: Uint8Array, meta?: {title?: string, artist?: string}) => Promise<{mapId: string, bytes: number, format: string}>}} [deps.uploads]
 * @param {{setTier: (subject: string, tier: "free" | "paid" | "admin") => Promise<void>, getTier?: (subject: string) => Promise<string | null>}} [deps.tiers]
 * @param {ReturnType<typeof import("../billing/stripe.js").createStripeBilling>} [deps.billing]
 * @param {{all: () => Promise<Record<string, unknown>>, set: (c: Record<string, unknown>) => Promise<void>}} [deps.settings]  Server-side knobs (tier caps, playlists).
 * @param {{has: (a: string, s: string) => Promise<boolean>, add: (a: string, s: string, via: string) => Promise<boolean>, countedToday: (a: string) => Promise<number>}} [deps.picks]
 *   Retains private/legacy pick entitlements; public Flow uses normal provider
 *   intake without account pick counts.
 * @param {{get: (a: string) => Promise<any>, put: (a: string, rec: any) => Promise<void>, remove: (a: string) => Promise<void>}} [deps.ratings]  Athlete rating records.
 * @param {{presignPut: (key: string, maxBytes: number) => Promise<string>, presignGet: (key: string) => Promise<string>}} [deps.captures]  Capture file storage.
 * @param {ReturnType<typeof import("../domain/device-auth.js").createDeviceAuth>} [deps.deviceAuth]  Device-code sign-in (headsets).
 * @param {() => number} [deps.forYouNow]
 * @param {() => number} [deps.now] Server clock in milliseconds for radio and time.
 * @param {import("../domain/radio-read.js").Radio} [deps.radio]
 * @param {() => Promise<Array<{provider: string, mapId: string}>>} [deps.catalogMaps]  Maps with stored charts (for the offline mirror).
 * @param {ReturnType<typeof import("../domain/dmca.js").createDmca>} [deps.dmca]  DMCA notices, strikes, inbox.
 * @param {any} [deps.activity]  ActivityStore (+ song-info cache): athlete activity profile.
 * @param {ReturnType<typeof import("../domain/achievements.js").createAchievements>} [deps.achievements] Account completion awards.
 * @param {ReturnType<typeof import("../domain/ghosts.js").createGhosts>} [deps.ghosts] Per-run opt-in numeric Friends ghosts.
 * @param {ReturnType<typeof import("../domain/bookmarks.js").createBookmarks>} [deps.bookmarks] Account bookmarks shared across devices.
 * @param {(song: string, options?: {packageProbe: boolean}) => Promise<{tags?: string[], bpm?: number, artist?: string, title?: string, seconds?: number, available?: boolean, nsfw?: boolean, rangeTimedOut?: boolean, sourceVersionHash?: string, nps?: number | null, npsDifficulty?: string | null} | null>} [deps.fetchSongInfo]  Provider metadata lookup (cached).
 * @param {{export:(athleteId:string)=>Promise<any>,remove:(athleteId:string)=>Promise<any>}} [deps.accountData] Authenticated self-service export and deletion.
 * @param {any} [deps.playlists]  createPlaylists(): daily, archive, isServed(song, athlete, via, tier), transitions.
 * @param {ReturnType<typeof import("../domain/friends.js").createFriends>} [deps.friends]  Friends profiles (age band, handle, code, share switches).
 * @param {ReturnType<typeof import("../domain/friend-graph.js").createFriendGraph>} [deps.graph]  Friend graph (requests, friends, blocks, invites, reports).
 * @param {ReturnType<typeof import("../domain/friend-activity.js").createFriendActivity>} [deps.friendActivity]  Summaries, feed, reactions, news, trends.
 * @param {ReturnType<typeof import("../domain/referrals.js").createReferrals>} [deps.referrals]  Two-sided referral (trial for the friend, credit for the inviter).
 * @param {ReturnType<typeof import("../domain/notify.js").createNotify>} [deps.notify]  Notifications (email/SMS; sending off until enabled).
 * @param {ReturnType<typeof import("../domain/music.js").createMusic>} [deps.music]  My Music: library uploads, YouTube links, personal playlists, sharing.
 * @param {ReturnType<typeof import("../domain/workout-recordings.js").createWorkoutRecordings>} [deps.recordings] Private workout video control.
 * @param {(ref: {provider: string, mapId: string}) => Promise<boolean>} [deps.isKnownPublicSong] Eligible catalog BeatSaver songs; charts-only public access.
 * @param {() => Promise<unknown>} [deps.onQueued]  Called after new work is queued (e.g. start a GPU worker). Errors are ignored.
 * @param {{inline?: boolean}} [deps.options]  inline: generate inside the request (dev/tests). Default queues.
 */

/** Playlist as athletes see it (no review log). @param {any} p */
function publicPlaylist(p) {
  if (p.status === "removed") return { id: p.id, title: p.title, date: p.date, songs: [], removed: { reason: "copyright", at: p.removed?.at }, replacement: p.replacement ?? null };
  return { id: p.id, title: p.title, ...(typeof p.description === 'string' && p.description.trim() ? { description: p.description } : {}),
    ...(p.cover ? { cover: p.cover } : {}), ...(p.coverLarge ? { coverLarge: p.coverLarge } : {}),
    ...(p.songs[0]?.coverVariants ? { coverVariants: p.songs[0].coverVariants } : {}),
    theme: p.theme, ...(p.themeId ? { themeId: p.themeId } : {}), date: p.date, songs: p.songs, ...(p.fallback ? { fallback: true } : {}), ...(p.swapped ? { swapped: true } : {}) };
}

export function createApi({ forYouNow, radio, now = Date.now, leaderboard, pipeline, resolveIdentity, usage, usedToday, uploads, tiers, billing, onQueued, settings, picks, playlists, activity, fetchSongInfo, ratings, captures, deviceAuth, friends, graph, friendActivity, referrals, notify, catalogMaps, dmca, music, achievements, recordings, ghosts, bookmarks, isKnownPublicSong, accountData, queueEstimate, options = {} }) {
  const queueFields = async (job) => (queueEstimate && (await queueEstimate.estimate(job))) || {};
  /** @param {{provider: string, mapId: string}} ref */
  const songKey = (ref) => `${ref.provider}:${normalizeMapId(ref)}`;
  // An AeroBeat playlist athletes can already see: released, or the released-then-removed card.
  // Private My Music and For You mixes are not in this store, so they have no name here.
  const shownPlaylist = async (/** @type {string} */ id) => {
    const p = playlists ? await playlists.get(id) : null;
    const shown = p && p.date && p.date <= await playlists.today() &&
      (p.status === "scheduled" || (p.status === "removed" && p.removed?.previousStatus === "scheduled"));
    return shown ? p : null;
  };
/** One song, one key: BeatSaver ids lowercase; YouTube URLs reduced to the 11-char video id. @param {{provider: string, mapId: string}} r */
function normalizeMapId(r) {
  const id = String(r.mapId);
  if (r.provider === "beatsaver") return id.toLowerCase();
  if (r.provider === "youtube") { const m = id.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/) ?? id.match(/^([A-Za-z0-9_-]{11})$/); return m ? m[1] : id; }
  return id;
}
  // enm7: combined playlist completion, for released catalog playlists only (never a song workout).
  async function releasedCatalog(/** @type {any} */ id) {
    if (!playlists || typeof id !== "string" || isSongWorkout(id)) return null;
    const p = await playlists.get(id);
    return p?.status === "scheduled" && p.date && p.date <= await playlists.today() && p.songs?.length ? p : null;
  }
  /** @param {any} p @param {string} id @param {any[]} events */
  async function buildCombined(p, id, events) {
    const down = new Set();
    for (const s of p.songs) if (await pipeline?.isTakenDown?.(s)) down.add(s);
    return combinedFinish(events, { ...p, id }, { isTakenDown: (s) => down.has(s) });
  }
  /** Remove combined finishes the same way DELETE removes a run. @param {string} athleteId @param {any[]} old @param {any[]} events */
  async function dropCombined(athleteId, old, events) {
    const rest = events.filter((x) => !old.includes(x));
    if (leaderboard?.forgetRun) await leaderboard.forgetRun(athleteId, old, rest);
    if (friendActivity?.forgetRun) await friendActivity.forgetRun(athleteId, old, rest);
    await activity.removeEvents?.(athleteId, old.map((x) => x.id));
  }
  /** Store one combined finish; it then reaches the playlist boards and Friends like a full run.
   * @param {string} athleteId @param {any} c from combinedFinish @param {boolean} test */
  async function saveCombined(athleteId, c, test) {
    const at = new Date(now()).toISOString();
    const e = /** @type {any} */ ({ athleteId, at, id: `${at}#${Math.random().toString(36).slice(2, 8)}`, schema: ACTIVITY_SCHEMA, ...c.event, ...(test ? { testAccount: true } : {}) });
    await activity.add(e);
    if (leaderboard && c.leaderboard) await leaderboard.record(e, c.leaderboard).catch(() => {});
    if (friendActivity) await friendActivity.onActivity(e).catch(() => {});
  }
  // Seeded workouts belong in discovery, not paid, operator or community totals.
  async function realActivity(/** @type {number} */ days) {
    const events = await activity.since(new Date(Date.now() - days * 86_400_000).toISOString());
    return events.filter((/** @type {any} */ e) => !isTestAccount(e));
  }
  /** Popularity over 30 days, rebuilt at most once a day (cheap at current scale). */
  async function popularRows() {
    if (!activity) return [];
    const cur = await activity.getPopularity("30d");
    if (cur && Date.now() - Date.parse(cur.at) < 86_400_000) return cur.rows.filter((/** @type {any} */ row) => !isPrivateActivityKey(row.id));
    const rows = popularity(await realActivity(30));
    await activity.putPopularity("30d", rows);
    return rows;
  }
  async function chartReadiness(mapId, sourceVersionHash) {
    const chart = await pipeline.storedBeatSaverChart(mapId, sourceVersionHash);
    const stem = `${mapId}-${sourceVersionHash}`;
    if ((!chart.ready && !chart.beatsaverDifficulties.length) || !await pipeline.hasSongCovers(stem).catch(() => false)) return chart;
    const base = `https://api.aerobeat-workouts.com/v1/song-covers/beatsaver/${stem}`;
    const small = await pipeline.hasSongCover128?.(stem).catch(() => false);
    return { ...chart, coverVariants: { png: `${base}.256.png`, ...(small ? { ktx128: `${base}.128.ktx2` } : {}), ktx256: `${base}.256.ktx2`, ktx512: `${base}.512.ktx2` } };
  }
  async function verifiedCoverMetadata(record) {
    const hash = record.sourceVersionHash?.toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(hash ?? '')) return {};
    const { coverVariants } = await chartReadiness(record.mapId.toLowerCase(), hash);
    return coverVariants ? { coverVariants } : {};
  }
  const forYouWorkouts = catalogMaps && activity && fetchSongInfo
    ? createForYouWorkouts({ catalogMaps, activity, picks, pipeline, fetchSongInfo, popular: popularRows, chartReadiness,
      now: forYouNow, today: forYouNow ? undefined : playlists?.today }) : null;
  const radioFor = async (/** @type {string | undefined} */ tier) => {
    if (tier !== 'paid' && tier !== 'admin') throw new ServiceError('forbidden_tier', 'Radio Stations requires Pro');
    if (!radio) throw new ServiceError('provider_not_found', 'Radio Stations unavailable');
    const releaseHourUtc = radio.releaseHourUtc ?? Number((await settings?.all())?.['daily.releaseHourUtc'] ?? 5);
    return { ...radio, releaseHourUtc };
  };
  const isServed = async (/** @type {string} */ song, /** @type {string | null} */ who, /** @type {string} */ via, /** @type {string | undefined} */ tier) => {
    if (via !== 'radio' && await playlists?.isServed(song, who, via, tier)) return true;
    if (via === 'radio' || (via === 'any' && radio && (tier === 'paid' || tier === 'admin') && song.startsWith('beatsaver:'))) {
      return radioServes(await radioFor(tier), now(), song);
    }
    return false;
  };
  const inline = options.inline ?? !usage;
  /** Delete every friends record for an athlete (self-service or admin). @param {string} id */
  async function forgetSocial(id, keepAge = false) {
    if (notify) await notify.smsStop(id, "deleted").catch(() => {});
    if (friendActivity && graph) {
      for (const f of await graph.friendIds(id)) await friendActivity.unreact(id, f);
      await friendActivity.forget(id);
    }
    if (graph) await graph.forget(id);
    if (friends) await friends.forget(id, { keepAge });
  }
  /** @param {string} subject */
  const readUsage = async (subject) => usage ? usage.read(subject) : { coldToday: usedToday ? await usedToday(subject) : 0, youtubeThisHour: 0 };
  /**
   * @param {string[]} parts
   * @returns {{provider: string, mapId: string} | null}
   */
  function parseMapPath(parts) {
    // /v1/maps/:provider/:mapId[/package]
    if (parts[0] !== "v1" || parts[1] !== "maps" || parts.length < 4) return null;
    const provider = parts[2];
    const mapId = parts[3];
    if (!provider || !mapId) return null;
    return { provider, mapId };
  }

  /**
   * @param {ApiRequest} request
   * @returns {Promise<ApiResponse>}
   */
  async function handle(request) {
    const timeRequest = request.method === "GET" && request.path === "/v1/time";
    const stationRequest = request.method === "GET" && /^\/v1\/stations(?:\/[^/]+\/(?:schedule|stats))?$/.test(request.path);
    try {
      const parts = request.path.split("/").filter(Boolean);
      const token = request.headers?.authorization?.replace(/^Bearer\s+/i, "");
      // Only the exact self-service routes remain available after copyright termination.
      const accountDataRequest = parts[0] === "v1" && parts[1] === "me" &&
        ((parts.length === 3 && parts[2] === "data" && request.method === "GET") ||
         (parts.length === 2 && request.method === "DELETE"));
      // Consult current stored standing on every authenticated service path, including
      // stale bearer claims. Billing access remains available to manage/cancel payment.
      const readOnly = request.method === 'GET' && parts[1] === 'maps' && parts[2] === 'beatsaver' &&
        (parts.length === 4 || (parts.length === 5 && parts[4] === 'package')) && request.query?.readOnly === '1';
      let identityRead;
      const checkedIdentity = async (/** @type {string | undefined} */ t) => {
        identityRead ??= resolveIdentity(t, { readOnly });
        const identity = await identityRead;
        if (identity && parts[1] !== "billing" && !accountDataRequest && dmca?.accountStatus && (await dmca.accountStatus(identity.subject)).terminated) throw new ServiceError("forbidden_tier", "This AeroBeat account and service access were terminated after human copyright review. Contact copyright support to dispute the decision.");
        return identity;
      };
      // Even guest-readable service routes must not accept a terminated bearer.
      // Anonymous legal submission/locator and payment management stay available.
      if (token && parts[1] !== "dmca" && parts[1] !== "billing" && dmca?.accountStatus) await checkedIdentity(token);

      if (timeRequest) return { status: 200, headers: { "cache-control": "no-store" }, body: { serverMs: now() } };
      if (stationRequest) {
        const principal = principalFromClaims(await checkedIdentity(token));
        const config = await radioFor(principal?.tier);
        const headers = { 'cache-control': 'private, no-store' };
        if (parts[3] === 'stats') {
          if (!principal || principal.subject === 'admin-token') throw new ServiceError('unauthenticated', 'Athlete sign-in required');
          if (!leaderboard || !config.stations.some(s => s.id === parts[2])) throw new ServiceError('provider_not_found', 'Station stats unavailable');
          const tz = request.query?.tz ?? 'UTC';
          try { new Intl.DateTimeFormat('en', { timeZone: tz }); }
          catch { throw new ServiceError('invalid_request', 'Invalid time zone'); }
          return { status: 200, headers, body: await leaderboard.station(parts[2], principal.subject, tz) };
        }
        return { status: 200, headers, body: await readRadio(config, now(), parts[2]) };
      }

      if (request.method === 'POST' && request.path === '/v1/charts/readiness') {
        const input = /** @type {any} */ (request.body)?.maps;
        if (!Array.isArray(input) || !input.length || input.length > 50 || input.some(m =>
          typeof m?.mapId !== 'string' || !/^[a-f0-9]{1,16}$/i.test(m.mapId) ||
          typeof m.sourceVersionHash !== 'string' || !/^[a-f0-9]{40}$/i.test(m.sourceVersionHash))) {
          throw new ServiceError('invalid_request', 'Expected 1–50 BeatSaver map IDs with source version hashes');
        }
        const maps = input.map(m => ({ mapId: m.mapId.toLowerCase(), sourceVersionHash: m.sourceVersionHash.toLowerCase() }));
        const pending = new Map();
        for (let i = 0; i < maps.length; i += 8) {
          await Promise.all(maps.slice(i, i + 8).map(async m => {
            const key = `${m.mapId}:${m.sourceVersionHash}`;
            if (!pending.has(key)) pending.set(key, chartReadiness(m.mapId, m.sourceVersionHash));
            Object.assign(m, await pending.get(key));
          }));
        }
        return { status: 200, body: { maps } };
      }

      const checkPublicEligibility = async (ref, cached = null) => {
        if (!publicRef(ref)) return;
        if (await pipeline.isTakenDown?.(ref)) throw new ServiceError("taken_down", "This song was removed after a copyright notice.");
        const packageProbe = Boolean(cached && ref.provider === "beatsaver");
        const timeout = () => new ServiceError("compute_unavailable", "Song availability check timed out. Try again.");
        let info;
        try {
          info = await fetchSongInfo?.(songKey(ref), { packageProbe });
        } catch (error) {
          if (packageProbe && error?.name === "TimeoutError") throw timeout();
          throw error;
        }
        if (info && (info.available === false || info.nsfw === true)) throw new ServiceError("forbidden_tier", "This public song is not available for play.");
        if (packageProbe && info?.rangeTimedOut) {
          // Only the archive probe failed. Require both fresh safety and a safe catalog match.
          // lookup already read the exact catalog row; avoid a full scan during playback.
          if (info.nsfw === false && cached.provider === ref.provider && cached.mapId === normalizeMapId(ref)) {
            let known;
            try { known = await activity?.getSongInfo?.(songKey(ref)); }
            catch { throw timeout(); }
            if (known?.available === true && known.nsfw === false) return;
          }
          throw timeout();
        }
        // A catalog entry can precede its cached metadata. A fresh safe provider
        // result is sufficient; it need not be persisted as an account side effect.
        if (info?.available === true && info.nsfw !== true) return;
        if (catalogMaps && isKnownPublicSong && (await catalogMaps()).some(row => songKey(row) === songKey(ref)) &&
            !(await isKnownPublicSong({ ...ref, mapId: normalizeMapId(ref) }))) throw new ServiceError("forbidden_tier", "This public song is not available for play.");
      };
      const requireRecipeAccess = async (recipe) => {
        const premium = premiumRecipe(recipe);
        if (premium) {
          const who = principalFromClaims(await checkedIdentity(token));
          if (who?.tier !== "paid" && who?.tier !== "admin") throw new ServiceError("forbidden_tier", "Boxing and workout modifiers are part of AeroBeat Premium.");
        }
        return premium;
      };
      if (request.method === "GET" && (parts[1] === "maps" || parts[1] === "requests")) await requireRecipeAccess(recipeFromQuery(request.query ?? {}));

      // One public-song intake for picks and legacy requests, before any private
      // pick/usage access. Provider resolution, tombstones and queue limits remain
      // in pipeline.submit; no guest account or private upload fallback is created.
      if (request.method === "POST" && (parts[1] === "picks" || parts[1] === "requests") && !parts[2]) {
        const body = /** @type {any} */ (request.body);
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new ServiceError("invalid_request", "body must be a JSON object");
        const ref = { provider: String(body.provider ?? "beatsaver"), mapId: String(body.mapId ?? "") };
        if (!ref.mapId) throw new ServiceError("invalid_request", "mapId is required");
        const premium = await requireRecipeAccess(body.recipe);
        if (publicRef(ref)) {
          await checkPublicEligibility(ref);
          // Ordinary Flow has normal priority for every tier, cached or uncached.
          const who = token ? principalFromClaims(await checkedIdentity(token)) : null;
          if (body.via === 'radio' && !(await isServed(songKey(ref), who?.subject ?? null, 'radio', who?.tier))) {
            throw new ServiceError('invalid_request', 'Song is not on the current radio schedule');
          }
          const priority = premium ? (who?.tier === "admin" ? 3 : 2) : 1;
          const submitted = await pipeline.submit(ref, body.recipe ?? {}, { priority });
          // Preserve authenticated Library history, not a song-admission quota.
          // Anonymous selection never reads or writes account picks.
          if (who && picks) await picks.add(who.subject, songKey(ref), ["daily", "playlist", "recommended", "radio"].includes(body.via) ? body.via : "pick");
          if (submitted.state === "done") return { status: 200, body: { state: "done", counted: false, chartKey: submitted.record.chartKey, packageSha256: submitted.record.packageSha256, stars: submitted.record.stars, ...selectedResult(submitted.record) } };
          if (onQueued && submitted.state === "queued") await onQueued().catch(() => {});
          return { status: 202, headers: { location: pollLocation(submitted.jobId, body.recipe) }, body: { state: submitted.state, counted: false, jobId: submitted.jobId, chartKey: submitted.chartKey, ...(await queueFields({ ...submitted, wait: false })) } };
        }
        if (ref.provider !== "upload") throw new ServiceError("invalid_request", "unsupported public song reference");
      }

      if (activity && parts.length === 4 && parts.slice(0, 3).join("/") === "v1/leaderboards/playlists" && request.method === "GET") {
        if (request.query?.audience !== "personal") throw new ServiceError("invalid_request", "invalid playlist audience");
        const me = await checkedIdentity(token);
        if (!me?.subject || me.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        let id;
        try { id = canonicalSongKey(decodeURIComponent(parts[3])); } catch { throw new ServiceError("invalid_request", "invalid playlist ID"); }
        let mine = null, last = null;
        const standalone = isSongWorkout(id), scores = new Map(), completions = new Set();
        for (const event of await activity.recent(me.subject, "0")) {
          if (event.kind !== "playlist_play" || canonicalSongKey(event.playlist) !== id || event.completed !== true || event.partial !== false) continue;
          if (standalone && event.context && event.context !== 'workout') continue;
          // enm7: this playlist's own Preview line counts a combined finish once (its id is
          // combined:<playlist>, one per playlist); athlete stats and achievements still exclude it.
          completions.add(event.completionId || event);
          const points = event.score?.points;
          if (typeof points !== "number" || !Number.isFinite(points) || points < 0) continue;
          keepEarliest(scores, standalone ? event.completionId : undefined, { points, at: event.at, event });
        }
        for (const { points, at, event } of scores.values()) {
          if (!mine || points > mine.points || (points === mine.points && at < mine.achievedAt)) {
            const { grade, accuracy, feverKept } = event.score;
            mine = { points, achievedAt: at,
              ...(grade !== undefined ? { grade } : {}),
              ...(event.finishAccuracy === true ? { accuracy } : {}),
              ...(feverKept !== undefined ? { feverKept } : {}) };
          }
          if (!last || at > last.achievedAt) last = { points, achievedAt: at };
        }
        return { status: 200, headers: { "cache-control": "private, no-store" }, body: { mine, last, completionCount: completions.size } };
      }
      if (leaderboard && parts.length === 4 && parts.slice(0, 3).join("/") === "v1/leaderboards/songs" && request.method === "GET") {
        const audience = request.query?.audience;
        if (!["global", "personal", "friends"].includes(audience)) throw new ServiceError("invalid_request", "invalid song audience");
        const me = token ? await checkedIdentity(token) : null;
        if (audience !== "global" && (!me?.subject || me.subject === "admin-token")) throw new ServiceError("unauthenticated", "not signed in");
        let id;
        try { id = decodeURIComponent(parts[3]); } catch { throw new ServiceError("invalid_request", "invalid song ID"); }
        const board = await leaderboard.song(id, audience, me?.subject);
        const provider = request.query?.provider;
        let body = board;
        if (audience === 'personal' && activity?.recent && ['beatsaver', 'upload', 'aerobeat'].includes(provider)) {
          const key = canonicalSongKey(`${provider}:${id}`);
          const events = await activity.recent(me.subject, '0').catch(() => null);
          if (events) {
            const completions = new Set();
            for (const event of events) {
              if (event.kind === 'song_play' && canonicalSongKey(event.song) === key && event.completed === true && event.partial !== true) {
                completions.add(event.completionId || event);
              }
            }
            body = { ...board, completionCount: completions.size };
          }
        }
        return { status: 200, headers: { "cache-control": "private, no-store" }, body };
      }
      if (leaderboard && parts.length === 3 && parts[1] === "leaderboards" && request.method === "GET") {
        return { status: 200, headers: { "cache-control": "no-store" }, body: await leaderboard.top(parts[2], request.query) };
      }
      if (leaderboard && parts.length === 3 && parts[1] === "me" && parts[2] === "leaderboard" && ["GET", "PUT"].includes(request.method)) {
        const me = await checkedIdentity(token);
        if (!me?.subject || me.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        return { status: 200, headers: { "cache-control": "private, no-store" },
          body: await leaderboard.preference(me.subject, request.method === "PUT" ? request.body ?? null : undefined) };
      }

      if (accountDataRequest) {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "sign in to manage your account data");
        if (!accountData) throw new ServiceError("provider_unavailable", "Account data service is unavailable");
        try {
          const body = request.method === "GET" ? await accountData.export(principal.subject) : await accountData.remove(principal.subject);
          return { status: 200, headers: { "cache-control": "private, no-store" }, body };
        } catch (error) {
          if (request.method === "DELETE" && error?.details?.deletionPending === true) {
            return { status: 202, headers: { "cache-control": "private, no-store" }, body: { deleted: false, deletionPending: true } };
          }
          throw error;
        }
      }

      // Private video controls always use current account identity; device IDs are not credentials.
      if (parts[0] === "v1" && parts[1] === "workout-recordings") {
        const me = await checkedIdentity(token);
        if (!me || me.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        if (!recordings) throw new ServiceError("compute_unavailable", "Workout recording storage is not configured");
        if (friends) {
          const profile = await friends.get(me.subject);
          if (!profile?.ageBand) throw new ServiceError("age_required", "age is required first");
          if (profile.ageBand === "under13") throw new ServiceError("forbidden_tier", "Account is not eligible");
        }
        const a = me.subject, tier = tiers?.getTier ? (await tiers.getTier(a)) ?? "free" : me.tier;
        const m = request.method, b = request.body, id = parts[3], d = parts[5];
        let body;
        if (parts.length === 2 && m === "GET") body = await recordings.list(a);
        else if (parts.length === 3 && parts[2] === "sessions" && m === "POST") body = await recordings.create(a, tier, b);
        else if (parts[2] === "sessions" && id) {
          if (parts.length === 5 && parts[4] === "devices" && m === "POST") body = await recordings.register(a, tier, id, b);
          else if (parts.length === 5 && parts[4] === "start" && m === "POST") body = await recordings.start(a, tier, id, b);
          else if (parts.length === 5 && parts[4] === "end" && m === "POST") body = await recordings.end(a, id, b);
          else if (parts[4] === "devices" && d) {
            if (parts.length === 6 && m === "DELETE") body = await recordings.removeDevice(a, id, d);
            else if (parts.length === 7 && parts[6] === "heartbeat" && m === "POST") body = await recordings.heartbeat(a, id, d, b);
            else if (parts.length === 7 && parts[6] === "chunks" && m === "POST") body = await recordings.declare(a, id, d, b);
            else if (parts.length === 7 && parts[6] === "finalize" && m === "POST") body = await recordings.finalize(a, id, d, b);
          }
        } else if (parts.length === 3 && m === "GET") body = await recordings.get(a, parts[2]);
        else if (parts.length === 3 && m === "DELETE") body = await recordings.delete(a, parts[2]);
        else if (parts.length === 4 && parts[3] === "playback" && m === "GET") body = await recordings.playback(a, parts[2], request.query?.view);
        if (body === undefined) throw new ServiceError("provider_not_found", "Recording route not found");
        return { status: 200, body, headers: { "cache-control": "no-store" } };
      }

      // GET /v1/me  — the signed-in athlete (id, email, tier)
      if (request.method === "GET" && parts[1] === "me" && !parts[2]) {
        const me = /** @type {any} */ (await checkedIdentity(token));
        if (!me) throw new ServiceError("unauthenticated", "not signed in");
        const roles = me.roles ?? [];
        // devMode: the game shows its dev settings (hidden stats) for admin and dev accounts.
        const { profileIconId, avatar, ...otherPrefs } = me.prefs ?? {};
        const prefs = { ...otherPrefs, ...publicAppearance(me) };
        // capture: recording is on for every signed-in athlete unless they opted out (Derrick, 2026-12-01).
        // ageRequired: the game shows the birth month/year step before anything else.
        const social = friends && me.subject !== "admin-token" ? await friends.get(me.subject) : null;
        const tz = request.query?.tz;
        const progress = achievements && me.subject !== "admin-token" && tz
          ? await achievements.progress(me.subject, tz).catch(() => null) : null;
        const events = progress && activity?.recent ? await activity.recent(me.subject, "0").catch(() => null) : null;
        const totals = lifetimeWorkoutTotals(events ?? []);
        if (events) {
          const { level, points } = lifetimeProgress(events);
          Object.assign(progress, { level, points });
        }
        return { status: 200, headers: { "cache-control": "private, no-store" }, body: { ...(progress ? { progress: { ...progress, ...totals, goalDays: validGoalDays(prefs.goalDays) ? prefs.goalDays : null } } : {}), athleteId: me.subject, tier: me.tier, roles, devMode: roles.includes("admin") || roles.includes("dev"), prefs, capture: me.subject !== "admin-token" && prefs.captureOptOut !== true, birthday: social?.birthday ? { month: social.birthday.month, day: social.birthday.day } : null, weight: social?.weight ? { kg: social.weight.kg, unit: social.weight.unit } : null, ...(me.email ? { email: me.email } : {}),
          ...(friends && me.subject !== "admin-token" ? { ageRequired: !social?.ageBand, friends: social?.ageBand ? friends.view(social) : null } : {}) } };
      }

      // Public read-only legal locator; domain projects only released metadata and rate-limits.
      if (parts[0] === "v1" && parts[1] === "dmca" && parts[2] === "playlists" && dmca) {
        if (parts.length !== 4 || request.method !== "GET") throw new ServiceError("provider_not_found", "No public playlist mutation route");
        try { return { status: 200, body: await dmca.locatePlaylist(decodeURIComponent(parts[3])) }; }
        catch (e) { throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
      }

      // Public legal notice intake only. Admin reads/review/actions stay protected.
      if (parts[0] === "v1" && parts[1] === "dmca" && parts[2] === "notices" && dmca) {
        if (parts.length !== 3 || request.method !== "POST") throw new ServiceError("provider_not_found", "No public notice read or action route");
        try { return { status: 201, body: await dmca.receivePublic(request.body) }; }
        catch (e) { throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
      }

      // POST /v1/billing/webhook   — Stripe (signature-verified, no athlete token)
      // POST /v1/billing/checkout  — signed-in athlete -> Stripe payment page URL
      // POST /v1/billing/portal    — signed-in athlete -> Stripe manage-billing URL
      // GET  /v1/billing/status    — signed-in athlete -> own {status, currentPeriodEnd, cancelAtPeriodEnd}
      if (parts[1] === "billing" && parts[2] === "status" && parts.length === 3 && request.method === "GET") {
        if (!billing?.status) throw new ServiceError("invalid_request", "payments are not enabled");
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "sign in to see your subscription");
        return { status: 200, headers: { "cache-control": "private, no-store" }, body: await billing.status({ subject: principal.subject }) };
      }
      if (parts[1] === "billing" && request.method === "POST") {
        if (!billing || !tiers) throw new ServiceError("invalid_request", "payments are not enabled");
        if (parts[2] === "webhook") {
          const change = billing.webhook(/** @type {any} */ (request.body), request.headers?.["stripe-signature"]);
          if (change) {
            // Never let a payment event demote an admin.
            const current = tiers.getTier ? await tiers.getTier(change.subject) : undefined;
            // null = the athlete deleted their account; acknowledge so Stripe stops retrying.
            // A null tier (subscription created) records facts without changing access.
            if (current !== null && current !== "admin" && change.tier) await tiers.setTier(change.subject, change.tier);
            if (current !== null && change.subscription && billing.recordSubscription) await billing.recordSubscription(change.subject, change.subscription);
          }
          return { status: 200, body: { received: true } };
        }
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal) throw new ServiceError("unauthenticated", "sign in to subscribe");
        const claims = /** @type {any} */ (await checkedIdentity(token));
        // Optional {returnPath}: a same-site path to come back to (the game). The billing
        // provider allowlists it and falls back to the site root; it never names a host.
        const returnPath = typeof (/** @type {any} */ (request.body))?.returnPath === "string" ? /** @type {any} */ (request.body).returnPath : undefined;
        if (parts[2] === "checkout") {
          const trialDays = referrals ? await referrals.trialDays(principal.subject).catch(() => 0) : 0;
          return { status: 200, body: { ...(await billing.checkout({ subject: principal.subject, email: claims?.email, trialDays, returnPath })), ...(trialDays ? { trialDays } : {}) } };
        }
        if (parts[2] === "portal") return { status: 200, body: await billing.portal({ subject: principal.subject, returnPath }) };
        throw new ServiceError("invalid_request", `no billing route for ${request.path}`);
      }

      // DELETE /v1/admin/maps/:provider/:mapId          — takedown (tombstone)
      // POST   /v1/admin/maps/:provider/:mapId/restore  — lift the tombstone
      if (parts[1] === "admin") {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal) throw new ServiceError("unauthenticated", "admin actions need a signed-in admin");
        if (principal.tier !== "admin") throw new ServiceError("forbidden_tier", "admin actions need an admin account");
        // Curation: POST /v1/admin/playlists (save draft), POST /v1/admin/playlists/:id/status
        // {to, reason?, evidence?, date?}, GET /v1/admin/playlists, GET /v1/admin/calendar
        if (parts[2] === "playlists" && playlists) {
          const by = String(request.headers?.["x-aerobeat-actor"] ?? "admin");
          if (request.method === "GET" && !parts[3]) return { status: 200, body: { playlists: await playlists.store.all() } };
          if (request.method === "POST" && !parts[3]) { await playlists.createDraft(/** @type {any} */ (request.body), by); return { status: 200, body: await playlists.get(/** @type {any} */ (request.body).id) }; }
          if (request.method === "PATCH" && parts[0] === "v1" && parts.length === 7 && parts[4] === "songs") {
            const ref = { provider: parts[5], mapId: parts[6] };
            try { return { status: 200, body: await playlists.editSongMetadata(parts[3], ref, request.body, by) }; }
            catch (e) { throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
          }
          // Exact title-only metadata update; never a draft replacement or status transition.
          if (request.method === "PATCH" && parts[0] === "v1" && parts.length === 4) {
            try { return { status: 200, body: await playlists.renameTitle(parts[3], request.body, by) }; }
            catch (e) { throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
          }
          if (request.method === "PUT" && parts[0] === "v1" && parts.length === 5 && parts[4] === "celebration") {
            try { return { status: 200, body: await playlists.setCelebration(parts[3], request.body, by) }; }
            catch (e) { throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
          }
          if (request.method === "PUT" && parts[0] === "v1" && parts.length === 5 && parts[4] === "revision") {
            return { status: 200, body: await playlists.setRevision(parts[3], request.body, by) };
          }
          if (request.method === "POST" && parts[0] === "v1" && parts.length === 5 && parts[4] === "move") {
            return { status: 200, body: await playlists.moveDate(parts[3], request.body, by) };
          }
          if (request.method === "PUT" && parts[4] === "theme-notes") {
            try { return { status: 200, body: await playlists.setThemeNotes(parts[3], request.body, by) }; }
            catch (e) { throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
          }
          if (request.method === "POST" && parts[4] === "check") {
            const p = await playlists.get(parts[3]);
            if (!p) throw new ServiceError("provider_not_found", "no such playlist");
            const recentSongs = await playlists.recentSongsForCheck(p);
            const report = await checkPlaylist({
              playlist: p, settings: settings ? await settings.all() : {}, recentSongs,
              lookupChart: async (s) => { const r = await pipeline.lookup(s, {}); if (!r.hit) return { hit: false }; const bytes = await pipeline.fetchPackage(r.record); return { hit: true, difficulties: r.record.difficulties, bundle: bytes ? JSON.parse(new TextDecoder().decode(bytes)) : undefined }; },
              songInfo: async (k) => (fetchSongInfo ? fetchSongInfo(k) : null),
            });
            await playlists.saveCheck(p.id, report, by);
            return { status: 200, body: report };
          }
          if (request.method === "POST" && parts[4] === "status") {
            const b = /** @type {any} */ (request.body) ?? {};
            try { return { status: 200, body: await playlists.transition(parts[3], b.to, { by, reason: b.reason, evidence: b.evidence, date: b.date }) }; }
            catch (e) { throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
          }
        }
        if (parts[2] === "stats" && activity && request.method === "GET") {
          const ev = await realActivity(30);
          const by = (/** @type {string} */ k) => Object.entries(ev.reduce((/** @type {Record<string, number>} */ m, /** @type {any} */ e) => { if (e[k]) m[e[k]] = (m[e[k]] ?? 0) + 1; return m; }, {}));
          return { status: 200, body: { window: "30d", events: ev.length, athletes: new Set(ev.map((/** @type {any} */ e) => e.athleteId)).size, byKind: Object.fromEntries(by("kind")), byMode: Object.fromEntries(by("mode")), byInput: Object.fromEntries(by("input")), top: (await popularRows()).slice(0, 10) } };
        }
        if (parts[2] === "calendar" && playlists && request.method === "GET") {
          return { status: 200, body: { today: await playlists.today(), bufferDays: await playlists.bufferDays() } };
        }
        // POST /v1/admin/requests/:jobId/reset-restarts {reason}: let players retry a job again
        if (parts[2] === "requests" && parts[4] === "reset-restarts" && parts.length === 5 && request.method === "POST") {
          const reason = /** @type {any} */ (request.body)?.reason;
          if (typeof reason !== "string" || !reason.trim()) throw new ServiceError("invalid_request", "a reason is required");
          const reset = await pipeline.resetRestarts(parts[3]);
          if (!reset) throw new ServiceError("provider_not_found", "no such request");
          console.log(JSON.stringify({ restartsReset: reset.jobId, by: principal.subject, reason: reason.trim().slice(0, 200) }));
          return { status: 200, body: reset };
        }
        // GET/PUT /v1/admin/settings  — server-side knobs (no code change needed)
        if (parts[2] === "settings" && settings) {
          if (request.method === "GET") return { status: 200, body: await settings.all() };
          if (request.method === "PUT") {
            const body = /** @type {any} */ (request.body) ?? {};
            if (typeof body.reason !== "string" || !body.reason.trim()) throw new ServiceError("invalid_request", "a reason is required");
            if (!body.changes || typeof body.changes !== "object") throw new ServiceError("invalid_request", "changes must be an object");
            if (Object.hasOwn(body.changes, "notify.opsNightly.email.enabled") && typeof body.changes["notify.opsNightly.email.enabled"] !== "boolean") throw new ServiceError("invalid_request", "notify.opsNightly.email.enabled must be true or false");
            await settings.set(body.changes);
            return { status: 200, body: await settings.all() };
          }
        }
        // Referrals: POST /v1/admin/referrals/run (nightly job, also on a schedule), POST /v1/admin/referrals/:invitee/void {reason}
        // enm7 catch-up: POST /v1/admin/enm7-catchup {write?: boolean, athletes?: string[] (hashes)}. Plans the combined
        // finishes earned by plays of released playlists in the last 30 days (scripts/enm7-catchup.js plan()). Dry run by
        // default: counts per hashed athlete, nothing written. write: true saves them through the same path as a song POST
        // (activity, playlist boards, Friends); `athletes` limits the write to those hashes.
        if (parts[2] === "enm7-catchup" && request.method === "POST" && activity?.since && playlists) {
          const body = /** @type {any} */ (request.body) ?? {};
          const today = await playlists.today();
          const from = new Date(Date.parse(`${today}T00:00:00Z`) - 31 * 86_400_000).toISOString();
          const down = [];
          // Takedowns only for songs of playlists the plan can use (released, last 30 days).
          const all = (await playlists.store.all()).filter((/** @type {any} */ p) => p.status === "scheduled" && p.date && p.date <= today && p.date >= from.slice(0, 10));
          for (const p of all) for (const s of p.songs ?? []) if (await pipeline?.isTakenDown?.(s)) down.push(s);
          const events = (await activity.since(from)).filter((/** @type {any} */ e) => e.athleteId !== "admin-token");
          const { released, rows } = planCatchup({ events, playlists: all, today, takedowns: down });
          const hash = (/** @type {string} */ id) => createHash("sha256").update(id).digest("hex").slice(0, 10);
          const only = Array.isArray(body.athletes) ? new Set(body.athletes.map(String)) : null;
          const out = [];
          for (const row of rows) {
            const h = hash(row.athleteId);
            let written = 0;
            if (body.write === true && (!only || only.has(h))) {
              for (const w of row.writes) {
                const events = await activity.recent(row.athleteId, "0");
                const p = await releasedCatalog(w.playlist);
                if (!p) continue; // no longer released
                const fresh = await buildCombined(p, w.playlist, events);
                if (!fresh) continue; // already saved, or no longer earned
                const prev = events.filter((x) => isCombined(x) && x.playlist === w.playlist);
                if (prev.length) await dropCombined(row.athleteId, prev, events);
                await saveCombined(row.athleteId, fresh, events.some((x) => x.testAccount === true));
                written++;
              }
            }
            out.push({ athlete: h, combined: row.writes.length, grades: row.writes.map((w) => w.event.score.grade ?? null), global: row.writes.filter((w) => w.leaderboard).length, unprovableS: row.unproven, written });
          }
          return { status: 200, headers: { "cache-control": "no-store" }, body: { dryRun: body.write !== true, released, athletes: out.filter((r) => r.combined).length, combined: out.reduce((n, r) => n + r.combined, 0), unprovableS: out.reduce((n, r) => n + r.unprovableS, 0), written: out.reduce((n, r) => n + r.written, 0), rows: out } };
        }
        if (referrals && parts[2] === "referrals" && request.method === "POST") {
          if (parts[3] === "run") return { status: 200, body: await referrals.run() };
          const body = /** @type {any} */ (request.body) ?? {};
          if (typeof body.reason !== "string" || !body.reason.trim()) throw new ServiceError("invalid_request", "a reason is required");
          if (parts[4] === "void") { try { return { status: 200, body: await referrals.void(decodeURIComponent(parts[3]), body.reason.trim()) }; } catch (e) { throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); } }
        }
        // Friends moderation: GET /v1/admin/reports, POST /v1/admin/reports/:id {status},
        // POST /v1/admin/athletes/:subject/handle-reset {reason}, DELETE /v1/admin/athletes/:subject/social {reason}
        if (graph && friends && (parts[2] === "reports" || (parts[2] === "athletes" && (parts[4] === "handle-reset" || parts[4] === "social")))) {
          const body = /** @type {any} */ (request.body) ?? {};
          try {
            if (parts[2] === "reports" && request.method === "GET") return { status: 200, body: { reports: await graph.reports() } };
            if (parts[2] === "reports" && request.method === "POST" && parts[3]) {
              // Finality and explicit punitive decisions are validated by the report domain.
              return { status: 200, body: await graph.closeReport(decodeURIComponent(parts[3]), body, principal.subject, (a, snapshot) => friends.resetReportedHandle(a, snapshot)) };
            }
            if (typeof body.reason !== "string" || !body.reason.trim()) throw new ServiceError("invalid_request", "a reason is required");
            if (parts[4] === "handle-reset" && request.method === "POST") return { status: 200, body: await friends.resetHandle(decodeURIComponent(parts[3])) };
            if (parts[4] === "social" && request.method === "DELETE") { const id = decodeURIComponent(parts[3]); await forgetSocial(id); return { status: 200, body: { forgotten: id } }; }
          } catch (e) { if (e instanceof ServiceError) throw e; throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
          throw new ServiceError("invalid_request", `no admin friends route for ${request.method} ${request.path}`);
        }
        // POST /v1/admin/athletes/:subject/roles  {roles: ("admin"|"dev")[], reason}
        if (request.method === "POST" && parts[2] === "athletes" && parts[3] && parts[4] === "roles") {
          if (!tiers?.setRoles) throw new ServiceError("invalid_request", "roles are not enabled");
          const body = /** @type {any} */ (request.body) ?? {};
          if (!Array.isArray(body.roles) || body.roles.some((r) => !["admin", "dev"].includes(r))) throw new ServiceError("invalid_request", "roles must be a list of admin, dev");
          if (typeof body.reason !== "string" || !body.reason.trim()) throw new ServiceError("invalid_request", "a reason is required");
          try { await tiers.setRoles(decodeURIComponent(parts[3]), [...new Set(body.roles)]); } catch (e) { throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
          return { status: 200, body: { subject: decodeURIComponent(parts[3]), roles: body.roles, by: principal.subject, reason: body.reason.trim() } };
        }
        // POST /v1/admin/athletes/:subject/tier  {tier, reason}
        if (request.method === "POST" && parts[2] === "athletes" && parts[3] && parts[4] === "tier") {
          if (!tiers) throw new ServiceError("invalid_request", "tier changes are not enabled");
          const body = /** @type {any} */ (request.body) ?? {};
          if (!["free", "paid", "admin"].includes(body.tier)) throw new ServiceError("invalid_request", "tier must be free, paid or admin");
          if (typeof body.reason !== "string" || !body.reason.trim()) throw new ServiceError("invalid_request", "a reason is required");
          await tiers.setTier(decodeURIComponent(parts[3]), body.tier);
          return { status: 200, body: { subject: decodeURIComponent(parts[3]), tier: body.tier, by: principal.subject, reason: body.reason.trim(), effective: "next request" } };
        }
        // DMCA (plan .plans/2026-12-02-dmca-tombstone.md):
        //   POST /v1/admin/dmca/notices {claimant:{name,contact?}, work?, urls?, items:[{kind:"song",key}|{kind:"playlist",id}], id?}
        //   GET  /v1/admin/dmca/notices[/:id]   GET /v1/admin/dmca/notices/:id/plan (dry run)
        //   POST /v1/admin/dmca/notices/:id/{action|reject|counter|lawsuit|restore}   DELETE /v1/admin/dmca/notices/:id (rehearsal cleanup)
        //   POST /v1/admin/dmca/plan {notice body} (dry run, writes nothing)   POST /v1/admin/dmca/run (nightly restore job)   GET /v1/admin/dmca/strikes/:athlete
        if (parts[2] === "dmca" && dmca) {
          // Legal review audit always names the authenticated reviewer, not a spoofable header.
          const by = principal.subject;
          const b = /** @type {any} */ (request.body) ?? {};
          const id = parts[4] ? decodeURIComponent(parts[4]) : "";
          try {
            if (parts[3] === "review-queue" && parts.length === 4 && request.method === "GET") return { status: 200, body: summarizeReviewQueue(await dmca.list()) };
            if (parts[3] === "notices") {
              if (request.method === "POST" && !id) return { status: 200, body: await dmca.receive(b, by) };
              if (request.method === "GET" && !id) return { status: 200, body: { notices: await dmca.list() } };
              if (request.method === "PATCH" && id && !parts[5]) return { status: 200, body: await dmca.resolveItems(id, b.items, by) };
              if (request.method === "GET" && !parts[5]) { const n = await dmca.get(id); if (!n) throw new ServiceError("provider_not_found", "no such notice"); return { status: 200, body: n }; }
              if (request.method === "DELETE" && !parts[5]) return { status: 200, body: await dmca.purge(id) };
              if (request.method === "GET" && parts[5] === "plan") return { status: 200, body: await dmca.plan(id) };
              if (request.method === "POST" && parts[5] === "action") return { status: 200, body: await dmca.action(id, by) };
              if (request.method === "POST" && parts[5] === "reject") return { status: 200, body: await dmca.reject(id, by, String(b.reason ?? "").trim()) };
              if (request.method === "POST" && parts[5] === "counter") return { status: 200, body: await dmca.counter(id, b, by) };
              if (request.method === "POST" && parts[5] === "lawsuit") return { status: 200, body: await dmca.lawsuit(id, b, by) };
              // A distinct exact route is safe against old/mixed domain versions:
              // no selector body, fallback to the global runner, or extra path segments.
              if (parts[5] === "restore") {
                if (parts[0] !== "v1" || parts.length !== 6 || request.method !== "POST" || typeof dmca.restoreNotice !== "function") throw new ServiceError("provider_not_found", "no such per-notice put-back route");
                return { status: 200, body: await dmca.restoreNotice(id, by) };
              }
            }
            if (parts[3] === "plan" && request.method === "POST") return { status: 200, body: await dmca.planBody(b) };
            if (parts[3] === "run" && request.method === "POST") return { status: 200, body: await dmca.run(by) };
            if (parts[3] === "strikes" && parts[4] && parts.length === 5 && request.method === "POST") return { status: 200, body: await dmca.reviewStrike(id, b, by) };
            if (parts[3] === "accounts" && parts[4] && parts.length === 5 && request.method === "POST") return { status: 200, body: await dmca.reviewAccount(id, b, by) };
            if (parts[3] === "accounts" && parts[4] && parts.length === 5 && request.method === "GET") return { status: 200, body: await dmca.accountStatus(id) };
            if (parts[3] === "strikes" && parts[4] && request.method === "GET") { const a = decodeURIComponent(parts[4]); return { status: 200, body: { ...(await dmca.uploadsAllowed(a)), items: await dmca.strikes(a) } }; }
          } catch (e) { if (e instanceof ServiceError) throw e; throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
          throw new ServiceError("invalid_request", `no admin dmca route for ${request.method} ${request.path}`);
        }
        const ref = parts[2] === "maps" && parts[3] && parts[4] ? { provider: parts[3], mapId: parts[4] } : null;
        const reason = /** @type {any} */ (request.body)?.reason;
        if (!ref) throw new ServiceError("invalid_request", "malformed admin path");
        if (typeof reason !== "string" || reason.trim().length === 0) {
          throw new ServiceError("invalid_request", "a reason is required for every takedown and restore");
        }
        const by = { actor: principal.subject, reason: reason.trim() };
        if (request.method === "DELETE" && parts.length === 5) {
          return { status: 200, body: { takenDown: true, ...ref, ...(await pipeline.takedown(ref, by)) } };
        }
        if (request.method === "POST" && parts[5] === "restore") {
          return { status: 200, body: { ...ref, ...(await pipeline.restore(ref, by)) } };
        }
        throw new ServiceError("invalid_request", `no admin route for ${request.method} ${request.path}`);
      }

      // GET /v1/maps/:provider/:mapId  — cache lookup
      if (request.method === "GET" && parts[1] === "maps" && parts[4] !== "package" && parts[4] !== "audio") {
        const ref = parseMapPath(parts);
        if (!ref) throw new ServiceError("invalid_request", "malformed map path");

        const recipe = recipeFromQuery(request.query ?? {});
        const result = await pipeline.lookup(ref, recipe, readOnly ? { readOnly } : undefined);
        if (!result.hit) {
          // A cache miss is not an error for a reader; the caller may then POST a
          // generation request. 404 with a cache indicator keeps that clear.
          return { status: 404, body: { cache: "miss", provider: ref.provider, mapId: ref.mapId } };
        }
        return {
          status: 200,
          body: {
            cache: "hit",
            chartKey: result.record.chartKey,
            provider: ref.provider,
            mapId: ref.mapId,
            stars: result.record.stars,
            modes: result.record.modes,
            bsgenVersion: result.record.bsgenVersion,
            packageSha256: result.record.packageSha256,
            createdAt: result.record.createdAt,
            ...(readOnly && !recipe.musicalVariants ? await verifiedCoverMetadata(result.record) : {}),
            ...selectedResult(result.record),
          },
        };
      }

      // POST /v1/uploads  — stage athlete audio; returns the mapId for /v1/requests
      if (request.method === "POST" && parts[1] === "uploads") {
        if (!uploads) throw new ServiceError("invalid_request", "uploads are not enabled");
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal) throw new ServiceError("unauthenticated", "sign in to upload a song");
        if (!(request.body instanceof Uint8Array)) throw new ServiceError("invalid_request", "upload body must be the raw audio bytes");
        // Confirmed-strike upload guard remains; reviewed service termination is checked above.
        if (dmca && principal.tier !== "admin" && !(await dmca.uploadsAllowed(principal.subject)).allowed) throw new ServiceError("forbidden_tier", "Uploads are turned off for this account after repeated copyright notices.");
        if (dmca && await pipeline.isTakenDown?.({ provider: "upload", mapId: createHash("sha256").update(request.body).digest("hex") })) throw new ServiceError("taken_down", "This file was removed after a copyright notice and can't be uploaded again.");
        const q = request.query ?? {};
        const staged = await uploads.stage(request.body, { title: q.title, artist: q.artist });
        return { status: 201, body: { provider: "upload", ...staged } };
      }

      // GET /v1/maps/:provider/:mapId/audio  — server-delivered audio (YouTube), ≤24 h
      if (request.method === "GET" && parts[1] === "maps" && parts[4] === "audio") {
        const ref = parseMapPath(parts);
        if (!ref) throw new ServiceError("invalid_request", "malformed map path");
        // My Music: the athlete's own stored copy (or a sharing friend's), as a short-lived URL.
        if (ref.provider === "upload" && music) {
          const who = principalFromClaims(await checkedIdentity(token));
          if (!who) throw new ServiceError("unauthenticated", "Sign in to get this song's audio.");
          let url;
          try { url = await music.audioUrl(who.subject, String(ref.mapId).toLowerCase()); } catch (e) { throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
          if (request.query?.as === "url") return { status: 200, body: { url, expiresIn: 3600 } };
          return { status: 302, body: null, headers: { location: url, "cache-control": "no-store" } };
        }
        await checkPublicEligibility(ref);
        if (ref.provider === "beatsaver") throw new ServiceError("audio_unavailable", "BeatSaver audio is not hosted here; fetch the verified source from BeatSaver using the package audio manifest");
        const result = await pipeline.lookup(ref, recipeFromQuery(request.query ?? {}));
        if (!result.hit) throw new ServiceError("provider_not_found", "no charts are cached for this map");
        if (picks && !publicRef(ref)) {
          const who = principalFromClaims(await checkedIdentity(token));
          if (!who) throw new ServiceError("unauthenticated", "Sign in to get this song's audio.");
          if (who.tier !== "admin" && !(await picks.has(who.subject, songKey(ref)))) throw new ServiceError("forbidden_tier", "Only the athlete who requested this song can download its audio.");
        }
        const bytes = await pipeline.fetchDeliveredAudio(result.record);
        if (!bytes) {
          throw new ServiceError("audio_unavailable", "the service does not hold audio for this map (fetch it from the source, or it has expired)");
        }
        return { status: 200, body: bytes, headers: { "content-type": "application/octet-stream", "x-aerobeat-expires": String(result.record.audioExpiresAt) } };
      }

      // GET /v1/maps/:provider/:mapId/package  — the artifact itself
      if (request.method === "GET" && parts[1] === "maps" && parts[4] === "package") {
        const ref = parseMapPath(parts);
        if (!ref) throw new ServiceError("invalid_request", "malformed map path");
        if (ref.provider === 'beatsaver' && Object.hasOwn(request.query ?? {}, 'originalDifficulty')) {
          throw new ServiceError('invalid_request', 'originalDifficulty is no longer supported. Use charts=beatsaver&difficulty=2-5 (choose one level).');
        }
        const recipe = recipeFromQuery(request.query ?? {});
        if (request.query?.charts === 'beatsaver') {
          if (ref.provider !== 'beatsaver' || !publicRef(ref) || !/^[2-5]$/.test(request.query.difficulty)) {
            throw new ServiceError('invalid_request', 'Expected BeatSaver difficulty 2–5');
          }
          const mapId = normalizeMapId(ref);
          const bytes = await pipeline.storedOriginalPackage(mapId, Number(request.query.difficulty));
          if (!bytes) throw new ServiceError('provider_not_found', 'No stored BeatSaver chart at this difficulty');
          await checkPublicEligibility(ref, { provider: 'beatsaver', mapId });
          return { status: 200, body: bytes, headers: {
            'content-type': 'application/json', 'x-aerobeat-sha256': createHash('sha256').update(bytes).digest('hex')
          } };
        }
        const result = await pipeline.lookup(ref, recipe, readOnly ? { readOnly } : undefined);
        await checkPublicEligibility(ref, result.record ?? {});
        if (!result.hit) {
          throw new ServiceError("provider_not_found", "no package is cached for this map");
        }
        if (picks && !publicRef(ref)) {
          const who = principalFromClaims(await checkedIdentity(token));
          const song = songKey(ref);
          const ok = who?.tier === "admin" || (who && await picks.has(who.subject, song)) || await isServed(song, who?.subject ?? null, "any", who?.tier)
            || (music && who && await music.sharedHas(who.subject, song))
            || (ref.provider === "beatsaver" && isKnownPublicSong && pipeline.isTakenDown
              && !(await pipeline.isTakenDown({ provider: "beatsaver", mapId: normalizeMapId(ref) }))
              && await isKnownPublicSong({ provider: "beatsaver", mapId: normalizeMapId(ref) }));
          if (!ok) throw new ServiceError("forbidden_tier", "Pick this song first (POST /v1/picks), or play it from a playlist.");
        }
        const bytes = await pipeline.fetchPackage(result.record, readOnly ? { readOnly } : undefined);
        if (!bytes) throw new ServiceError("internal", "artifact record exists but its package is missing");
        return {
          status: 200,
          body: bytes,
          headers: {
            "content-type": "application/json",
            // Score metadata can change the response without changing stored chart bytes.
            "x-aerobeat-sha256": createHash('sha256').update(bytes).digest('hex'),
          },
        };
      }

      // POST /v1/picks  {provider, mapId, via?}  — an athlete chooses a song.
      // First picks count against the tier's daily cap (cached or not); replays and songs
      // served in the daily or recommended playlists are free. Queues generation if needed.
      if (request.method === "POST" && (parts[1] === "picks" || (parts[1] === "requests" && picks))) {
        if (!picks || !settings) throw new ServiceError("invalid_request", "picks are not enabled");
        const body = /** @type {any} */ (request.body) ?? {};
        const ref = { provider: String(body.provider ?? "beatsaver"), mapId: String(body.mapId ?? "") };
        if (!ref.mapId) throw new ServiceError("invalid_request", "mapId is required");
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal) throw new ServiceError("unauthenticated", "Sign in to pick songs. The daily playlist works without an account.");
        const song = songKey(ref);
        if (body.via === 'radio') throw new ServiceError('invalid_request', 'Radio requires a public BeatSaver song');
        const via = ["daily", "playlist", "recommended"].includes(body.via) ? body.via : "pick";
        selectedProfile(body.recipe); // Reject malformed selected DTO before charging a pick.
        const cfg = await settings.all();
        let counted = false;
        if (!(await picks.has(principal.subject, song))) {
          const free = via !== "pick" && await isServed(song, principal.subject, via, principal.tier);
          if (!free) {
            const cap = Number(cfg[`tiers.${principal.tier}.dailyNewSongs`] ?? 0);
            if (cap <= 0) throw new ServiceError("forbidden_tier", "Free accounts play the daily playlist. Upgrade to pick any song.");
            if ((await picks.countedToday(principal.subject)) >= cap) throw new ServiceError("quota_exhausted", `You have picked ${cap} new songs today. Songs you already picked, and playlist songs, still work.`);
          }
          if (ref.provider === "youtube") {
            const used = usage ? await usage.read(principal.subject) : { youtubeThisHour: 0 };
            const yt = admitYouTube(/** @type {any} */ (principal), used.youtubeThisHour);
            if (!yt.ok) throw new ServiceError(/** @type {any} */ (yt.code), yt.message);
          }
          await picks.add(principal.subject, song, free ? via : "pick");
          counted = !free;
          if (usage && ref.provider === "youtube") await usage.charge(principal.subject, { cold: 0, youtube: 1 });
        }
        const priority = principal.tier === "admin" ? 3 : principal.tier === "paid" ? 2 : 1;
        const submitted = await pipeline.submit(ref, body.recipe ?? {}, { priority });
        if (submitted.state === "done") {
          return { status: 200, body: { state: "done", counted, chartKey: submitted.record.chartKey, packageSha256: submitted.record.packageSha256, stars: submitted.record.stars, ...selectedResult(submitted.record) } };
        }
        if (onQueued && submitted.state === "queued") await onQueued().catch(() => {});
        return { status: 202, headers: { location: pollLocation(submitted.jobId, body.recipe) }, body: { state: submitted.state, counted, jobId: submitted.jobId, chartKey: submitted.chartKey, ...(await queueFields({ ...submitted, wait: false })) } };
      }

      // Account-owned readback only; awards enter through validated workout activity.
      if (request.method === "GET" && parts.join("/") === "v1/me/achievements" && achievements) {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        const events = activity?.recent ? await activity.recent(principal.subject, "0").catch(() => []) : [];
        const { earnedAt } = lifetimeProgress(events);
        return { status: 200, headers: { "cache-control": "private, no-store" }, body: await achievements.view(principal.subject, principal.tier, earnedAt) };
      }

      // POST /v1/activity  — record what the athlete did (song/playlist play; extensible)
      if (request.method === "POST" && (parts[1] === "activity" || parts[1] === "plays") && activity) {
        const me = /** @type {any} */ (await checkedIdentity(token));
        const principal = principalFromClaims(me);
        if (!principal) throw new ServiceError("unauthenticated", "not signed in");
        let e; try { e = normalizeEvent(request.body, principal.subject, now); } catch (err) { throw new ServiceError("invalid_request", /** @type {Error} */ (err).message); }
        if (e.context === 'radio') await checkRadioPlay(await radioFor(principal.tier), Date.parse(e.at), e);
        // A run the athlete removed from history stays removed: a late retry is accepted and credits nothing.
        for (const run of [e.completionId, e.runId]) if (run && await activity.isRunForgotten?.(principal.subject, run)) return { status: 201, body: { id: e.id } };
        if (isTestAccount(me)) e.testAccount = true;
        const fixed = e.difficulty?.mode === "fixed";
        if (fixed && me.tier !== "paid") throw new ServiceError("forbidden_tier", "Fixed difficulty is part of AeroBeat Premium.");
        // Country opt-out: the region is never stored for athletes who turned it off.
        if (me.prefs?.regionOptOut === true) delete /** @type {any} */ (e).region;
        let rating = fixed && ratings ? ratingView(await ratings.get(principal.subject)) : null;
        if (!fixed && ratings && e.kind === "song_play" && e.ratingKey && e.sections?.length) {
          const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
          const playSeconds30d = {};
          for (const x of await activity.recent(principal.subject, since)) if (x.difficulty?.mode !== "fixed" && x.ratingKey && x.durationSec) playSeconds30d[x.ratingKey] = (playSeconds30d[x.ratingKey] ?? 0) + x.durationSec;
          playSeconds30d[e.ratingKey] = (playSeconds30d[e.ratingKey] ?? 0) + (e.durationSec ?? 0);
          const out = applyPlay(await ratings.get(principal.subject), e, { now: Date.now(), playSeconds30d });
          /** @type {any} */ (e).rating = { before: out.before, after: out.after };
          await ratings.put(principal.subject, out.record);
          rating = ratingView(out.record);
        }
        await activity.add(e);
        if (e.loadFailed) return { status: 201, body: { id: e.id } };
        // Leaderboards are optional; malformed runs or storage failures cannot undo private activity.
        // Standalone summaries count for goals, but only the native song has a rankable score.
        if (leaderboard && e.context === 'radio') {
          await leaderboard.recordStation(e).catch(() => {});
        } else if (leaderboard && request.body?.leaderboard && !(e.kind === 'playlist_play' && isSongWorkout(e.playlist))) {
          await leaderboard.record(e, request.body).catch(() => {});
        }
        const achievementUpdate = achievements && principal.subject !== "admin-token" ? await achievements.onActivity(principal.subject, e, request.query?.tz) : null;
        // Friends: fold the play into the athlete's summary (a failure here never loses the play).
        if (friendActivity) await friendActivity.onActivity(e).catch(() => {});
        // enm7: a finished in-playlist song may complete the playlist across runs. Never fails the POST.
        if (e.kind === "song_play" && e.completed === true && e.partial !== true && e.playlist && (!e.context || e.context === "workout") && principal.subject !== "admin-token") {
          try {
            const p = await releasedCatalog(e.playlist);
            if (p) {
              // The new event may not be readable yet (eventually consistent stores).
              const events = [...(await activity.recent(principal.subject, "0")).filter((x) => x.id !== e.id), e];
              const c = await buildCombined(p, e.playlist, events);
              if (c) {
                // A better total replaces the previous combined finish, the same way DELETE removes a run.
                const prev = events.filter((x) => isCombined(x) && x.playlist === e.playlist);
                if (prev.length) await dropCombined(principal.subject, prev, events);
                await saveCombined(principal.subject, c, isTestAccount(me));
              }
            }
          } catch { /* the song is saved; the combined finish is rebuilt on a later play */ }
        }
        // enm7: a full finish at or above the combined total makes it redundant (for example one built
        // mid-run from this run's songs and an older song): the combined total must beat every full finish.
        if (e.kind === "playlist_play" && e.completed === true && e.partial === false && e.playlist && principal.subject !== "admin-token") {
          try {
            if (await releasedCatalog(e.playlist)) {
              // Include the just-saved finish: the Friends rebuild below must not lose it.
              const events = [...(await activity.recent(principal.subject, "0")).filter((x) => x.id !== e.id), e];
              const stale = events.filter((x) => isCombined(x) && x.playlist === e.playlist && (x.score?.points ?? 0) <= (e.score?.points ?? 0));
              if (stale.length) await dropCombined(principal.subject, stale, events);
            }
          } catch { /* the finish is saved */ }
        }
        return { status: 201, body: { id: e.id, ...(rating ? { rating } : {}), ...(achievementUpdate ? { achievements: achievementUpdate } : {}) } };
      }

      // GET /v1/stats/popular  (paid) — top playlists and songs by unique athletes, 30 days
      if (request.method === "GET" && parts[1] === "stats" && parts[2] === "popular" && activity) {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (principal?.tier !== "paid" && principal?.tier !== "admin") throw new ServiceError("forbidden_tier", "Stats are part of AeroBeat Premium.");
        const rows = await popularRows();
        return { status: 200, body: { window: "30d", playlists: rows.filter((/** @type {any} */ x) => x.kind === "playlist").slice(0, 25), songs: rows.filter((/** @type {any} */ x) => x.kind === "song").slice(0, 25) } };
      }

      // GET /v1/community?window=7d&playlist=<id>&region=US — community totals (anyone).
      // Weekly by default; cached for an hour so heavy screens don't rescan activity.
      if (request.method === "GET" && parts[1] === "community" && activity) {
        const days = request.query?.window === "30d" ? 30 : 7;
        const key = `community${days}d`;
        let cur = await activity.getPopularity(key);
        if (!cur || Date.now() - Date.parse(cur.at) > 3_600_000) {
          const rows = communityTotals(await realActivity(days));
          await activity.putPopularity(key, /** @type {any} */ (rows)); cur = { at: new Date().toISOString(), rows };
        }
        const t = /** @type {any} */ (cur.rows);
        const pl = request.query?.playlist, rg = request.query?.region, sg = request.query?.song;
        const zero = { athletes: 0, plays: 0, minutes: 0, punches: 0, hits: 0 };
        return { status: 200, body: { window: `${days}d`, updatedAt: cur.at, global: t.global,
          // Countries under the privacy floor are not reported (hidden: true).
          ...(rg ? { region: t.regions[rg] ? { code: rg, ...t.regions[rg] } : { code: rg, hidden: true } } : {}),
          ...(sg && !isPrivateActivityKey(sg) ? { song: { id: sg, ...((t.songs ?? {})[sg] ?? zero) } } : {}),
          ...(pl && !isPrivateActivityKey(pl) ? { playlist: { id: pl, ...(t.playlists[pl] ?? zero) } } : {}) } };
      }

      // Daily mixes are private to the Pro athlete; archive routes remain unchanged.
      if (request.method === "GET" && parts[1] === "workouts" && parts[2] === "for-you" && parts.length === 3 && forYouWorkouts) {
        const me = await checkedIdentity(token);
        if (!me?.subject || me.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        if (me.tier !== "paid" && me.tier !== "admin") throw new ServiceError("forbidden_tier", "For You requires Pro");
        const result = await forYouWorkouts.get(me.subject);
        return { status: 200, body: result, headers: { "cache-control": "private, no-store" } };
      }

      // GET /v1/playlists/mine — public For You, personalized only when signed in
      if (request.method === "GET" && parts[1] === "playlists" && parts[2] === "mine" && playlists && activity) {
        const principal = principalFromClaims(await checkedIdentity(token));
        const day = await playlists.today();
        const archive = await playlists.archive();
        const events = principal ? await activity.recent(principal.subject, new Date(Date.now() - 365 * 86_400_000).toISOString()) : [];
        const library = principal && picks ? await picks.list(principal.subject) : [];
        const info = new Map();
        for (const p of archive) for (const s of p.songs) if (s.tags || s.bpm || s.artist) info.set(`${s.provider}:${s.provider === "beatsaver" ? String(s.mapId).toLowerCase() : s.mapId}`, { tags: s.tags, bpm: s.bpm, artist: s.artist });
        let lookups = 0;
        for (const s of [...library.map((/** @type {any} */ l) => l.song), ...events.map((/** @type {any} */ e) => e.song).filter(Boolean)]) {
          if (info.has(s)) continue;
          const cached = await activity.getSongInfo(s);
          if (cached) { info.set(s, cached); continue; }
          if (fetchSongInfo && lookups < 10) { lookups++; const got = await fetchSongInfo(s).catch(() => null); if (got) { info.set(s, got); await activity.putSongInfo(s, got); } }
        }
        const fy = forYou({ archive, events, library, popular: await popularRows(), catalogInfo: (s) => info.get(s), athleteId: principal?.subject ?? null, day });
        return { status: 200, body: { name: fy.name, playlists: fy.playlists.map((x) => ({ ...x, playlist: x.playlist ? publicPlaylist(x.playlist) : null })) } };
      }

      // Athlete rating: GET /v1/rating, POST /v1/rating/claim, GET /v1/rating/history?days=90
      if (parts[1] === "rating" && ratings) {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal) throw new ServiceError("unauthenticated", "not signed in");
        if (request.method === "GET" && !parts[2]) return { status: 200, body: ratingView(await ratings.get(principal.subject)) };
        if (request.method === "POST" && parts[2] === "claim") {
          const rec = claimGuest(await ratings.get(principal.subject), /** @type {any} */ (request.body)?.ratings, Date.now());
          if (!rec) throw new ServiceError("invalid_request", "this account already has a rating (claim works once, only for a new account)");
          await ratings.put(principal.subject, rec);
          return { status: 200, body: ratingView(rec) };
        }
        if (request.method === "GET" && parts[2] === "history" && activity) {
          if (principal.tier !== "paid" && principal.tier !== "admin") throw new ServiceError("forbidden_tier", "Rating history is part of AeroBeat Premium.");
          const days = Math.min(365, Math.max(1, Number(request.query?.days ?? 90)));
          const ev = (await activity.recent(principal.subject, new Date(Date.now() - days * 86_400_000).toISOString())).filter((/** @type {any} */ x) => x.rating?.after !== undefined && x.rating?.after !== null);
          const byDay = new Map();
          for (const x of ev) byDay.set(`${x.at.slice(0, 10)}|${x.ratingKey}`, { day: x.at.slice(0, 10), ratingKey: x.ratingKey, R: x.rating.after });
          return { status: 200, body: { days, points: [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)) } };
        }
      }

      // GET /v1/catalog/maps?provider=beatsaver — ids of maps that have stored (gate- and
      // sanity-passed) charts. Public, read-only; used by the weekly offline mirror.
      if (request.method === "GET" && parts[1] === "catalog" && parts[2] === "maps" && catalogMaps) {
        const want = request.query?.provider;
        const ids = [...new Set((await catalogMaps()).filter((m) => !want || m.provider === want).map((m) => `${m.provider}:${m.mapId}`))].sort();
        return { status: 200, body: { count: ids.length, maps: ids } };
      }

      // Device-code sign-in: POST /v1/auth/device, /device/token, /device/approve, /refresh
      if (request.method === "POST" && parts[1] === "auth" && deviceAuth) {
        const b = /** @type {any} */ (request.body) ?? {};
        const wrap = async (/** @type {() => any} */ f) => {
          try { return await f(); }
          catch (e) { const x = /** @type {any} */ (e); if (x.code === "slow_down") return { status: 429, body: { code: "slow_down", message: x.message, retryable: true } }; throw new ServiceError(x.code ?? "invalid_request", x.message); }
        };
        if (parts[2] === "device" && !parts[3]) return { status: 200, body: await deviceAuth.start() };
        if (parts[2] === "device" && parts[3] === "token") return await wrap(async () => ({ status: 200, body: await deviceAuth.poll(String(b.deviceCode ?? "")) }));
        if (parts[2] === "refresh") return await wrap(async () => ({ status: 200, body: deviceAuth.refresh(String(b.refreshToken ?? "")) }));
        if (parts[2] === "device" && parts[3] === "approve") {
          const principal = principalFromClaims(await checkedIdentity(token));
          if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "Sign in on this device first.");
          return await wrap(async () => ({ status: 200, body: await deviceAuth.approve(String(b.userCode ?? ""), principal.subject) }));
        }
      }

      // Friends, slice 2: PUT /v1/me/age {month, year, day?} (repeatable; under 13 removes the account),
      // GET/PUT /v1/friends/me (handle, on/off, share switches, searchable), POST /v1/friends/code/rotate.
      // Slice 3 (graph): POST /v1/friends/requests {code|handle|invite}, POST /v1/friends/requests/:athlete/accept|decline,
      // GET /v1/friends, DELETE /v1/friends/:athlete, POST|DELETE /v1/friends/:athlete/block, POST /v1/friends/invites,
      // POST /v1/reports: authenticated athlete safety reports, or anonymous content reports.
      if (graph && parts[1] === "reports" && !parts[2] && request.method === "POST") {
        const principal = principalFromClaims(await checkedIdentity(token));
        const a = principal && principal.subject !== "admin-token" ? principal.subject : null;
        const body = /** @type {any} */ (request.body) ?? {};
        if (!a && !(typeof body === "object" && Object.hasOwn(body, "category"))) throw new ServiceError("unauthenticated", "athlete reports need a signed-in account");
        try { return { status: 201, body: await graph.report(a, body) }; }
        catch (e) { if (e instanceof ServiceError) throw e; throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
      }
      // Ghost routes precede generic Friends routing; no diagnostic capture consent is reused.
      if (ghosts && parts[0] === "v1" && (parts[1] === "ghosts" || parts[1] === "friends" && parts[2] === "ghosts")) {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        const a = principal.subject, m = request.method, b = request.body;
        const response = body => ({ status: 200, headers: { "cache-control": "private, no-store" }, body });
        if (parts[1] === "friends" && parts[3] === "find" && parts.length === 4 && m === "POST") return response(await ghosts.find(a, principal.tier, b));
        if (parts[1] === "ghosts") {
          if (parts.length === 2 && m === "GET") return response(await ghosts.list(a));
          if (parts.length === 2 && m === "POST") return { ...response(await ghosts.create(a, b)), status: 201 };
          if (parts.length === 4 && parts[3] === "complete" && m === "POST") return response(await ghosts.complete(a, parts[2]));
          if (parts.length === 3 && m === "GET") return response(await ghosts.get(a, principal.tier, parts[2]));
          if (parts.length === 3 && m === "DELETE") return response(await ghosts.withdraw(a, parts[2]));
        }
        throw new ServiceError("invalid_request", "unknown ghosts route");
      }

      if (graph && parts[1] === "friends" && parts[2] !== "me" && parts[2] !== "code") {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        const a = principal.subject, b = /** @type {any} */ (request.body) ?? {}, m = request.method;
        const target = parts[2] ? decodeURIComponent(parts[2]) : "";
        try {
          if (parts[2] === "requests" && m === "POST" && !parts[3]) {
            const r = await graph.request(a, b);
            // A brand-new account adding by invite link or code is referred by that athlete.
            if (referrals && (b.invite || b.code) && r.target) await referrals.claim(a, r.target, b.invite ? "invite" : "code").catch(() => false);
            // Friend-request alert to the recipient, only when the request was actually delivered.
            if (notify && r.target && r.delivered) await notify.notify(r.target, "friend_request").catch(() => {});
            const { target: _t, delivered: _d, ...body } = r;
            return { status: 200, body };
          }
          if (referrals && parts[2] === "referrals" && m === "GET") return { status: 200, body: await referrals.mine(a) };
          if (parts[2] === "requests" && m === "POST" && parts[4] === "accept") {
            const r = await graph.accept(a, decodeURIComponent(parts[3]));
            if (notify) await notify.notify(decodeURIComponent(parts[3]), "request_accepted").catch(() => {});
            return { status: 200, body: r };
          }
          if (parts[2] === "requests" && m === "POST" && parts[4] === "decline") return { status: 200, body: await graph.decline(a, decodeURIComponent(parts[3])) };
          if (parts[2] === "invites" && m === "POST") return { status: 201, body: await graph.invite(a) };
          if (!parts[2] && m === "GET") return await friendResponse(await graph.list(a), tiers);
          if (friendActivity && m === "GET" && parts[2] === "view") return await friendResponse(await friendActivity.friendsView(a), tiers);
          if (friendActivity && m === "GET" && parts[2] === "feed") return await friendResponse(await friendActivity.feed(a), tiers);
          if (friendActivity && m === "GET" && parts[2] === "news") return { status: 200, body: await friendActivity.news(a) };
          if (friendActivity && m === "GET" && parts[2] === "playlist" && parts[3]) return await friendResponse(await friendActivity.playlist(a, decodeURIComponent(parts[3])), tiers);
          if (friendActivity && parts[2] === "feed" && parts[3] && parts[4] && parts[5] === "reaction" && (m === "PUT" || m === "DELETE"))
            return { status: 200, body: await friendActivity.react(a, decodeURIComponent(parts[3]), decodeURIComponent(parts[4]), m === "DELETE" ? null : b.emoji) };
          if (target && parts[3] === "block" && m === "POST") { const r = await graph.block(a, target); if (friendActivity) await friendActivity.unreact(a, target); return { status: 200, body: r }; }
          if (target && parts[3] === "block" && m === "DELETE") return { status: 200, body: await graph.unblock(a, target) };
          if (target && !parts[3] && m === "DELETE") { const r = await graph.remove(a, target); if (friendActivity) await friendActivity.unreact(a, target); return { status: 200, body: r }; }
        } catch (e) { if (e instanceof ServiceError) throw e; throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
        throw new ServiceError("invalid_request", `no friends route for ${m} ${request.path}`);
      }

      // Weight (private health data, own account only): PUT /v1/me/weight {value, unit: "kg"|"lb", consent},
      // DELETE /v1/me/weight. Never log the body: errors from checkWeight never echo the value.
      if (friends && ((parts[1] === "me" && (parts[2] === "age" || parts[2] === "weight")) || (parts[1] === "friends" && (parts[2] === "me" || parts[2] === "code")))) {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        const a = principal.subject;
        const wrap = async (/** @type {() => Promise<any>} */ fn) => { try { return await fn(); } catch (err) { const c = /** @type {any} */ (err).code; if (c === "invalid_request" || c === "age_required") throw new ServiceError(c, /** @type {Error} */ (err).message); throw err; } };
        if (parts[2] === "age" && request.method === "PUT") {
          const result = await wrap(() => friends.setAge(a, request.body));
          if (result.band === "under13") { if (recordings) await recordings.forget(a); if (achievements) await achievements.forget(a); if (ghosts) await ghosts.forget(a); if (bookmarks) await bookmarks.forget(a); await forgetSocial(a); }
          return { status: 200, body: result };
        }
        if (parts[2] === "weight" && !parts[3]) {
          const headers = { "cache-control": "private, no-store" };
          if (request.method === "PUT") return { status: 200, headers, body: await wrap(() => friends.setWeight(a, request.body)) };
          if (request.method === "DELETE") return { status: 200, headers, body: await wrap(() => friends.clearWeight(a)) };
        }
        if (parts[2] === "me" && request.method === "GET") {
          const p = await friends.get(a);
          if (!p?.ageBand) throw new ServiceError("age_required", "age is required first");
          return { status: 200, body: friends.view(p) };
        }
        if (parts[2] === "me" && request.method === "PUT") return { status: 200, body: await wrap(() => friends.update(a, request.body)) };
        // DELETE /v1/friends/me — the athlete deletes all their friends data (profile, handle, code,
        // friendships both sides, requests, blocks, reactions given and received, summary, SMS opt-out).
        if (parts[2] === "me" && request.method === "DELETE") { await forgetSocial(a, true); return { status: 200, body: { deleted: true } }; }
        if (parts[2] === "code" && parts[3] === "rotate" && request.method === "POST") return { status: 200, body: await wrap(() => friends.rotateCode(a)) };
        throw new ServiceError("invalid_request", `no friends route for ${request.method} ${request.path}`);
      }

      // Notifications: GET/PUT /v1/notify/me {email:{event:bool}, tz}, POST /v1/notify/sms/start {phone, consent:true},
      // POST /v1/notify/sms/confirm {code}, DELETE /v1/notify/sms, GET /v1/notify/alerts,
      // GET /v1/notify/unsubscribe?a=&t= (one-click, no sign-in).
      if (notify && parts[1] === "notify") {
        try {
          if (parts[2] === "unsubscribe") return { status: 200, body: await notify.unsubscribe(String(request.query?.a ?? ""), String(request.query?.t ?? "")) };
          const principal = principalFromClaims(await checkedIdentity(token));
          if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
          const a = principal.subject, b = /** @type {any} */ (request.body) ?? {}, m = request.method;
          if (parts[2] === "me" && m === "GET") return { status: 200, body: await notify.get(a) };
          if (parts[2] === "me" && m === "PUT") return { status: 200, body: await notify.update(a, b) };
          if (parts[2] === "alerts" && m === "GET") return { status: 200, body: await notify.alerts(a) };
          if (parts[2] === "sms" && parts[3] === "start" && m === "POST") return { status: 200, body: await notify.smsStart(a, b, request.headers?.["x-forwarded-for"]?.split(",")[0]) };
          if (parts[2] === "sms" && parts[3] === "confirm" && m === "POST") return { status: 200, body: await notify.smsConfirm(a, b) };
          if (parts[2] === "sms" && !parts[3] && m === "DELETE") return { status: 200, body: await notify.smsStop(a, "settings") };
        } catch (e) { if (e instanceof ServiceError) throw e; throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
        throw new ServiceError("invalid_request", `no notify route for ${request.method} ${request.path}`);
      }

      // GET /v1/me/stats?tz=<IANA>&weeks=12 — Account "Your Progress" for every signed-in athlete (not Pro-gated).
      if (request.method === "GET" && parts[1] === "me" && parts[2] === "stats" && parts.length === 3 && activity?.recent) {
        const me = await checkedIdentity(token);
        if (!me?.subject || me.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        const tz = request.query?.tz ?? "UTC";
        try { new Intl.DateTimeFormat("en", { timeZone: tz }); }
        catch { throw new ServiceError("invalid_request", "Invalid time zone"); }
        const rawWeeks = request.query?.weeks ?? String(DEFAULT_WEEKS);
        const weeks = /^\d{1,2}$/.test(rawWeeks) ? Number(rawWeeks) : NaN;
        if (!(weeks >= 1 && weeks <= MAX_WEEKS)) throw new ServiceError("invalid_request", `weeks must be an integer from 1 through ${MAX_WEEKS}`);
        const playlistTitle = async (/** @type {string} */ id) => (await shownPlaylist(id))?.title ?? null;
        const body = await athleteStats({ events: await activity.recent(me.subject, "0"), timeZone: tz, now: now(), weeks,
          songInfo: activity.getSongInfo ? (song) => activity.getSongInfo(song) : undefined, playlistTitle });
        return { status: 200, headers: { "cache-control": "private, no-store" }, body };
      }

      // GET /v1/me/history?cursor&limit&q&from&to&mode&input&grade — personal workout history (bfbg.50).
      // DELETE /v1/me/history/<id> — remove one run (events whose completionId or runId is id, or a single event id).
      if (parts[1] === "me" && parts[2] === "history" && activity?.recent &&
          ((request.method === "GET" && parts.length === 3) || (request.method === "DELETE" && parts.length === 4))) {
        const me = await checkedIdentity(token);
        if (!me?.subject || me.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        const headers = { "cache-control": "private, no-store" };
        // v1 reads the athlete's whole partition per request (one key query); see workout-history.js.
        const events = await activity.recent(me.subject, "0");
        if (request.method === "GET") {
          let page;
          try { page = historyPage(events, request.query ?? {}); }
          catch (err) { throw new ServiceError("invalid_request", /** @type {Error} */ (err).message); }
          // Names from stored metadata only (aerobeat-web-ui-7ok0); no provider fetch on this route.
          const items = await nameRows(page.items, { songInfo: activity.getSongInfo ? (song) => activity.getSongInfo(song) : undefined, playlist: shownPlaylist });
          return { status: 200, headers, body: { ...page, items } };
        }
        let id;
        try { id = decodeURIComponent(parts[3]); } catch { throw new ServiceError("invalid_request", "invalid history ID"); }
        const removed = runEvents(events, id);
        if (!removed.length || !activity.removeEvents) throw new ServiceError("provider_not_found", "no such workout");
        const gone = new Set(removed);
        let remaining = events.filter((e) => !gone.has(e));
        // enm7: rebuild the combined finish of each playlist this run's songs named. One the remaining
        // plays rebuild at the same points stays as it is (its time, feed entry and reactions); any
        // other is removed, and a fresh one is saved after the run's events are gone.
        const named = new Set(removed.filter((e) => e.kind === "song_play" && e.playlist && !isSongWorkout(e.playlist)).map((e) => /** @type {string} */ (e.playlist)));
        /** @type {Map<string, any>} */ const rebuilt = new Map();
        const stale = [];
        for (const pid of named) {
          const old = remaining.filter((e) => isCombined(e) && e.playlist === pid);
          let c = null;
          try {
            const p = await releasedCatalog(pid);
            c = p && await buildCombined(p, pid, remaining.filter((e) => !old.includes(e)));
          } catch { /* rebuilt on a later play */ }
          if (old.length === 1 && c && c.event.score.points === old[0].score?.points) continue;
          stale.push(...old);
          if (c) rebuilt.set(pid, c);
        }
        const runCount = removed.length;
        removed.push(...stale);
        remaining = remaining.filter((e) => !stale.includes(e));
        // Tombstone first (a retried POST of this run must not credit it again; single-song rows have
        // no completionId and need none). Then derived rows, events last: if anything fails, a retried
        // DELETE still finds the run and recomputes the same result. Rating: replay what remains when
        // the run counted toward it (rated sections or rated play time); otherwise leave it as it is.
        if (removed.some((e) => e.completionId === id || e.runId === id) && activity.forgetRunId) await activity.forgetRunId(me.subject, id);
        let record = ratings ? await ratings.get(me.subject) : null;
        if (ratings && removed.some((e) => e.kind === "song_play" && e.ratingKey && e.difficulty?.mode !== "fixed" && (e.sections?.length || e.durationSec))) {
          record = replayRatings(remaining, now(), record);
          if (record) await ratings.put(me.subject, record); else await ratings.remove(me.subject);
        }
        // Weekly goal / completion count; earned badges and themes stay. Pass the tz used on POST.
        if (achievements?.forgetRun) await achievements.forgetRun(me.subject, removed, remaining, request.query?.tz);
        // Song, playlist and radio boards, then the Friends summary, rebuilt from what remains.
        if (leaderboard?.forgetRun) await leaderboard.forgetRun(me.subject, removed, remaining);
        if (friendActivity?.forgetRun) await friendActivity.forgetRun(me.subject, removed, remaining);
        await activity.removeEvents(me.subject, removed.map((e) => e.id));
        for (const c of rebuilt.values()) {
          try { await saveCombined(me.subject, c, isTestAccount(/** @type {any} */ (me))); }
          catch { /* the run is removed; a later play rebuilds the combined finish */ }
        }
        // Points, level, streaks, minutes, calories, Daily completion and personal bests read activity, so they follow.
        // Follow-up (P3): GET /v1/rating/history reads the rating stored on each event, so remaining
        // events keep the before/after values they had when they were played.
        return { status: 200, headers, body: { removed: runCount, rating: ratingView(record) } };
      }

      // Bookmarks (aerobeat-web-ui-8ok2), signed-in athletes only, private/no-store:
      // GET /v1/me/bookmarks, PUT|DELETE /v1/me/bookmarks/<id>, POST /v1/me/bookmarks/merge {items}.
      if (bookmarks && parts[1] === "me" && parts[2] === "bookmarks" && parts.length <= 4) {
        const me = await checkedIdentity(token);
        if (!me?.subject || me.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        const headers = { "cache-control": "private, no-store" };
        const run = async (/** @type {() => Promise<any>} */ fn) => {
          try { return { status: 200, headers, body: await fn() }; }
          catch (err) { if (/** @type {any} */ (err).code === "invalid_request") throw new ServiceError("invalid_request", /** @type {Error} */ (err).message); throw err; }
        };
        if (parts.length === 3 && request.method === "GET") return await run(() => bookmarks.list(me.subject));
        if (parts.length === 4 && parts[3] === "merge" && request.method === "POST") return await run(() => bookmarks.merge(me.subject, request.body));
        if (parts.length === 4 && (request.method === "PUT" || request.method === "DELETE")) {
          let id;
          try { id = decodeURIComponent(parts[3]); } catch { throw new ServiceError("invalid_request", "invalid bookmark ID"); }
          return await run(() => request.method === "PUT" ? bookmarks.add(me.subject, id, request.body) : bookmarks.remove(me.subject, id));
        }
        throw new ServiceError("invalid_request", `no bookmarks route for ${request.method} ${request.path}`);
      }

      // GET /v1/me/trends  (paid) — weekly minutes, songs and points over 26 weeks.
      if (request.method === "GET" && parts[1] === "me" && parts[2] === "trends" && friendActivity) {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal) throw new ServiceError("unauthenticated", "not signed in");
        if (principal.tier !== "paid" && principal.tier !== "admin") throw new ServiceError("forbidden_tier", "Trends are part of AeroBeat Premium.");
        return { status: 200, body: await friendActivity.trends(principal.subject) };
      }

      // PUT /v1/me/prefs — merge and return only the submitted athlete settings
      if (request.method === "PUT" && parts[1] === "me" && parts[2] === "prefs" && tiers?.setPrefs) {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        const b = /** @type {any} */ (request.body) ?? {};
        const prefs = appearanceUpdate(b, principal.tier);
        if (typeof b.captureOptOut === "boolean") prefs.captureOptOut = b.captureOptOut;
        if (typeof b.regionOptOut === "boolean") prefs.regionOptOut = b.regionOptOut;
        if (Object.hasOwn(b, "goalDays")) {
          if (!validGoalDays(b.goalDays)) throw new ServiceError("invalid_request", "goalDays must be an integer from 1 to 7");
          prefs.goalDays = b.goalDays;
        }
        if (Object.hasOwn(b, 'bodyMetrics')) {
          prefs.bodyMetrics = normalizeBodyMetrics(b.bodyMetrics);
          const me = await checkedIdentity(token);
          if (prefs.bodyMetrics !== null && me.prefs?.bodyMetrics) {
            const current = normalizeBodyMetrics(me.prefs.bodyMetrics);
            prefs.bodyMetrics = normalizeBodyMetrics({ schemaVersion: 1, profiles: { ...current?.profiles, ...prefs.bodyMetrics.profiles } });
          }
          if (prefs.bodyMetrics !== null && friends) {
            const profile = await friends.get(principal.subject);
            if (!profile?.ageBand) throw new ServiceError('age_required', 'age is required before saving body measurements');
            if (!['teen', 'adult'].includes(friends.view(profile).ageBand)) throw new ServiceError('forbidden_tier', 'Account is not eligible to save body measurements');
          }
        }
        if (Object.keys(prefs).length === 0) throw new ServiceError("invalid_request", "known prefs: captureOptOut, regionOptOut (booleans), bodyMetrics, goalDays (integer 1–7), profileIconId, avatar");
        await tiers.setPrefs(principal.subject, prefs);
        return { status: 200, headers: { 'cache-control': 'private, no-store' }, body: { prefs } };
      }

      // Captures: POST /v1/captures (presigned upload), POST /v1/captures/:id/complete (idempotent),
      // GET /v1/captures?map=, GET /v1/captures/:id (presigned download)
      if (parts[1] === "captures" && captures && activity) {
        const me = /** @type {any} */ (await checkedIdentity(token));
        const principal = principalFromClaims(me);
        if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        const key = (/** @type {string} */ id) => `captures/${principal.subject}/${id}.bin.gz`;
        if (request.method === "POST" && !parts[2]) {
          if (me.prefs?.captureOptOut === true) throw new ServiceError("forbidden_tier", "Capture Data is turned off for this account.");
          const max = 10 * 1024 * 1024;
          const bytes = Number(/** @type {any} */ (request.body)?.bytes);
          if (!Number.isInteger(bytes) || bytes <= 0 || bytes > max) throw new ServiceError("invalid_request", `bytes (the exact upload size) is required, 1..${max}`);
          const captureId = randomUUID();
          return { status: 201, body: { captureId, uploadUrl: await captures.presignPut(key(captureId), bytes), expiresIn: 3600, maxBytes: max, bytes } };
        }
        if (request.method === "POST" && parts[2] && parts[3] === "complete") {
          const id = parts[2];
          if (!/^[0-9a-f-]{36}$/.test(id)) throw new ServiceError("invalid_request", "bad capture id");
          const existing = (await activity.recent(principal.subject, "2000")).find((/** @type {any} */ x) => x.kind === "capture" && x.captureId === id);
          if (existing) return { status: 200, body: { captureId: id, recorded: true, repeat: true } };
          const b = /** @type {any} */ (request.body) ?? {};
          let e; try { e = normalizeEvent({ ...b, kind: "capture", song: b.map, captureId: id }, principal.subject, Date.now); } catch (err) { throw new ServiceError("invalid_request", /** @type {Error} */ (err).message); }
          if (isTestAccount(me)) e.testAccount = true;
          await activity.add(e);
          return { status: 201, body: { captureId: id, recorded: true } };
        }
        if (request.method === "GET" && !parts[2]) {
          const map = request.query?.map;
          const list = (await activity.recent(principal.subject, "2000")).filter((/** @type {any} */ x) => x.kind === "capture" && (!map || x.song === map));
          return { status: 200, body: { captures: list.map((/** @type {any} */ x) => ({ captureId: x.captureId, map: x.song, at: x.at, mode: x.mode, input: x.input, difficulty: x.difficulty, durationSec: x.durationSec, bytes: x.bytes })) } };
        }
        if (request.method === "GET" && parts[2]) {
          if (!/^[0-9a-f-]{36}$/.test(parts[2])) throw new ServiceError("invalid_request", "bad capture id");
          return { status: 200, body: { captureId: parts[2], downloadUrl: await captures.presignGet(key(parts[2])), expiresIn: 3600 } };
        }
      }

      // My Music (plan .plans/2026-12-02-my-music.md): PUT /v1/me/rights, GET /v1/music,
      // POST /v1/music/uploads, POST /v1/music/uploads/:sha/complete, POST /v1/music/youtube,
      // PUT|DELETE /v1/music/:sha, POST /v1/music/playlists, PUT|DELETE /v1/music/playlists/:id,
      // PUT /v1/music/playlists/:id/shares, GET /v1/music/shared/:owner/:id.
      if (music && (parts[1] === "music" || (parts[1] === "me" && parts[2] === "rights"))) {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "Sign in to use My Music.");
        const a = principal.subject, tier = principal.tier, m = request.method, b = /** @type {any} */ (request.body) ?? {};
        const priority = tier === "admin" ? 3 : tier === "paid" ? 2 : 1;
        const id = parts[3] ? decodeURIComponent(parts[3]) : "";
        try {
          if (parts[1] === "me" && m === "PUT") {
            if (b.accepted !== true) throw new ServiceError("invalid_request", "accepted must be true");
            return { status: 200, body: await music.acceptRights(a) };
          }
          if (m === "GET" && !parts[2]) return { status: 200, body: await music.view(a, tier, priority) };
          if (m === "GET" && parts[2] === "public" && !parts[3]) return { status: 200, headers: { "cache-control": "private, no-store" }, body: await music.discover() };
          if (parts[2] === "uploads" && m === "POST" && !parts[3]) return { status: 201, body: await music.startUpload(a, tier, b, dmca) };
          if (parts[2] === "uploads" && m === "POST" && parts[4] === "complete") return { status: 200, body: await music.completeUpload(a, id, priority) };
          if (parts[2] === "youtube" && m === "POST") {
            const used = usage ? await usage.read(a) : { youtubeThisHour: 0 };
            const yt = admitYouTube(/** @type {any} */ (principal), used.youtubeThisHour);
            if (!yt.ok && yt.code === "rate_limited") throw new ServiceError("rate_limited", yt.message);
            const out = await music.addYouTube(a, tier, b, priority, dmca);
            if (usage) await usage.charge(a, { cold: 0, youtube: 1 });
            return { status: out.state === "fetching" ? 202 : 201, body: out };
          }
          if (parts[2] === "shared" && m === "GET" && parts[3] && parts[4]) return { status: 200, headers: { "cache-control": "private, no-store" }, body: await music.shared(a, id, decodeURIComponent(parts[4])) };
          if (parts[2] === "playlists") {
            if (m === "POST" && !parts[3]) return { status: 201, body: await music.createPlaylist(a, tier, b) };
            if (m === "PUT" && parts[3] && !parts[4]) return { status: 200, body: await music.updatePlaylist(a, tier, id, b) };
            if (m === "DELETE" && parts[3] && !parts[4]) return { status: 200, body: await music.deletePlaylist(a, id) };
            if (m === "PUT" && parts[4] === "shares") {
              const prof = friends ? await friends.get(a) : null;
              const out = await music.setShares(a, tier, id, b, prof?.handle ? `${prof.handle}#${prof.number}` : null);
              if (dmca?.notifyInbox) for (const f of out.added) await dmca.notifyInbox(f, { kind: "playlist_shared", title: "A friend shared a playlist", body: `${prof?.handle ? `${prof.handle}#${prof.number}` : "A friend"} shared "${out.playlist.title}" with you.`, link: `/music/shared/${a}/${id}` }).catch(() => {});
              return { status: 200, body: out.playlist };
            }
          }
          if (m === "PUT" && parts[2] && !parts[3] && !["playlists", "uploads", "youtube", "shared", "public"].includes(parts[2])) return { status: 200, body: await music.editSong(a, decodeURIComponent(parts[2]), b) };
          if (m === "POST" && parts[2] && parts[3] === "retry" && !parts[4]) return { status: 200, body: await music.retry(a, decodeURIComponent(parts[2]), priority) };
          if (m === "DELETE" && parts[2] && !parts[3]) return { status: 200, body: await music.remove(a, decodeURIComponent(parts[2])) };
        } catch (e) { if (e instanceof ServiceError) throw e; throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
        throw new ServiceError("invalid_request", `no My Music route for ${m} ${request.path}`);
      }

      if (request.method === "GET" && parts.join("/") === "v1/library/recent") {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal?.subject || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        const plays = [], standalone = new Map();
        for (const event of await activity.recent(principal.subject, "0")) {
          if (event.completed !== true || event.partial) continue;
          const { kind, at, completionId } = event;
          const song = canonicalSongKey(event.song), playlist = canonicalSongKey(event.playlist);
          // Either half can arrive first. A retry must not move an old workout to the top.
          if (isSongWorkout(playlist) && (kind === 'playlist_play' || (kind === 'song_play' && song === playlist))) {
            if (event.context && event.context !== 'workout') continue;
            keepEarliest(standalone, completionId, { kind: 'song_play', song: playlist, at });
          } else if (kind === "song_play" && typeof song === "string" && /^(beatsaver|upload):[^:\s]+$/.test(song)) {
            plays.push({ kind, song, at });
          } else if (kind === "playlist_play" && typeof playlist === "string" && playlist.trim()) {
            plays.push({ kind, playlist, at });
          }
        }
        for (const play of standalone.values()) plays.push(play);
        plays.sort((a, b) => b.at.localeCompare(a.at));
        return { status: 200, headers: { "cache-control": "private, no-store" }, body: { plays } };
      }

      // Signed-in history stays private; guests see only eligible public catalog songs.
      if (request.method === "GET" && parts[1] === "library") {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (principal) return { status: 200, body: { songs: picks ? await picks.list(principal.subject) : [] }, headers: { "cache-control": "private, no-store" } };
        const songs = [];
        for (const ref of catalogMaps ? await catalogMaps() : []) {
          if (ref.provider !== "beatsaver" || !publicRef(ref) || await pipeline.isTakenDown?.(ref)) continue;
          let eligible = isKnownPublicSong ? await isKnownPublicSong(ref) : false;
          if (!eligible && fetchSongInfo) {
            const info = await fetchSongInfo(songKey(ref));
            eligible = info?.available === true && info.nsfw !== true;
          }
          if (eligible) songs.push({ song: songKey(ref), via: "catalog" });
        }
        return { status: 200, body: { songs }, headers: { "cache-control": "private, no-store" } };
      }

      // In-game inbox: GET /v1/inbox, POST /v1/inbox/:id/read
      if (parts[1] === "inbox" && dmca) {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal || principal.subject === "admin-token") throw new ServiceError("unauthenticated", "not signed in");
        if (request.method === "GET" && !parts[2]) return { status: 200, body: await dmca.inbox(principal.subject) };
        if (request.method === "POST" && parts[2] && parts[3] === "read") {
          try { return { status: 200, body: await dmca.markRead(principal.subject, decodeURIComponent(parts[2])) }; }
          catch (e) { throw new ServiceError(/** @type {any} */ (e).code ?? "invalid_request", /** @type {Error} */ (e).message); }
        }
        throw new ServiceError("invalid_request", `no inbox route for ${request.method} ${request.path}`);
      }

      // Playlist artwork is pinned to a released song. Search uses its own exact chart version.
      if (request.method === 'GET' && parts[0] === 'v1' && parts[1] === 'song-covers') {
        const file = parts[3];
        const match = parts.length === 4 && /^([a-f0-9]{1,16})-([a-f0-9]{40})\.(256\.png|128\.ktx2|256\.ktx2|512\.ktx2)$/.exec(file);
        const missing = () => new ServiceError('provider_not_found', 'no such song cover');
        if (!match) throw missing();
        const [, mapId, hash, suffix] = match;
        if (parts[2] === 'beatsaver') {
          const chart = await pipeline.storedBeatSaverChart(mapId, hash);
          if (!chart.ready && !chart.beatsaverDifficulties.length) throw missing();
        } else {
          const p = (await playlists?.archive())?.find(row => row.id === parts[2] && row.status === 'scheduled');
          const field = suffix === '256.png' ? 'png' : `ktx${suffix.split('.')[0]}`;
          const song = p?.songs.find(s => s.provider === 'beatsaver' && s.mapId === mapId &&
            s.coverVariants?.[field] === `https://api.aerobeat-workouts.com/v1/song-covers/${p.id}/${file}`);
          if (!song || await pipeline.isTakenDown(song)) throw missing();
        }
        const body = await pipeline.playlistCover(file);
        if (!body) throw missing();
        return { status: 200, body, headers: { 'content-type': file.endsWith('.png') ? 'image/png' : 'image/ktx2',
          'cache-control': 'public, max-age=300' } };
      }

      // Only the linked artwork of a released playlist is public. The bucket remains private.
      if (request.method === 'GET' && parts[1] === 'playlist-covers' && playlists) {
        const file = parts[3];
        const format = parts.length === 4 && /^[a-f0-9]{64}\.(webp|ktx2)$/.exec(file)?.[1];
        const p = format && (await playlists.archive()).find((/** @type {any} */ row) => row.id === parts[2]);
        if (!p || p.status === 'removed' || !p.coverLarge?.[format]?.endsWith(`/v1/playlist-covers/${p.id}/${file}`)
          || !p.songs[0] || await pipeline.isTakenDown?.(p.songs[0])) {
          throw new ServiceError('provider_not_found', 'no such playlist cover');
        }
        return { status: 200, body: await pipeline.playlistCover(file),
          headers: { 'content-type': `image/${format}`, 'cache-control': 'public, max-age=300' } };
      }

      // Public released playlists: daily, archive and /v1/playlists/:id.
      // A playlist removed after a copyright notice comes back as a card: {removed, replacement, songs: []}.
      if (request.method === "GET" && parts[1] === "playlists" && playlists) {
        /** @param {any} p */
        const withReplacement = async (p) => {
          const rid = p.removed?.replacementId;
          const r = rid ? await playlists.get(rid) : null;
          return { ...p, replacement: r && r.status === "scheduled" ? { id: r.id, title: r.title } : null };
        };
        if (parts[2] === "daily") {
          const d = await playlists.daily();
          if (!d) throw new ServiceError("provider_not_found", "no daily playlist today");
          const swap = dmca ? await dmca.swapped(d.date) : null;
          return { status: 200, body: publicPlaylist({ ...d, swapped: Boolean(swap && swap.to === d.id) }) };
        }
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!parts[2]) {
          const removed = playlists.removedReleased ? await Promise.all((await playlists.removedReleased()).map(withReplacement)) : [];
          const rows = [...(await playlists.archive()), ...removed].sort((a, b) => String(b.date).localeCompare(String(a.date)));
          return { status: 200, body: { playlists: rows.map(publicPlaylist) } };
        }
        if (parts[0] === "v1" && parts[2] === "popular" && parts.length === 3 && activity) {
          const events = await activity.since(new Date(Date.now() - 30 * 86_400_000).toISOString());
          const counts = new Map(), seen = new Set();
          for (const e of events) {
            // Only the intentional discovery seeds count here, never test sign-ins.
            if (e.testAccount === true || e.combined === true) continue;
            if (e.kind !== "playlist_play" || e.completed !== true || e.partial === true || !e.playlist) continue;
            if (e.context !== undefined && e.context !== "workout") continue;
            if (e.completionId) {
              const key = JSON.stringify([e.athleteId, e.completionId]);
              if (seen.has(key)) continue;
              seen.add(key);
            }
            counts.set(e.playlist, (counts.get(e.playlist) ?? 0) + 1);
          }
          // archive() contains only released playlists, newest first; stable sort retains ties.
          const rows = await playlists.archive();
          rows.sort((/** @type {any} */ a, /** @type {any} */ b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
          return { status: 200, body: { window: "30d", playlists: rows.map(publicPlaylist) } };
        }
        const p = await playlists.get(parts[2]);
        if (p?.status === "removed" && /** @type {any} */ (p).removed?.previousStatus === "scheduled" && p.date && p.date <= await playlists.today()) {
          return { status: 200, body: publicPlaylist(await withReplacement(p)) };
        }
        const released = p && (await playlists.archive()).some((/** @type {any} */ x) => x.id === p.id);
        if (!p || (!released && principal?.tier !== "admin")) throw new ServiceError("provider_not_found", "no such playlist");
        return { status: 200, body: principal?.tier === "admin" ? p : publicPlaylist(p) };
      }

      // GET /v1/picks/today  — how many counted picks the athlete has left today
      if (request.method === "GET" && parts[1] === "picks" && parts[2] === "today" && picks && settings) {
        const principal = principalFromClaims(await checkedIdentity(token));
        if (!principal) throw new ServiceError("unauthenticated", "not signed in");
        const cap = Number((await settings.all())[`tiers.${principal.tier}.dailyNewSongs`] ?? 0);
        const used = await picks.countedToday(principal.subject);
        return { status: 200, body: { tier: principal.tier, cap, used, left: Math.max(0, cap - used) } };
      }

      // POST /v1/requests  — cold generation (legacy behaviour when picks are not enabled)
      if (request.method === "POST" && parts[1] === "requests") {
        const body = /** @type {any} */ (request.body);
        if (!body || typeof body !== "object") {
          throw new ServiceError("invalid_request", "body must be a JSON object");
        }
        const claims = await checkedIdentity(token);
        const principal = principalFromClaims(claims);

        const used = principal ? await readUsage(principal.subject) : { coldToday: 0, youtubeThisHour: 0 };
        const verdict = admitColdGeneration(principal, {
          kind: "single",
          items: 1,
          usedToday: used.coldToday,
        });
        if (!verdict.admitted) {
          throw new ServiceError(/** @type {any} */ (verdict.code), verdict.message);
        }

        const ref = { provider: String(body.provider ?? "beatsaver"), mapId: String(body.mapId ?? "") };
        if (!ref.mapId) throw new ServiceError("invalid_request", "mapId is required");
        if (ref.provider === "youtube") {
          const yt = admitYouTube(/** @type {any} */ (principal), used.youtubeThisHour);
          if (!yt.ok) throw new ServiceError(/** @type {any} */ (yt.code), yt.message);
        }

        if (inline) {
          const result = await pipeline.generate(ref, body.recipe ?? {}, { priority: verdict.priority });
          return { status: 200, body: { state: "done", chartKey: result.record.chartKey, skipped: result.skipped, packageSha256: result.record.packageSha256, stars: result.record.stars, ...selectedResult(result.record) } };
        }

        const submitted = await pipeline.submit(ref, body.recipe ?? {}, { priority: verdict.priority });
        if (submitted.state === "done") {
          return { status: 200, body: { state: "done", chartKey: submitted.record.chartKey, skipped: true, packageSha256: submitted.record.packageSha256, stars: submitted.record.stars, ...selectedResult(submitted.record) } };
        }
        // Charge only for newly queued work. Joining work someone else already queued
        // is free, so two athletes asking for the same song do not both pay.
        const isNew = submitted.state === "queued" && submitted.fresh;
        if (usage && principal && isNew) await usage.charge(principal.subject, { cold: 1, youtube: ref.provider === "youtube" ? 1 : 0 });
        if (onQueued && submitted.state === "queued") await onQueued().catch(() => {});
        return {
          status: 202,
          headers: { location: pollLocation(submitted.jobId, body.recipe) },
          body: { state: submitted.state, jobId: submitted.jobId, chartKey: submitted.chartKey, ...(await queueFields({ ...submitted, wait: false })) },
        };
      }

      // GET /v1/requests/:id  — job status
      if (request.method === "GET" && parts[1] === "requests" && parts[2]) {
        const status = await pipeline.jobStatus(parts[2], recipeFromQuery(request.query ?? {}));
        if (!status) throw new ServiceError("provider_not_found", "no such request");
        return {
          status: 200,
          body: {
            jobId: status.jobId, state: status.state, attempts: status.attempts,
            ...(await queueFields(status)),
            ...(status.state === "failed" ? { error: status.error } : {}),
            ...(status.record ? { chartKey: status.record.chartKey, packageSha256: status.record.packageSha256, stars: status.record.stars, ...selectedResult(status.record) } : {}),
          },
        };
      }

      // Every failure, including an unmatched route, flows through the taxonomy so
      // the client can rely on one response shape.
      throw new ServiceError("invalid_request", `no route for ${request.method} ${request.path}`);
    } catch (error) {
      const client = toClientError(error);
      // Storage/probe exceptions can include private keys or local paths.
      if (request.path.startsWith("/v1/workout-recordings") && client.code === "internal") {
        client.message = "Recording storage is unavailable"; delete client.details;
      }
      return {
        status: client.httpStatus,
        ...(timeRequest || stationRequest ? { headers: { "cache-control": "no-store" } } : {}),
        body: {
          code: client.code,
          message: client.message,
          retryable: client.retryable,
          ...(client.details ? { details: client.details } : {}),
        },
      };
    }
  }

  return { handle };
}

/**
 * @param {Record<string, string>} query
 * @returns {Record<string, unknown>}
 */
function recipeFromQuery(query) {
  /** @type {Record<string, unknown>} */
  const recipe = {};
  if (query.stars) recipe.stars = query.stars.split(",").map(Number);
  if (query.modes) recipe.modes = query.modes.split(",");
  if (query.bsgenVersion) recipe.bsgenVersion = query.bsgenVersion;
  if (query.version) recipe.version = query.version;
  if (query.weightsHash) recipe.weightsHash = query.weightsHash;
  if (query.seed) recipe.seed = Number(query.seed);
  if (query.format) recipe.format = query.format;
  if (Object.hasOwn(query, "musicalVariants")) {
    let value;
    try { value = JSON.parse(query.musicalVariants); }
    catch { throw new ServiceError("invalid_request", "musicalVariants query must be JSON"); }
    recipe.musicalVariants = normalizeMusicalVariants(value);
  }
  if (query.musicalAnalysisVersion) recipe.musicalAnalysisVersion = query.musicalAnalysisVersion;
  return recipe;
}