// @ts-check
// Queue position and a time range for a queued conversion (Bead aerobeat-web-assembly-0h53s).
//
// The athlete sees "#N · about M–K min" while a song is converted. Polls must stay
// cheap, so this module never scans the queue for a request. It keeps one cached snapshot
// of the whole queue and rebuilds it, at most every `refreshMs`, when a request needs it.
// Each job's own state still comes from its fresh read; the snapshot only supplies the
// jobs that are ahead and the recent worker history.
//
// Position follows the claim order: priority descending, then the oldest enqueuedAt
// (id breaks exact ties). It is counted per worker pool. Athlete jobs (priority >= 1)
// are the foreground pool, split by provider: Sparks take BeatSaver jobs, EC2 takes the
// rest (and helps with BeatSaver), so each kind only counts its own kind ahead.
// Priority-zero backfill is claimed by Sparks in a different order, never ahead of
// athletes, so it gets no position.
//
// The time range uses the jobs ahead, the workers busy now and one song's run time.
// When no worker is active it adds start-up time, less the time this job has waited.
// Unknown parts are null: a stale snapshot hides both values, workers that look offline
// hide the time, and so does a running job whose worker did not record its start.
// `etaOverdue: true` (times null) means the usual time has passed: a run longer than
// the high run time, or no worker started within the high start-up time.
//
// Requests never wait on a refresh once a snapshot exists: the old one is served and
// the refresh runs in the background. The first request in a process waits at most
// `firstWaitMs` (3 s: a full-table scan takes longer than a few hundred ms, and Lambda
// freezes background work between requests, so a short wait leaves every early poll null). Note a projected Scan still reads (and is billed for) whole rows.

/** @typedef {{id: string, state: string, priority?: number, enqueuedAt?: string, leaseExpiresAt?: number, leasedAt?: number, doneAt?: number, provider?: string, attempts?: number, payload?: {purpose?: string} | null}} QueueRow */
/** @typedef {{queuePosition: number | null, etaSeconds: number | null, etaSecondsMin: number | null, etaSecondsMax: number | null, etaOverdue: boolean}} QueueEstimate */

const UNKNOWN = Object.freeze({ queuePosition: null, etaSeconds: null, etaSecondsMin: null, etaSecondsMax: null, etaOverdue: false });

/**
 * @param {{
 *   list: () => Promise<QueueRow[]>,
 *   get?: (id: string) => Promise<QueueRow | null>,
 *   now?: () => number,
 *   refreshMs?: number,
 *   maxAgeMs?: number,
 *   runtimeSeconds?: [number, number],
 *   startupSeconds?: [number, number],
 *   throughputWindowMs?: number,
 *   runtimeWindowMs?: number,
 *   offlineAfterMs?: number,
 *   firstWaitMs?: number,
 *   learn?: boolean,
 *   log?: (message: string) => void,
 * }} options
 * runtimeSeconds: one song's full conversion [low, high].
 *   PROVISIONAL: 88 s is the p25 of 13 Spark GPU families; 300 s rests on a single live
 *   run (map 10002, about 289 s, Dec 22), probably on EC2.
 * startupSeconds: time for a worker to start [low, high] when none is active.
 *   PROVISIONAL: a guess of 2-7 min, checked against one start of about 225 s (same run),
 *   plus up to 60 s because the one-minute queue recheck launches EC2, not the request.
 * learn: use recorded run times and completions for run time and worker count. Off until
 *   rows record the worker pool: only some workers write timestamps, so fast Spark runs
 *   would make EC2 estimates far too short.
 */
export function createQueueEstimator({
  list, get, now = Date.now, refreshMs = 30_000, maxAgeMs = 120_000,
  runtimeSeconds = [88, 300], startupSeconds = [120, 480],
  throughputWindowMs = 15 * 60_000, runtimeWindowMs = 2 * 60 * 60_000, offlineAfterMs = 20 * 60_000, firstWaitMs = 3000, learn = false,
  log = () => {},
}) {
  /** @typedef {{waiting: QueueRow[], busy: number, completions: number, runtime: [number, number]}} PoolStats */
  /** @type {{at: number, pools: Record<string, PoolStats>} | null} */
  let snapshot = null;
  /** @type {Promise<void> | null} */
  let refreshing = null;
  let lastAttempt = -Infinity;

  async function rebuild() {
    const at = now();
    lastAttempt = at;
    const all = (await list()).filter(foreground);
    /** @type {Record<string, PoolStats>} */ const pools = {};
    for (const name of ["beatsaver", "other"]) pools[name] = stats(all.filter((r) => pool(r) === name), at);
    snapshot = { at, pools };
  }

  /** @param {QueueRow[]} rows @param {number} at @returns {PoolStats} */
  function stats(rows, at) {
    const waiting = rows.filter((r) => eligible(r, at)).sort(claimOrder);
    const busy = rows.filter((r) => r.state === "leased" && Number(r.leaseExpiresAt ?? 0) > at).length;
    const done = rows.filter((r) => r.state === "done" && Number.isFinite(r.doneAt));
    const completions = done.filter((r) => at - Number(r.doneAt) <= throughputWindowMs).length;
    const runs = done
      .filter((r) => Number.isFinite(r.leasedAt) && at - Number(r.doneAt) <= runtimeWindowMs && Number(r.doneAt) > Number(r.leasedAt))
      .map((r) => (Number(r.doneAt) - Number(r.leasedAt)) / 1000)
      .sort((a, b) => a - b);
    // Three measured runs give a usable spread; fewer keep the configured range.
    const runtime = /** @type {[number, number]} */ (learn && runs.length >= 3 ? [quantile(runs, 0.25), quantile(runs, 0.75)] : runtimeSeconds);
    return { waiting, busy, completions, runtime };
  }

  /** Refresh when due, in the background. A failed rebuild keeps the previous snapshot until it is too old. */
  async function current(wait = true) {
    // A POST must answer fast: use what this process has, start no scan. Polls refresh.
    if (!wait) return snapshot && now() - snapshot.at <= maxAgeMs ? snapshot : null;
    if ((!snapshot || now() - snapshot.at >= refreshMs) && now() - lastAttempt >= refreshMs) {
      refreshing ??= rebuild().catch((e) => log(`queue estimate refresh failed: ${e instanceof Error ? e.message : String(e)}`)).finally(() => { refreshing = null; });
    }
    // No usable snapshot (cold container, or one too old because Lambda froze the
    // background refresh): wait briefly for the scan rather than answer null.
    if ((!snapshot || now() - snapshot.at > maxAgeMs) && refreshing) {
      /** @type {ReturnType<typeof setTimeout> | undefined} */ let timer;
      await Promise.race([refreshing, new Promise((done) => { timer = setTimeout(done, firstWaitMs); })]);
      clearTimeout(timer);
    }
    return snapshot && now() - snapshot.at <= maxAgeMs ? snapshot : null;
  }

  return {
    /**
     * Estimate for one job. `item` is the job's fresh queue row when the caller already
     * read it; otherwise it is read once by id. Never throws.
     * `wait: false` never scans or waits; without a usable snapshot the fields are null.
     * @param {{jobId: string, state: string, item?: QueueRow | null, wait?: boolean}} job
     * @returns {Promise<QueueEstimate | null>} null for finished or failed jobs (no fields)
     */
    async estimate({ jobId, state, item, wait }) {
      if (state !== "queued" && state !== "leased") return null;
      try {
        const row = item ?? (get ? await get(jobId) : null);
        if (!row || !foreground(row)) return { ...UNKNOWN };
        const snapshotNow = await current(wait);
        if (!snapshotNow) return { ...UNKNOWN };
        const kind = pool(row);
        const snap = snapshotNow.pools[kind];
        const at = now();
        const [runLow, runHigh] = snap.runtime;
        const recent = learn ? Math.round((snap.completions / (throughputWindowMs / 1000)) * ((runLow + runHigh) / 2)) : 0;
        const workers = Math.max(1, snap.busy, recent);
        const idle = snap.busy === 0 && snap.completions === 0;
        if (row.state === "leased" && Number(row.leaseExpiresAt ?? 0) > at) {
          // Running now: no place in line; time left is the run time minus elapsed.
          if (!Number.isFinite(row.leasedAt)) return range(null, null, null); // start not recorded
          const elapsed = Math.max(0, (at - Number(row.leasedAt)) / 1000);
          if (elapsed > runHigh) return { ...range(null, null, null), etaOverdue: true };
          return range(null, Math.max(0, runLow - elapsed), Math.max(30, runHigh - elapsed));
        }
        const ahead = snap.waiting.filter((r) => r.id !== row.id && claimOrder(r, row) < 0).length;
        const position = ahead + 1;
        // A retried job, or backfill an athlete has since asked for, keeps its first
        // enqueuedAt, so this athlete's wait is unknown: count none.
        const oldRow = Number(row.attempts ?? 0) > 0 || row.payload?.purpose === "backfill";
        const enqueued = oldRow ? NaN : Date.parse(String(row.enqueuedAt));
        const waited = Number.isFinite(enqueued) ? Math.max(0, (at - enqueued) / 1000) : 0;
        if (idle && waited > startupSeconds[1]) return { ...range(position, null, null), etaOverdue: true };
        // Other work has waited far past a start-up: workers look offline.
        const stuck = snap.waiting.some((r) => r.id !== row.id && at - Date.parse(String(r.enqueuedAt)) > offlineAfterMs);
        if (idle && stuck) return range(position, null, null);
        const startup = idle ? startupSeconds.map((t) => Math.max(0, t - waited)) : [0, 0];
        // Depends only on the line and the job's own row, never on the snapshot's age,
        // so every container gives the same answer for the same line.
        // It falls as jobs ahead finish; a running job counts down from its leasedAt.
        const low = startup[0] + Math.floor(ahead / workers) * runLow + runLow;
        const high = startup[1] + (Math.ceil(ahead / workers) + 1) * runHigh + (snap.busy > 0 ? runHigh : 0);
        return range(position, low, high);
      } catch (e) {
        log(`queue estimate failed: ${e instanceof Error ? e.message : String(e)}`);
        return { ...UNKNOWN };
      }
    },
  };
}

/** Athlete jobs. Priority-zero backfill belongs to the Spark backfill pool. @param {QueueRow} r */
function foreground(r) { return Number(r.priority ?? 0) >= 1; }

/** Worker pool by provider: Sparks claim BeatSaver; everything else needs EC2. @param {QueueRow} r */
function pool(r) { return r.provider === "beatsaver" ? "beatsaver" : "other"; }

/** Claimable now: queued, or leased with a lapsed lease. @param {QueueRow} r @param {number} at */
function eligible(r, at) { return r.state === "queued" || (r.state === "leased" && Number(r.leaseExpiresAt ?? 0) <= at); }

/** The claim order, with id as a stable tie-break. @param {QueueRow} a @param {QueueRow} b */
export function claimOrder(a, b) {
  return Number(b.priority ?? 0) - Number(a.priority ?? 0)
    || String(a.enqueuedAt ?? "").localeCompare(String(b.enqueuedAt ?? ""))
    || String(a.id).localeCompare(String(b.id));
}

/** @param {number[]} sorted @param {number} q */
function quantile(sorted, q) {
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  return sorted[lo] + (sorted[Math.ceil(i)] - sorted[lo]) * (i - lo);
}

/** @param {number | null} position @param {number | null} low @param {number | null} high @returns {QueueEstimate} */
function range(position, low, high) {
  if (low === null || high === null) return { queuePosition: position, etaSeconds: null, etaSecondsMin: null, etaSecondsMax: null, etaOverdue: false };
  const min = Math.round(low), max = Math.max(min, Math.round(high));
  return { queuePosition: position, etaSeconds: Math.round((min + max) / 2), etaSecondsMin: min, etaSecondsMax: max, etaOverdue: false };
}
