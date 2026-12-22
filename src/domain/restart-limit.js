// @ts-check
// How often a finished job may be started again by players. The job is shared by
// everyone who asks for the song, so the limit is shared too. Joining live work
// is not a restart. Each restart is another paid worker run.

export const RESTART_WINDOW_MS = 24 * 60 * 60_000;
export const RESTART_SETTING = "conversion.restartsPerDay";
export const DEFAULT_RESTARTS = 3;

/** A stored setting, or the default if it is missing or not a whole number >= 0. @param {unknown} value */
export function restartLimit(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : DEFAULT_RESTARTS;
}

/**
 * The restart history to store with this restart, or a `restart_limited` error.
 * @param {{id: string, restarts?: number[]}} job restarts are epoch ms
 * @param {number} limit @param {number} [now]
 * @returns {number[]}
 */
export function admitRestart(job, limit, now = Date.now()) {
  const recent = (job.restarts ?? []).filter((t) => t > now - RESTART_WINDOW_MS).sort((a, b) => a - b);
  if (recent.length < limit) return [...recent, now];
  // With a limit of 0 no time can be promised.
  const retryAt = limit > 0 ? recent[recent.length - limit] + RESTART_WINDOW_MS : null;
  throw Object.assign(new Error("This song could not be prepared after several tries. Try again later."), { code: "restart_limited", jobId: job.id, retryAt });
}
