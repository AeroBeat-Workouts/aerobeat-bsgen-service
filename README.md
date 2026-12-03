# aerobeat-bsgen-service

Turns a song request into playable AeroBeat charts, and keeps a durable cache of
everything it has generated.

## What this is

A service with two jobs:

1. **Serve cached charts.** A map generated before is returned instantly.
2. **Generate on demand.** A map never seen before is generated, gated, stored, and served.

The cache grows as a byproduct of normal use.

## The two decisions that shape everything

**Legal rollout hold:** shared song audio is implemented but defaults **OFF**.
`createPipeline` and `createMusic` accept `sharedSongAudio: true` only for explicit
approved tests. AWS wiring reads `SHARED_SONG_AUDIO === "true"`; browser builds read
`VITE_SHARED_SONG_AUDIO === "true"` (test ports may set `sharedSongAudio`). These
represent the same feature switch in server and client builds. No production
setting is enabled by this change. Only Derrick's legal clearance permits enabling
it. OFF keeps BeatSaver audio upstream, private library originals per athlete, and
existing YouTube behavior: picked YouTube audio retains `transient-audio/<chartKey>`,
its 24-hour expiry and picked-athlete authorization. Reading or retrying a private
library entry does not promote it while OFF. The design below describes only the
enabled feature; no public ingestion or delivery switch is authorized here.

**Songs are shared; charts remain separate.** Original audio is stored once per
provider song/version at `song-audio/<provider>/<mapId>/<inputDigest>`. Private
library uploads and relayed links use their validated byte digest at
`song-audio/<sha256>`; each athlete keeps a reference, not another durable file.
Browser uploads go to isolated `library-staging/` keys and are verified before
promotion. Private-library access rules and per-owner storage allowances remain.

The chart bundle keeps its audio manifest: hash, original song identity, and the
lead-in/gain edits to replay. The client fetches an authorized short-lived S3 URL
with `GET /v1/maps/:provider/:mapId/audio?as=url`, downloads without the API bearer,
and applies the recorded edits. Full songs do not pass through Lambda. The intake
gate still checks the complete generated package before storing charts.

Existing BeatSaver charts ingest original audio on first playback, verifying it
against their original manifest hash. A changed source fails `input_stale`; it is
never silently attached to old charts. After ingestion, playback uses our retained
version even when BeatSaver is unavailable. Generation still resolves the current
provider input. A central takedown blocks every API delivery and removes shared
bytes; library metadata stays for the DMCA module's strikes and notices. No bulk
migration is needed. Old per-owner library objects promote on access. Legacy
transient audio can still be swept; new shared objects do not expire.

**Cache identity is per map, and includes the input digest.** A mapper can replace
their upload under the same map id. Keying on map id alone would serve charts built
from bytes that no longer exist. Keying on the archive digest turns that into a clean
miss for generation. Playback of a retained version stays local; first-use migration
reports `input_stale` if the original audio no longer matches the chart manifest.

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

`pipeline.processNext({ jobIds: [...] })` forwards optional explicit job selection
to the queue adapter. Both local and AWS adapters filter candidates before leasing; `[]`
allows no work, while omission preserves normal priority selection. This is used
by bounded Spark workers, not a new API or scheduling mode.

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

## Fixed difficulty (server contract)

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
rating behavior is otherwise unchanged.

Playlist Options remain client-local by approved design: there are no server
Options calls and no customer need for a new endpoint or store. The host binds
Options to the actual `/v1/me` tier and serializes the per-song difficulty snapshot
into activity. Client integration makes a downgraded account's effective option
Automatic and handles the server's fixed-activity 403. Existing capture/region
preferences are unchanged.

## Playlist title metadata (server contract)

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
route.

## Controlled celebration playlists (server contract)

`PUT /v1/admin/playlists/:id/celebration` accepts exactly
`{enabled: boolean, reason: string}` through the existing admin authorization.
The operator must obtain Derrick's approval before enabling an exception and record
that approval in the reason. There is no separate approval token. Reasons are trimmed,
nonempty and at most 2000 JavaScript string code units. Supported statuses are draft,
changes_requested, submitted, approved, derrick_pending and scheduled; missing ids
return 404, invalid bodies or inactive/unknown statuses return 400.

Success returns the full admin playlist. Only `celebration` and an appended existing
log entry change. The entry retains actor (`by`), time (`at`), approval reason,
`oldCelebration`/`newCelebration` and unchanged `from`/`to` status. An unchanged flag
is a no-op. Checks, review evidence, content, calendar and status remain intact.
Draft create/replacement rejects any supplied `celebration` field (even the current
value); omit it to preserve the controlled flag. New drafts default to false. Public
and athlete request bodies cannot enable it.

Only stored boolean true relaxes the minimum duration and repeated artist/composer
rules. Both report rows explicitly say “approved celebration exception”; length still
fails above the configured maximum. False uses the normal rubric. Song counts,
chart readiness/sanity, audio, explicit content, reuse, BPM spread, NPS curve and all existing theme,
copyright and review requirements are unchanged. This operation does not grant a
review approval or automatically rerun checks. Historical reports remain readable;
run fresh checks through the normal curator/reviewer workflow.

## Scheduled playlist date move (server contract)

`POST /v1/admin/playlists/:id/move` accepts exactly
`{date: "YYYY-MM-DD", reason: string}` with existing admin authentication and
`x-aerobeat-actor`. Only future `scheduled` playlists may move; released playlists,
including today's daily, cannot. The destination must be a real Gregorian date,
not before the service's current release day (`daily.releaseHourUtc`). Reason must
be a nonblank string and is trimmed. Missing playlists return 404; invalid input,
status, source ownership, occupied destination or song-spacing conflicts return 400
before any write. Unauthorized callers get the existing 401/403 responses.

Destination must be empty or mapped to this same playlist; the source day must
still map to its id. Every other scheduled playlist within **less than 84 days on
either side of the destination** is checked for repeated provider/mapId pairs.
BeatSaver ids ignore case; exactly 84 days is allowed. This reuses the mechanical
playlist check policy and excludes the moving playlist itself. An unchanged valid
date returns 200 without writes or a log entry, even if preexisting spacing is bad.

Success returns 200 with the full admin playlist. Only date, old/new calendar slots
and one appended log entry change. The entry records `oldDate`, `newDate`, `by`,
`at`, trimmed `reason` and unchanged `scheduled` from/to status. Id, title, songs,
order, themes, approvals, checks, evidence and earlier audit entries stay intact.
No replacement playlist or review reset is involved.

This date-move operation does not use a transaction or conditional writes. It writes
the destination, then playlist/date/audit, then clears the source. A write failure
returns 500 and stops; it can leave a partial move requiring operator inspection.
There is no blind rollback or automatic repair. Concurrent calendar/playlist edits
can race the preflight checks; serialize curator writes operationally. A failed
request is not evidence that nothing changed. This operation is distinct from the
atomic linked-revision replacement below. Coordinate the approved replacement and
spacing before making a real calendar move.

## NPS workout curve (server contract)

Mechanical playlist checks use the source Standard Expert chart's notes per second
(NPS), or Standard Hard only if Expert is absent. The internal song-info DTO carries
`nps: number | null` and `npsDifficulty: "Expert" | "Hard" | null`. BeatSaver's current
`versions[0].diffs` supplies the metric; neither ExpertPlus, other characteristics,
older versions nor BPM substitute for it. Missing or invalid metrics explicitly fail
`<song>: NPS known`, including for celebration playlists.

The opener must be lowest or second-lowest. Each upward step is at most **1.6 NPS
absolute difference**, each song is at most **6.0 NPS**, and the maximum NPS cannot
be last (including a tied maximum). Downward cooldown steps have no limit. Song
count is unchanged; 6.0 is an NPS ceiling, not a song count. Independent BPM known
and spread checks remain; BPM median/max no longer determine difficulty order.
Celebration still waives only minimum minutes and repeated artist/composer.

Checks fetch provider metadata fresh through the existing handler. Converted bundles
currently expose Flow/Boxing targets but no source Standard NPS metric. YouTube and
uploads therefore fail meaningfully when that metric is unavailable; no value is
inferred from BPM or invented from gameplay targets. Existing source/audio metadata
gaps for those providers are unchanged.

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

## Ordinary reports and Friends conduct (review candidate)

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

Local validation: `npm run check` includes actual loopback HTTP through the product
handler/domain/file stores in `test/reports-moderation-http.test.js`. Synthetic
local identities and historical profile fixtures are not public/installed proof.
Deployment and public acceptance belong to the API owner after review.

## Copyright notices (DMCA)

`src/domain/dmca.js` handles a copyright notice from intake to restore. The plan is in `aerobeat-web-assembly/.plans/2026-12-02-dmca-tombstone.md`.

1. **Record the notice.** Operators may use `POST /v1/admin/dmca/notices` with claimant, work and resolved song/playlist items. The desktop `/help/copyright/` form instead uses anonymous `POST /v1/dmca/notices`. It requires `claimant:{name,email,address,phone}`, `work`, `locations`, `signature` and `statements:{goodFaith:true,accuracyAuthority:true}`. Optional `context:{playlistId,playlistSource,songKeys}` contains locator hints; `playlistSource` is `aerobeat` or `beatsaver`. Limits are name/signature200, email320, address2000, phone80, work8000, locations12000 characters; playlist ID and each of at most100 song keys256; total JSON64KiB. The response is only `{id,status:"received"}`. Contact data and the form's actual statement text remain in the protected notice record. No account is required, no public notice read/action is exposed, and receipt is pending review—not a takedown.
   - Public free-text notices start with unresolved `items:[]`. Review the full record through existing admin GET, then `PATCH /v1/admin/dmca/notices/:id {items:[{kind:"song",key}|{kind:"playlist",id}]}` while received. Unresolved notices cannot be planned or actioned. Mapping IDs does not itself remove anything; the separate protected action call remains mandatory.
   - Anonymous `GET /v1/dmca/playlists/:id` exposes only already-released playlist ID/title and songs' title/artist/provider/ID for legal identification. It never returns audio, charts, private/unreleased playlists or operator fields, and does not change normal archive access. The existing shared counter limits this locator globally to60requests/minute (429;120-second counter TTL). The form keeps manual-location entry available on errors. No new store, IP collection or login is introduced.
   - For a synthetic public E2E, label all content synthetic, perform authenticated review, then reject/close with a synthetic reason and retain the audit. Do not perform a takedown or physically purge the notice. Public-intake plan: `.plans/2026-12-02-public-dmca-intake.md`.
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

## Controlled playlist revisions (server contract)

`PUT /v1/admin/playlists/:candidate/revision` accepts exactly
`{revises: "originalId", reason: "operator explanation"}`. Existing admin identity
and `x-aerobeat-actor` audit conventions apply. Reason is trimmed, nonempty and at
most 2000 characters. Candidate and original must be distinct. The active,
non-scheduled candidate must already have the same valid calendar date as a future
scheduled original, and the original must still own that calendar day. Missing
candidate returns 404; invalid association/body/status returns 400 without writes.
Only `revises` and one appended audit entry change. Content, checks, review history
and status remain intact. Repeating the same valid association is a no-op.

Draft creation/replacement rejects supplied `revises` or `replacedBy`; omitting them
preserves the controlled association. For active candidates (`draft`,
`changes_requested`, `submitted`, `approved`, `derrick_pending`), `/check` revalidates
current association and calendar ownership, then excludes **only that original**
from the 84-day song reuse check. For `scheduled`, `archived`, `rejected` and `removed`
playlists, the link is historical: normal checks run without a revision exclusion.
A scheduled replacement therefore remains checkable after its original is archived.
Every other scheduled repeat still fails. Unlinked checks, celebration,
NPS, artist, duration, lyrics, themes, copyright and review rules remain unchanged.

The candidate needs its own curator check/submission, separate reviewer passing
check and game E2E evidence. No original approval is reused. For linked candidates,
existing `POST …/:candidate/status {to:"scheduled", reason:"Derrick approval"}`
requires `derrick_pending` and a nonblank approval reason. Date cannot change.
It revalidates ownership, future date and other-playlist repeats before writing.
The existing `PlaylistStore.atomicReplace` publishes candidate `scheduled`, original
`archived` with `replacedBy`, and calendar→candidate together, or none of them.
Both records retain their complete content, checks, evidence and earlier audit;
each gains a transition audit entry. The original remains available in the admin
playlist list, not the athlete released archive. Archive is not deletion.

Local replacement uses one snapshot-conditional JSON file rename with serialized
playlist mutations in the serving process (including separate store instances for
the same resolved path). It is not a cross-process file lock. The AWS adapter uses
one conditional DynamoDB transaction over the existing three meta rows. There is
no sequential fallback. Stale state/ownership fails without partial replacement.
The older unlinked scheduling and date-move behavior is deliberately unchanged;
the move route remains non-atomic as documented above.

Implementation plan: `.plans/2026-12-03-playlist-revisions.md`. Current deployment
and installed checks are recorded in `.plans/2026-12-03-curation-api-integration.md`.
A linked draft is not approval: the real Dec 29 revision still needs Derrick's final
approval before the replacement transaction is requested.
