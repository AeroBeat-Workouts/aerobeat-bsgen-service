// @ts-check
const MILESTONES = [10, 25, 50, 75, 100];

/** Cumulative points for level 1–100. @param {number} level */
export function levelThreshold(level) {
  // 177307.5 points per reference song. Keep the entire curve integral until rounding.
  const denominator = 2 * 90 ** 2;
  const numerator = 354615 * (2 * (level - 1) * 90 ** 2 + 426 * Math.max(0, level - 10) ** 2);
  const whole = Math.floor(numerator / denominator);
  const remainder = numerator % denominator;
  return remainder > denominator / 2 || (remainder === denominator / 2 && whole % 2 === 1)
    ? whole + 1 : whole;
}

/** @param {number} points */
export function levelForPoints(points) {
  let level = 1;
  while (level < 100 && points >= levelThreshold(level + 1)) level++;
  return level;
}

/** @param {readonly import('./activity.js').ActivityEvent[]} events One athlete's stored activity. */
export function lifetimeProgress(events) {
  const seen = new Set();
  /** @type {Record<number, string>} */
  const earnedAt = {};
  let points = 0;
  let next = 0;
  // Stored timestamps are UTC ISO strings. Leave the caller's history in its original order.
  for (const event of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
    if (event.kind !== 'song_play' || event.completed !== true || event.partial) continue;
    const score = event.score?.points;
    if (score === undefined || !Number.isFinite(score) || score < 0 || score > 1e9) continue;
    const key = event.completionId ? `completion:${event.completionId}` : `event:${event.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    points += score;
    while (next < MILESTONES.length && points >= levelThreshold(MILESTONES[next])) {
      earnedAt[MILESTONES[next]] = event.at;
      next++;
    }
  }
  return { points, level: levelForPoints(points), earnedAt };
}
