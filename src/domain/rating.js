// @ts-check
// Server side of the athlete rating: apply a song_play's sections to the stored rating.
// The math is the shared pure module (vendored, see athlete-rating.js).
import { athleteRatingConstants, newRating, updateRating, inflateIdle, blendScore, guardSongRating } from "./athlete-rating.js";
import { RATING_KEYS } from "./activity.js";

/** @typedef {{R: number, sigma: number, sections: number}} Rating */
/** @typedef {{ratings: Record<string, Rating & {updatedAt?: string}>, playSeconds30d: Record<string, number>, mostRecentKey?: string, claimedAt?: string, claimSeed?: Record<string, Rating & {updatedAt?: string}>, updatedAt?: string}} RatingRecord */

const SKIP_SONG_BELOW = athleteRatingConstants.skipSongBelow;
/** Note-weighted hit rate of a song's posted sections; 1 when there are no notes (nothing to skip). @param {{notes: number, s: number}[]} sections */
function songAccuracy(sections) {
  let notes = 0, weighted = 0;
  for (const sec of sections) { notes += sec.notes; weighted += sec.s * sec.notes; }
  return notes > 0 ? weighted / notes : 1;
}

export const emptyRecord = () => /** @type {RatingRecord} */ ({ ratings: {}, playSeconds30d: {} });

/**
 * @param {RatingRecord | null} rec @param {any} event normalized song_play (v2)
 * @param {{now: number, playSeconds30d: Record<string, number>}} ctx
 */
export function applyPlay(rec, event, ctx) {
  const r = rec ?? emptyRecord();
  const key = event.ratingKey;
  // Fixed play counts as exercise, never as adaptive rating evidence (including blend weights).
  if (event.difficulty?.mode === "fixed" || !key || !Array.isArray(event.sections) || event.sections.length === 0) return { record: r, before: null, after: null };
  const prev = r.ratings[key];
  // bfbg.49: a song under 25% weighted hits over its posted sections (a deliberate fail test or lost
  // tracking) leaves the rating exactly as it was: no new rating, no idle inflation, same updatedAt.
  // Its play time still counts toward the blend weights.
  if (songAccuracy(event.sections) < SKIP_SONG_BELOW) return { record: { ...r, playSeconds30d: ctx.playSeconds30d }, before: prev?.R ?? null, after: prev?.R ?? null };
  const idleDays = prev?.updatedAt ? (ctx.now - Date.parse(prev.updatedAt)) / 86_400_000 : 0;
  let cur = prev ? inflateIdle({ R: prev.R, sigma: prev.sigma, sections: prev.sections }, idleDays) : newRating();
  const before = cur.R, start = cur;
  let elapsed = 0;
  for (const sec of event.sections) { cur = updateRating(cur, sec, { sessionMinutes: elapsed / 60 }); elapsed += (event.durationSec ?? 0) / event.sections.length; }
  // bfbg.49: skip a near-zero song, cap one song's drop at 0.5, floor at Easy (same rule as the game).
  cur = guardSongRating(start, cur, event.sections);
  const at = new Date(ctx.now).toISOString();
  const record = { ...r, ratings: { ...r.ratings, [key]: { ...cur, updatedAt: at } }, playSeconds30d: ctx.playSeconds30d, mostRecentKey: key, updatedAt: at };
  return { record, before, after: cur.R };
}

/** Rated play time per key over the 30 days before `at`, as POST /v1/activity counts it. @param {any[]} events @param {number} at */
function playSeconds30dAt(events, at) {
  const since = new Date(at - 30 * 86_400_000).toISOString();
  /** @type {Record<string, number>} */ const out = {};
  for (const x of events) if (x.at >= since && Date.parse(x.at) <= at && x.difficulty?.mode !== "fixed" && x.ratingKey && x.durationSec) out[x.ratingKey] = (out[x.ratingKey] ?? 0) + x.durationSec;
  return out;
}

/**
 * Rebuild a rating record from the remaining activity (history removal, bfbg.50): replay every
 * rated song_play oldest-first through applyPlay at its own server time. A claimed guest rating
 * (claimSeed, kept since bfbg.50) is the starting point when present; an older claimed record
 * without a seed restarts from the plays but keeps claimedAt so the claim cannot repeat.
 * Returns null when nothing rated (and no claim) remains.
 * @param {any[]} events one athlete's remaining activity @param {number} now
 * @param {RatingRecord | null} [current] the stored record (only its claim is kept)
 */
export function replayRatings(events, now, current = null) {
  const claimed = current?.claimedAt ? { ratings: current.claimSeed ?? {}, playSeconds30d: {}, claimedAt: current.claimedAt,
    ...(current.claimSeed ? { claimSeed: current.claimSeed } : {}), updatedAt: current.claimedAt } : null;
  // A claim needs an account without ratings, so plays before it never moved the rating.
  const rated = events.filter((e) => e.kind === "song_play" && e.ratingKey && Array.isArray(e.sections) && e.sections.length && e.difficulty?.mode !== "fixed"
    && (!claimed || e.at >= claimed.claimedAt))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  /** @type {RatingRecord | null} */ let rec = claimed;
  for (const e of rated) {
    const at = Date.parse(e.at);
    rec = applyPlay(rec, e, { now: at, playSeconds30d: playSeconds30dAt(events, at) }).record;
  }
  if (!rec || (!Object.keys(rec.ratings).length && !rec.claimedAt)) return null;
  // Blend weights describe the last 30 days from now, as on a fresh play.
  return { ...rec, playSeconds30d: playSeconds30dAt(events, now) };
}

/** Public view: four ratings (R×100 for dev display is the client's job), blended, score. @param {RatingRecord | null} rec */
export function ratingView(rec) {
  const r = rec ?? emptyRecord();
  const b = blendScore(r.ratings, r.playSeconds30d ?? {}, { mostRecentKey: r.mostRecentKey });
  return { ratings: Object.fromEntries(RATING_KEYS.map((k) => [k, r.ratings[k] ? { R: r.ratings[k].R, sigma: r.ratings[k].sigma, sections: r.ratings[k].sections } : null])),
    playSeconds30d: r.playSeconds30d ?? {}, blended: b.blendedR, score: b.score0to100, updatedAt: r.updatedAt ?? null };
}

/** Adopt a guest's session ratings: once, only when the account has none; R ≤ 6.5, σ ≥ 0.5. @param {RatingRecord | null} rec @param {any} guest @param {number} now */
export function claimGuest(rec, guest, now) {
  if (rec && Object.keys(rec.ratings ?? {}).length > 0) return null;
  if (rec?.claimedAt) return null;
  const at = new Date(now).toISOString(); const ratings = {};
  for (const k of RATING_KEYS) {
    const g = guest?.[k]; if (!g) continue;
    const R = Number(g.R), sigma = Number(g.sigma), sections = Number(g.sections ?? 0);
    if (![R, sigma, sections].every(Number.isFinite)) continue;
    ratings[k] = { R: Math.min(6.5, Math.max(2, R)), sigma: Math.max(0.5, Math.min(1.5, sigma)), sections: Math.max(0, Math.min(10000, Math.floor(sections))), updatedAt: at };
  }
  if (Object.keys(ratings).length === 0) return null;
  // claimSeed lets a history removal replay plays on top of the claim (bfbg.50).
  return { ratings, playSeconds30d: {}, claimedAt: at, claimSeed: ratings, updatedAt: at };
}
