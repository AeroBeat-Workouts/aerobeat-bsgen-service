# Queue position and ETA for queued conversions

Status: source complete, review in progress. No deployment. Bead `aerobeat-web-assembly-0h53s` (blocks `ly76e`, related `la63h`). Lead pico/session-10d11a53-4fe0-41b0-8199-b5b15254ce3e; Coordinator bb75 (pico/session-bb753827-0df8-4e8c-ab91-f9a08e21b1d1); integration and deployment by API Lead a647 after bb75's GO.

Derrick, 5:20 PM ET Dec 21: "lets get a new lead on the server changes to make the queue position known, we can likely use that to draw an estimation on when the conversion will be completed by."

## What it does

While a song waits to be converted, the 202 responses from `POST /v1/picks` and `POST /v1/requests`, and the poll `GET /v1/requests/:id`, now include:

- `queuePosition`: the song's place in line (1 means next). It is null while the song is being converted and null for priority-zero backfill.
- `etaSecondsMin` and `etaSecondsMax`: a time range. `etaSeconds` is the midpoint.

Unknown values are null. Done and failed responses are unchanged. The client (ly76e) already shows "#N · about M–K min" from these fields.

## How

- `src/domain/queue-estimate.js` keeps one cached snapshot of the queue per API process. It refreshes the snapshot at most every 30 s, and only when a queued job is asked about. Polls never scan.
- Position follows the claim order: higher priority first, then oldest. Exact ties break by id. Only athlete jobs (priority ≥ 1) count. Backfill uses a different Spark order and never goes ahead of athletes.
- The time range uses the jobs ahead, the workers busy now, the completions in the last 15 minutes and measured run times. Run times come from new `leasedAt` and `doneAt` stamps on queue rows; the default is 60–180 s. Start-up (120–420 s) is added only when nothing is running and nothing finished recently.
- A snapshot older than 2 minutes returns nulls. If nothing is running, nothing finished and work has waited over 20 minutes, the workers look offline: the position is kept and the time is null.
- Vendor (aerobeat-vendor-aws): the claim sets `leasedAt` and complete sets `doneAt`; the fence is unchanged. A new `listSummary()` runs a projected, eventually consistent scan with no payloads. The Lambda wires `queueEstimate` into `createApi`.

## Results

- Commits: service `97fa917` and `87a9445` (overlay); vendor `f51dabf`. Branch `review/0h53s-queue-eta` in both repos.
- Spark-D, CPU only, under bb75's claim. Service suite: 435/453; the 18 failures match an origin/main baseline in the same environment. Vendor suite: 179/180; the 1 failure is also in the baseline. All 19 new cases pass. The cases cover ties, live and expired leases, joined, done, failed, backfill, stale and offline data, and the single cached scan.
- Bundle overlay `ops/queue-eta-overlay/` applied to a647's profile-4dmr8 `index.mjs` (sha d5737457…) gives sha 08d297c7…; the bundle check passed 9/9.
- Handoff sent to a647 at 6:43 PM ET.

## Remaining

- Fresh independent review (in progress).
- a647: candidate integration, then deployment after bb75's GO. Workers start writing `leasedAt` and `doneAt` when their code is next published. Until then the defaults apply.

## Review follow-ups (Dec 21, 7:55 PM ET)

The independent review verdict was GO WITH FOLLOW-UPS. These changes are now on the branch:

- Separate lines per worker pool. BeatSaver jobs (taken by Sparks) and other athlete jobs (taken by EC2) are counted separately. `listSummary` now also returns `provider`.
- No waiting on a refresh. Once a snapshot exists, requests get the old one while a new one builds in the background. The first request in a process waits at most 300 ms.
- EC2 start-up time (2–7 min) applies only to non-BeatSaver work.
- A run longer than usual shows no time instead of a stuck "0–30 s".
- The comment no longer says a projected scan is cheaper. DynamoDB bills full rows either way.
- The workers write `leasedAt`/`doneAt` only after the claim/complete change ships in the worker build. That build comes from the vendor Spark-first lineage, so the vendor commit is also on `review/0h53s-queue-eta-9c93t`, which is based on `origin/review/9c93t-cpu-covers`.

Left as accepted nits:
- Failed runs don't add to recent throughput, so the estimate is a little cautious.
- Spark time spent on backfill is not counted.
- The estimate scan is separate from the existing EC2-launch scan.

Spark-D results:

| Suite | Result | Notes |
|---|---|---|
| Service | 440/458 | The same 18 failures as the origin/main baseline; all 21 queue-estimate cases pass. |
| Vendor, main base | 179/180 | The 1 failure is also in the baseline. |
| Vendor, 9c93t base | 266/281 | The same 15 failures as the 9c93t baseline; 3 new cases pass. |
| Bundle overlay | 9/9 | Output index.mjs sha256 is bcd4ac0a…e5fe. |

## Honest estimate (Dec 22, built offline, not deployed)

Bead: aerobeat-web-assembly-0h53s.1. bb75 approved the build at 1:12 PM ET; deploy needs a separate GO.

**Why:** live map 10002 was first estimated at 83-151 s and took about 482 s more. It was queued at 1:00:47 PM ET, an EC2 g5.xlarge launched at 1:01:02, and it was first seen leased at 1:04:32: about 225 s after queueing. A cold start is very likely but not proven.

**What changed (estimator only):**
- Start-up time (2-7 min) applies to all athlete jobs when no worker is active, less the time the job has waited.
- One conversion is 88-300 s.
- A running job whose worker recorded no start shows no time.
- New field `etaOverdue`: true, with null times, when a run passes 300 s or no worker starts within 7 min. Otherwise false.
- Learning from recorded runs is off until rows record the worker pool. Only some workers write timestamps, so Spark runs would skew EC2 estimates.
- Retried jobs and backfill later requested by an athlete keep an old `enqueuedAt`, so their earlier wait is not counted.

**Provisional numbers:** 88 s is the p25 of 13 Spark families from the Daily pilot, not athlete jobs. 300 s rests on one live run. 2-7 min is a guess checked against one start.

**Spark-D results:** service 447/465 (same 18 failures as origin/main, rerun today); vendor 179/180 (known failure); bundle 12/12.

**Artifact:** `artifacts/honest-eta-on-a9320e32/index.mjs`, sha256 0cd0203000e3cf09fe8f5517d2360670580752232ff956665d0abdaeb28a7b17. Base and rollback: a9320e32 (ZIP eeb233d4).

## Slow POST (Dec 22)

The dd91651 live recheck (map 1000c) was inconclusive: the POST took 20.3 s and the probe stopped at 20 s. a647 restored 591d6857.

| Step (PM ET) | 10002, build 591d6857 | 1000c, build a9320e32 |
|---|---|---|
| Lambda start to job queued | 0.4 s | 0.4 s |
| Job queued to EC2 launch line | 15.3 s | 19.0 s |
| Launch line to end (estimate, response) | 0.3 s | 0.9 s |

**Cause:** the POST waits for `onQueued` -> `ensureWorker()`: launch lease, full queue scan alongside DescribeInstances, DescribeSubnets, then RunInstances for each type and zone until one has room. Which of these is slow is not measured.

**Done offline:** POSTs no longer scan or wait for the estimate (`wait: false`); polls supply it. This saves under 1 s on the runs above. It does not fix the slow launch step.
**Artifact without a launch fix:** `artifacts/combined-on-591d6857/index.mjs`, sha256 bc8dd4fc135ec711eda48b2273168f14c9f5f4e5b344cc9bd70c08cd4c384f6d. Not deployed. Service 448/466 (same 18 baseline failures), bundle 16/16.

## Fast POST: launch from the recheck (Dec 22, offline, not deployed)

Requests queue the job and answer. Only the existing one-minute `queue-recheck` event launches EC2 for athlete work. This also covers My Music uploads. The high start-up time is now 480 s, to include up to 60 s of launch delay.

**Live rule (a647):** enabled, 60/60 deliveries succeeded 12:27-1:26 PM ET. Delivery does not prove the handler completed.

**Retry limits:** a missed recheck, or one that fails before trying EC2, is retried a minute later. Once a RunInstances call has been tried, a failure waits for the five-minute launch lease. That is existing behaviour and prevents duplicate workers. The 480 s maximum does not cover that case; the job then shows `etaOverdue`.

**Results (Spark-D):** service 448/466 and vendor 9c93t 272/287, both with the same failures as their baselines (18 and 15); bundle 21/21.

**Artifact:** `artifacts/fast-post-on-591d6857/index.mjs`, sha256 8e325cd55171c61fa61f189a28f4b9f8b61402fa880bd511254c6c43ba5adda2. Base and rollback: 591d6857 (ZIP 554ad757). Replaces bc8dd4fc and 0cd02030.

**Vendor note:** 24c0e97 already contained the `provider` projection; cb3537a does not need cherry-picking onto it.
