// @ts-check
// Server side of the athlete rating: apply a song_play's sections to the stored rating.
// The math is the shared pure module (vendored, see athlete-rating.js).
import { newRating, updateRating, inflateIdle, blendScore, guardSongRating } from "./athlete-rating.js";
import { RATING_KEYS } from "./activity.js";

/** @typedef {{R: number, sigma: number, sections: number}} Rating */
/** @typedef {{ratings: Record<string, Rating & {updatedAt?: string}>, playSeconds30d: Record<string, number>, mostRecentKey?: string, claimedAt?: string, updatedAt?: string}} RatingRecord */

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
  const idleDays = prev?.updatedAt ? (ctx.now - Date.parse(prev.updatedAt)) / 86_400_000 : 0;
  let cur = prev ? inflateIdle({ R: prev.R, sigma: prev.sigma, sections: prev.sections }, idleDays) : newRating();
  const before = cur.R, start = cur;
  let elapsed = 0;
  for (const sec of event.sections) { cur = updateRating(cur, sec, { sessionMinutes: elapsed / 60 }); elapsed += (event.durationSec ?? 0) / event.sections.length; }
  // bfbg.49: skip a near-zero song, cap one song's drop at 0.5, floor at Easy (same rule as the game).
  cur = guardSongRating(start, cur, event.sections.filter((/** @type {any} */ sec) => sec.notes >= 6));
  const at = new Date(ctx.now).toISOString();
  const record = { ...r, ratings: { ...r.ratings, [key]: { ...cur, updatedAt: at } }, playSeconds30d: ctx.playSeconds30d, mostRecentKey: key, updatedAt: at };
  return { record, before, after: cur.R };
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
    ratings[k] = { R: Math.min(6.5, Math.max(0, R)), sigma: Math.max(0.5, Math.min(1.5, sigma)), sections: Math.max(0, Math.min(10000, Math.floor(sections))), updatedAt: at };
  }
  if (Object.keys(ratings).length === 0) return null;
  return { ratings, playSeconds30d: {}, claimedAt: at, updatedAt: at };
}
