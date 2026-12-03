# aerobeat-bsgen-service

Turns a song request into playable AeroBeat charts, and keeps a durable cache of
everything it has generated.

## What this is

A service with two jobs:

1. **Serve cached charts.** A map generated before is returned instantly.
2. **Generate on demand.** A map never seen before is generated, gated, stored, and served.

The cache grows as a byproduct of normal use.

## The two decisions that shape everything

**Audio is transient; charts are the product.** A worker fetches audio, uses it to
generate, then discards it. The service stores a charts-only zip plus
`aerobeat-generation.json`, an audio manifest: where the client gets the original
audio, how to verify it, and the edits bsgen made (lead-in silence, gain). The client
replays those edits and rebuilds an importable package (`src/client/assemble.js`).
The same design covers BeatSaver, uploads and YouTube. The gate still checks the full
package with audio before anything is stored. This keeps the corpus at
a few gigabytes instead of ~140 GB, keeps CDN egress chart-sized rather than
master-recording-sized, and keeps the service out of audio distribution.

**Cache identity is per map, and includes the input digest.** A mapper can replace
their upload under the same map id. Keying on map id alone would serve charts built
from bytes that no longer exist. Keying on the archive digest turns that into a clean
miss; the freshness check reports `input_stale` instead of silently regenerating,
because the athlete asked for a specific map.

## Layout

```
src/domain/      identity, admission, errors — no dependencies, no I/O
src/seams/       the vendor interfaces (BlobStore, CatalogStore, QueueStore, ComputeRunner)
src/local/       local implementations: filesystem + JSON, used for tests and laptops
src/providers/   provider adapters (BeatSaver live, BeatSaver corpus mirror)
src/pipeline/    generation orchestration, audio extraction, acceptance gate
src/api/         HTTP handler shared by the Lambda adapter and the dev server
test/            node script tests, no framework
```

## The vendor seam

The service never imports an AWS SDK. It talks to four interfaces. An
`aerobeat-vendor-aws` package supplies AWS implementations later; `src/local/` supplies
the same contract today.

The local implementations are not a testing afterthought — they are the contract test
the AWS adapter must satisfy. `npm run check` asserts every local implementation
satisfies its interface.

Seams are shaped by product needs, not AWS's. No seam takes an ARN, a region, or a
partition key. A seam that starts to look like thin AWS types means the projection is
wrong.

## Acceptance gate

Every generated package passes AeroBeat's real intake before it is stored or served.
A structural JSON check is not sufficient: one passed archives that intake then
rejected, which cost a failed delivery.

`createAeroBeatGate()` shells into `aerobeat-web-vendor-beatsaver`'s
`scripts/e2e-inspect.mjs`. Tests inject fakes from `src/pipeline/gate.js`.

## Queue and leases

Generation takes minutes, so workers can die mid-run. Each work item carries a lease
with a fencing token. `complete` and `fail` reject a stale lease, which is what stops
two workers from both publishing a result for the same map. `heartbeat` extends a live
lease but will not resurrect a lapsed one.

## Tiers

Tiers change queue priority and daily allowance, never the code path. No signed-in
tier is excluded from cold generation. Guests read the cache but cannot trigger
generation. Playlists and batch upload are paid-only because one request can consume a
day's allowance.

## Running

```sh
npm test          # 46 cases, no network, no GPU
npm run check     # + seam and cross-repo taxonomy contract checks
```

Local API server, no AWS needed:

```sh
node scripts/serve.js --port 8080
curl 'localhost:8080/v1/maps/beatsaver/5aa2?stars=4&bsgenVersion=1.5.3&weightsHash=...'
```

Real generation on a GPU host:

```sh
node scripts/precompute.js --bsgen-root ~/bsgen-gpu/src \
  --python ~/bsgen-gpu/.venv/bin/python \
  --vendor-repo ~/aerobeat-web-vendor-beatsaver --ids 5aa2,25f
```

Volume runs use the local corpus mirror so they are offline and repeatable:

```sh
node scripts/stress.js --corpus /mnt/bsarchive/aerobeat-beatsaver-20261016 \
  --bsgen-root ~/bsgen-gpu/src --vendor-repo ~/aerobeat-web-vendor-beatsaver --count 200
```

## Status

Pre-AWS. Product logic, seams, local implementations, API handler, dev server, and
tests are in place and verified against real hardware: five real maps generated a full
star ladder and passed AeroBeat's own intake gate.

Not yet built, deliberately: AWS provisioning and `aerobeat-vendor-aws`,
multi-version corpus retention, playlist and batch endpoints. Those need Derrick.

See `aerobeat-docs/docs/architecture/generated-chart-service-api.md` for the client
contract.

## Setting up a GPU worker host

From a DSH host (not a Spark): `ops/setup-gpu-worker.sh derrick@<host> [dir]`.
Idempotent. Downloads wheels, Node, ffmpeg and rustup on the DSH host (the Sparks'
internet is slow) and copies them over; rebuilds bsgen's native rules for the target
CPU; copies model weights from this host's HF cache or `WEIGHTS_FROM` (default
cookie). It touches no GPU unless `GPU_CHECK=1`, which on a Spark needs a window from
the Spark Center Coordinator. Then on the host: `. ~/<dir>/env.sh` and
`node scripts/worker.js --bsgen-root ~/<dir>/bsgen --python ~/<dir>/.venv/bin/python ...`.
Verified 2026-11-29 on spark-a (aarch64, GB10).

## License

The code is [MIT](LICENSE), Copyright (c) 2026 Gambit Games LLC.

Third-party files keep their own licenses:

- bsgen, the chart generator, runs as a separate program and is not included here. Its fork `gambit-bsgen` is AGPL-3.0.
- BeatSaver maps and song audio belong to their authors and are not stored by this repo.

AeroBeat, the AeroBeat logo and AeroBeat art are trademarks of Gambit Games LLC. The open-source license covers the code only and grants no right to use the AeroBeat name or branding; forks must use a different name.

## Athlete features (2026-12-01)

- **Tiers v2:** picks (`POST /v1/picks`, daily cap in server settings), library, daily playlist + archive, For You, activity events (`POST /v1/activity`). Plan: `gambit-bsgen/.plans/2026-12-01-aerobeat-tiers-v2.md`.
- **Curation:** playlist drafts, mechanical checks (incl. chart sanity: notes within the audio, no empty difficulty), curator → reviewer → Derrick → scheduled hand-off, `themeNotes`. Runbook: `aerobeat-vendor-aws/ops/curation/README.md`.
- **Roles:** `admin`, `dev` (→ `devMode` in `/v1/me`); admin route `/v1/admin/athletes/:id/roles`.
- **Athlete rating:** song_play v2 sections update the rating (`src/domain/athlete-rating.js`, vendored from aerobeat-web-gameplay 21bdbf8); `/v1/rating`, `/v1/rating/claim`, `/v1/rating/history`.
- **Capture Data:** `POST /v1/captures {bytes}` → size-locked presigned upload; `complete` is idempotent; opt-out via `PUT /v1/me/prefs {captureOptOut}`.
- **Chart sanity in the pipeline:** small overshoots past the audio are trimmed; anything else fails the job.
- **My Music (paid):** a private song library from file uploads (size-locked presigned PUT, then `complete`) or YouTube links (home-network relay); each song is `upload:<sha256>` and its charts are shared by hash. Personal playlists shared with friends; limits in server settings (`music.*`); repeat copyright strikes return `uploads_disabled`. Routes `/v1/me/rights`, `/v1/music…`, audio via `GET /v1/maps/upload/:sha/audio`. Code: `src/domain/music.js`. Plan: `aerobeat-web-assembly/.plans/2026-12-02-my-music.md`.

## Fixed difficulty (isolated review contract)

`POST /v1/activity` (and the existing `/v1/plays` alias) accepts
`difficulty: {mode: "automatic"}` or
`difficulty: {mode: "fixed", level: "Easy" | "Normal" | "Hard" | "Expert" | "ExpertPlus"}`.
Omitting difficulty keeps Automatic behavior. Older string chart labels remain
accepted as Automatic activity metadata.

Fixed play requires the current stored account's `tier === "paid"`; a body tier or
`paid: true` grants nothing. Free fixed submissions return 403 before any activity
or rating write. `/v1/me` exposes the tier string, not a paid boolean.

Fixed runs still record exercise, minutes, scores, calories, streaks, workouts and
community activity. Supplied rating/sections never update adaptive ratings, section
counts or blend weights, and the response returns the current rating unchanged.
Later Automatic runs exclude fixed minutes from rating blend weights. Automatic
rating behavior is otherwise unchanged. This is handler/domain proof only; main
and production remain frozen pending parent integration and installed checks.

Playlist Options remain client-local by approved design: there are no server
Options calls and no customer need for a new endpoint or store. The host binds
Options to the actual `/v1/me` tier and serializes the per-song difficulty snapshot
into activity. Client integration makes a downgraded account's effective option
Automatic and handles the server's fixed-activity 403. Existing capture/region
preferences are unchanged.

## Playlist title metadata (isolated review contract)

`PATCH /v1/admin/playlists/:id` accepts exactly `{title: string}` for an
`approved`, `derrick_pending` or `scheduled` playlist. Existing admin authentication
and the `x-aerobeat-actor` audit convention apply. Titles are trimmed and must be
1–200 JavaScript string code units long. Unknown fields, including songs, status,
date, checks and evidence, return 400. Missing playlists return 404.

Success returns 200 with the full admin playlist. Only its title and one appended
log entry change: the entry records `oldTitle`, `newTitle`, actor (`by`), time (`at`)
and unchanged `from`/`to` status. Songs, maps, order, date/calendar, checks, review
evidence and all other fields stay unchanged. An identical trimmed title returns
200 without a write or log entry. This is not a draft-replacement or song-metadata
route. Main/API/deployment remain frozen; six pending production renames stay held
until authorized deployment and installed proof.

## Playlist check network budget

Mechanical checks run independent songs concurrently and keep report rows in playlist
order. A chart lookup error produces a failed `chart ready` row, not a passing check
or a missing-chart assumption. Other song checks still run.

`createBeatSaverProvider({ timeoutMs, attempts, resolveTimeoutMs })` defaults to
30 seconds per attempt and three attempts for workers, with no overall resolve cap.
Optional `resolveTimeoutMs` shares one deadline across metadata, archive, response
bodies and retry backoff for each lookup; it does not reset on retry. Each attempt
also has its own `timeoutMs` limit. The complete archive is still fetched and its
SHA-256 remains the cache identity. The AWS API selects 8 seconds per attempt,
two attempts, and a 20-second overall resolve budget (see the vendor README).

## Age corrections and teen safety

`PUT /v1/me/age {month, year, day?}` can be repeated after account setup. A supplied
day must be an integer valid for that Gregorian month and year, including leap years;
explicit `day: null` is invalid. Age bands still use the conservative month-based
boundary, even when a day is supplied. The submitted year is never stored or returned.
Only the age band, the existing derived `adultFrom` month for teens, and an optional
`birthday: {month, day}` are retained.

Own `GET /v1/me` returns `birthday: {month, day}` when known, otherwise `birthday: null`.
Birthday data is absent from friends profiles, feeds and community responses. Legacy
month/year-only calls remain supported: a known birthday survives only when the
submitted month matches; changing the month clears it. No day is invented and there
is no separate birthday-clear operation.

Repeating an answer preserves the handle, friend code, profile identity and athlete
preferences. Band changes are logged as `audit#…` social items containing only the
old/new bands and time.

An adult-to-teen correction locks handle search and score sharing off, cancels
active and pending SMS opt-in (retaining the existing consent proof), and turns off
all social email except friend requests. Queued alerts recheck the current teen
rules before sending. Becoming adult does not turn sharing or notifications back
on automatically. Under-13 corrections use account removal and delete the social
profile, unique keys and friend graph. Guest play remains available.

## Notification delivery

Email and SMS delivery default to OFF. The dispatcher rechecks current preferences
and age rules before sending, and holds email without `notify.postalAddress`.
Store the complete mailing address only in live settings; never copy it into
source, fixtures, screenshots or logs.

Email has a lightweight AeroBeat HTML view and a plain-text alternative. The HTML
uses one labelled Open AeroBeat button, a labelled Unsubscribe link for social
alerts, and a small grey two-line mailing footer: “AeroBeat by Gambit Games LLC”,
then the complete street/city/state/postal address without repeating the company.
The wordmark is one blue. Legally required notices retain their complete text
and omit the social unsubscribe link. Both formats go through the
injected `email.send(to, subject, text, unsubscribeUrl, html)` adapter. A permanent
`email_suppressed` result drops that row; other provider errors retain it for retry.
The AWS adapter checks SES bounce/complaint suppression before every send.

## Ordinary reports and Friends conduct

`POST /v1/reports` accepts anonymous content reports as well as the existing
signed-in `{athlete, reason}` safety report. Content reports use:

```json
{"category":"broken","details":"What went wrong","context":{"playlistSource":"beatsaver","playlistId":"123","songKeys":["beatsaver:abc"]},"contact":{"name":"Optional","email":"optional@example.test"}}
```

Categories are `offensive`, `broken`, or `other`. Details are required (maximum
4000 characters). Context/contact are optional: locator strings are at most256
characters, at most 20 song keys; names 100 and emails 254 characters. Optional contact
is for follow-up, not account identity or marketing consent. Content returns only
`{reported:true,id}`; legacy reports retain `{reported:true}` and authenticated
reporters retain the existing shared20/day cap. Mixed legacy/content bodies are
invalid. Both use the existing admin report list, not a separate queue.

Admin `POST /v1/admin/reports/:id` still accepts `status` (`open`, `actioned`,
`dismissed`). A closed decision is final and cannot be reopened by retries.
Generic action/dismissal never punishes an athlete. Explicit
`{decision:"uphold_handle",reason:"..."}` (implied actioned status) confirms the
original reported handle; `{decision:"reporter_abuse",reason:"..."}` confirms abuse
by an authenticated reporter. The authenticated admin identity is recorded; a body
or spoofed actor header cannot supply it. Old closed reports cannot gain strikes.

Offensive-handle intake captures the actual full handle and its change timestamp.
An upheld decision resets only that still-matching handle, never a later safe
rename. Multiple reports of the same handle/generation count once. Confirmed
original conduct still counts if the athlete renamed before review. Historical
reports without a captured handle cannot be newly upheld as handle conduct.

The first two strikes produce in-game inbox warnings; the third restricts Friends
requests/acceptance, invites/code lookup, discovery, new sharing and reactions.
Own Friends profiles include `moderation:{strikes,warnings,restricted}`. Standing
survives Friends toggles and social-data reset. Decline/block/remove, reports, safe
rename, privacy controls, fitness/ratings, private music and existing shared-playlist
access remain available. Existing shares can be removed without creating new ones.
No moderation effect changes copyright standing or enables email/SMS delivery.

Handle filtering uses the pinned449-entry MIT English dataset and exact candidate
policy documented in `src/data/handle-filter/README.md`; the complete upstream
license is retained. Reserved service identities remain a separate existing rule.

Local validation: `npm run check` passed269/269, including132 checks over104 actual
loopback requests through the product handler/domain/file stores. This is source-runtime
proof, not installed acceptance.

Installed proof on December3 used the API owner's cleared service
`f088ab941e7b7bab53c8ac63f6d62bae71f035bd`, vendor
`be2fc958117616db31f269008e4e7ff90648c74d`, template58 (owner guard244/244):

- Report/moderation HTTP:152 successful checks over111 requests. A script-only
  object-key-order assertion was corrected with fresh fixtures; failed evidence retained.
- Actual unchanged public client3f2cd84:53 checks,28 runner and79 browser API requests.
  Real mouse Report, actual safe replacement and restricted Send request all passed.
- Explicit reporter abuse:36 checks/21 requests. Only its actual reporter received
  one strike/warning; the target's profile and inbox stayed unchanged.
- Installed filter:12 checks/5 requests. Before first assignment, profanity produced
  the exact filter error without starting cooldown; Scunthorpe was accepted.
- Independent public website form:24/24, one browser POST and five direct API calls,
  including real admin read/close and cleanup. Website proof is committed at11a6868.

All owned Cognito fixtures and registered Dynamo keys were deleted and read-confirmed
absent. Counters include already-absent registered keys, not just pre-existing rows.
No global settings, foreign users, dispatch or copyright standing changed. No upload
success is claimed. Actual logs/results remain under `.tmp/evidence/`; the owning plan
names each run. Three parent-inspected first-candidate screenshots and their manifest
are retained in `test/evidence/reports-moderation-2026-12-03/`. They are functional
witnesses, not approved designs or pixel-diff passes. Legacy status-text clipping is
nonblocking follow-up da54-43c; the rare conditional-profile-write race is da54-fpn.

The real runner is `scripts/e2e-reports-moderation-public.mjs`. It uses genuine issued
Cognito identities and protects admin review with the owned canonical tier, not mocked
claims or Cognito groups. Commands require the explicit owned-fixture approval below;
only run against the API owner's cleared target.
The pin recorded by this runner is owner-supplied, not independently read deployment
metadata. Choose one mode; with no mode it runs the report/moderation HTTP suite:

```sh
export AWS_PROFILE=aerobeat AWS_REGION=us-east-1 AEROBEAT_OWNED_ADMIN_BOOTSTRAP=1
# Each line is a separate mode, not a reason to rerun the entire suite.
AEROBEAT_REPORTER_ABUSE_ONLY=1 node scripts/e2e-reports-moderation-public.mjs
AEROBEAT_HANDLE_FILTER_ONLY=1 node scripts/e2e-reports-moderation-public.mjs
AEROBEAT_REPORTS_UI=1 AEROBEAT_E2E_BROWSER_WS="$ASSIGNED_WS" node scripts/e2e-reports-moderation-public.mjs
```

UI mode connects only to the explicitly assigned existing software browser; it never
launches or falls back locally. Secure a fresh coordinated window before using it.
The completed Spark-B browser, scope, port, profile and tunnel were verified stopped;
its native claim was released early at10:49. Birthday/privacy-new-client acceptance
still awaits Integration's separate published0.1.3 target. Email/SMS remainOFF.

## Copyright notices (DMCA)

`src/domain/dmca.js` handles a copyright notice from intake to restore. The plan is in `aerobeat-web-assembly/.plans/2026-12-02-dmca-tombstone.md`.

1. **Record the notice.** `POST /v1/admin/dmca/notices` takes the claimant, the work, and the items named in the notice: songs (`beatsaver:<id>`, `youtube:<id>`, `upload:<sha256>`) or AeroBeat playlist ids.
2. **Preview it.** `GET …/:id/plan` is a dry run. It lists the songs, the objects to delete, the playlists, each calendar day with its replacement, the people to notify and the strikes. It changes nothing.
3. **Act on it.** `POST …/:id/action` does the following:
   - tombstones each song (charts deleted, regeneration and re-upload blocked) and deletes library audio;
   - removes every AeroBeat playlist containing a removed song;
   - re-points today and future calendar days to the least recently released clean archive playlist that wasn't on the calendar within 14 days;
   - gives every uploader a strike;
   - sends inbox messages, plus a held email to each uploader.
4. **Handle a counter-notice.** `POST …/:id/counter` pauses the strike and sets the restore date (10 business days). The nightly `POST /v1/admin/dmca/run` restores the material unless `…/lawsuit` was recorded.

A notice that fails §512(c)(3) is closed with `POST …/:id/reject {reason}`.

What athletes see:
- A removed playlist comes back from `GET /v1/playlists[/:id]` as `{removed, replacement, songs: []}`.
- The daily carries `swapped: true` when today was re-pointed.
- `GET /v1/inbox` lists messages; `POST /v1/inbox/:id/read` marks one read.

Settings: `dmca.strikeLimit` (3), `dmca.strikeWindowDays` (365), `dmca.counterBusinessDays` (10), `dmca.replacementGapDays` (14).
