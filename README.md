# aerobeat-bsgen-service

## Workout and chart delivery (source review only)

A single song counts as a one-song workout. Retried completions with the same ID do not earn duplicate credit. Personal history can retain a private workout without sharing it in Friends or community rankings.

BeatSaver packages carry verified source instructions, not hosted audio. Use `readOnly=1` for stored BeatSaver metadata or package reads without a write. For stored original charts, use `charts=beatsaver` with `difficulty=2` through `5`. The package response hash covers the bytes returned, including score metadata.

## Account export and deletion (source review only)

`GET /v1/me/data` exports the signed-in athlete’s data. `DELETE /v1/me` removes that athlete’s account. Neither accepts an admin token as a substitute for sign-in. If deletion returns `202` with `deletionPending`, the nightly job retries unfinished work. Stripe cancellation runs before the billing reference is removed.

**DO NOT DEPLOY main.** Complete aerobeat-web-ui-bfbg.26 first: verify Radio year data packaging, restart behavior against DynamoDB Local or equivalent, and parity with deployed ZIP `0c899c38`. Production deployment also requires Derrick’s explicit approval.

## Billing return path (source only, not deployed)

`POST /v1/billing/checkout` and `POST /v1/billing/portal` accept an optional JSON body `{"returnPath": "/play/"}`. The billing provider (aerobeat-vendor-stripe) accepts only a plain same-site path (letters, digits, `.`, `_`, `-`, `/`; no `//` or `..`) and appends it to the site URL. Checkout then returns to `<site><path>?billing=success` or `?billing=cancelled`, and the portal to `<site><path>?billing=portal`. A missing, non-string or rejected path keeps the site-root URLs. It is never an error and can never name another host.

## Subscription status (source only, not deployed)

Signed-in `GET /v1/billing/status` returns the caller's own plan state:
`{"status":"active","currentPeriodEnd":"2027-01-28T15:00:00.000Z","cancelAtPeriodEnd":true}`.
Unknown values are `null` (no subscription yet, or facts not yet received). The admin token gets 401. Copyright-terminated accounts can still read it, like checkout and portal. The response never includes subscription, customer or price IDs.

The Stripe webhook stores `subscription: {subscriptionId, status, currentPeriodEnd, cancelAtPeriodEnd, priceId, eventAt}` on the athlete from `checkout.session.completed` (ID only) and `customer.subscription.created|updated|deleted`. An older event never overwrites newer facts for the same subscription. A late deletion of an old subscription does not replace a live one. Tier changes are unchanged: `created` records facts only. A portal cancel sets `cancelAtPeriodEnd` through either `cancel_at_period_end` or (flexible billing mode) `cancel_at`. Account deletion drops the facts with the rest of the row.

Deployment needs the paired `feat/bfbg37-billing-status` branches of `aerobeat-vendor-stripe` (payload parsing) and `aerobeat-vendor-aws` (`setSubscription`), and the `customer.subscription.created` event enabled on the Stripe webhook endpoint.

## Menu covers (API installed December 18; worker deployment pending)

Released playlist songs and version-matched `POST /v1/charts/readiness` maps can include `coverVariants` with HTTPS links `png` (256), `ktx256` and `ktx512`. A playlist uses its first song’s variants. Keep `cover` and `coverLarge` as existing fallbacks. Use the PNG if KTX2 decoding fails. The cover route checks released playlist membership or exact chart availability and honors takedowns. No image conversion runs on menu reads.

For You checks only the selected songs after composing a workout. A matching chart and song version can add `cover` (PNG) and `coverVariants` to a song. The workout mirrors its first song only. Older cached metadata without a version hash keeps the fallback until it refreshes naturally. A missing cover does not change song order.

For new BeatSaver generation, the worker needs Pillow (tested with 10.2.0) in its `PYTHON` interpreter and Khronos KTX 4.4.2 on `PATH`. Keep `src/pipeline/bake-cover.py` beside `song-covers.js`. Use the vendor adapter with conditional image writes (97eec0c or later). The worker verifies the source archive digest, creates missing PNG (256) and KTX2 (128, 256, 512) siblings on CPU, keeps the 128 variant private, then proceeds to audio extraction and chart generation. Existing complete cover sets skip encoding.

## Global playlist scores (API installed December 17 for Latest)

`GET /v1/leaderboards/{playlistId}?mode=flow&difficulty=auto&provider=aerobeat` returns up to ten `{rank,handle,points}` entries in `rows`. Ties share rank. Use `flow`, `boxing` or `mixed`; `auto` or `1`–`5`; `aerobeat` or `beatsaver` for chart source. For a varying selection, send one comma-separated value per song in order.

Signed `GET /v1/me/leaderboard` returns `{enabled,eligible}`. `PUT` with `{"enabled":true}` requires an eligible adult with a handle. Sharing is off by default, independent of Friends. Turning it off hides scores. Turning it back on starts fresh.

For a complete `playlist_play` on `POST /v1/activity`, include `completed:true`, `partial:false`, a stable `completionId`, `durationSec`, `score.points` and `leaderboard:{mode,difficulty,provider,songs}`. Each ordered song needs its map `id`, integer `points` and, for Auto, resolved integer `difficulty` (1–5). Scores must add up. Private activity success does not imply leaderboard qualification.

## Custom handles (API installed December 17)

After the age step, signed-in athletes can `PUT /v1/friends/me` with `{"handle":"Sky_7"}`. The response is the updated profile, including a numbered public handle such as `Sky_7#1234`. The base name is unique regardless of case. Save directly: a separate availability check cannot guarantee ownership.

Use 3–16 ASCII letters, digits or underscores. Invalid, offensive or reserved names (including the moderation placeholder `athlete`) and changes within 30 days return 400 `invalid_request`. A conflicting save returns 409 `handle_taken`, not a suggestion to retry the same name. Reload on `input_stale`. Rename and deletion free the old name; a moderation reset keeps the reported name reserved.

Existing shared numbered identities remain valid. Shared and retired base names stay reserved even after an owner renames or deletes their account.

## Public package availability

A BeatSaver metadata timeout on a cached package returns HTTP 503 with `retryable: true`. If only the ZIP check times out, delivery requires fresh explicit `nsfw: false`, a matching cached map and a previously available, non-NSFW song record. Otherwise retry later. Explicit denials, takedowns and Premium restrictions are not retryable timeouts.

### Search readiness

Guest `POST /v1/charts/readiness` accepts `{"maps":[{"mapId":"198f3","sourceVersionHash":"09246637fa63ac55aa518718fd1eb4b876960480"}]}`. Send 1–50 BeatSaver IDs and full version hashes. The response repeats the normalized lowercase pairs in order, adding `ready` to each. Invalid batches return 400. Treat errors as unknown, not a miss.

Ready means a matching generated base package exists, not that a particular workout or audio is available. The service caches results for 30 seconds and checks takedowns before cache hits. It never calls BeatSaver or prepares songs on this route.

### Stored BeatSaver charts

Each readiness result also has `beatsaverDifficulties`, independent of `ready`. These are verified Standard levels for that version: 2 Normal, 3 Hard, 4 Expert, 5 ExpertPlus. An empty list means none are available. Search never fetches a map archive.

Use `GET /v1/maps/beatsaver/570/package?charts=beatsaver&difficulty=4` for the exact mapper chart. A missing map or level returns 404, never a generated substitute. Success returns one chart, `chartOrigin: "beatsaver"`, `chartFallback: false` and the audio manifest. The client verifies the original audio hash. No conversion runs on request. Omit `charts` for generated packages.

### Manual chart choice (superseded local experiment, do not deploy)

For a manual BeatSaver choice only, append `originalDifficulty=Normal`, `Hard`, `Expert` or `ExpertPlus` to `GET /v1/maps/beatsaver/:mapId/package`. Keep the same encoded `musicalVariants` for selected-v1. Omit `originalDifficulty` for Auto, Easy and AeroBeat. The normal access and eligibility rules still apply.

- `chartOrigin: "beatsaver", chartFallback: false`: one exact Standard chart using original timing. Use the returned package and its bindings, not the generated lookup metadata.
- `chartOrigin: "aerobeat", chartFallback: true`: the cached generated family. This includes missing levels, missing request-local ZIP, incompatible audio or unavailable selected analysis. Do not label it original.

Separate client cache entries by difficulty and selection. The package response SHA-256 covers the returned bytes. The service does not fetch a second ZIP, analyze audio or store converted originals.

## Playlist song video

Create and Daily playlist songs may include `video`, a direct HTTPS URL ending in `.mp4` or `.webm`. Use same-origin media or allow anonymous cross-origin playback. Omit it for artwork only. It does not replace the song provider, map ID or audio. YouTube watch pages and private audio imports are not video sources.

## Playlist covers and descriptions

Daily, archive, detail and Popular can include `cover`, an HTTPS image URL for the opening song from BeatSaver. Home can use `coverLarge` when available. It contains absolute HTTPS URLs named `webp` and `ktx2` for the same opener. Keep `cover` for thumbnails and as the fallback. Removed cards omit both fields.

Daily, archive, detail and Popular include `description` on public playlists with copy. It is plain text for Preview. Older entries may omit it. Removed cards never include it. Curators can supply one to three short sentences when saving a draft. Otherwise the draft uses the playlist title, song names and relative tempo. Private `themeNotes` are never used for copy.

## Internal nightly operations email

Installed December7: the API and private SES receiver use the narrow ops patch.
One approved fixed-recipient test has a matching SES Delivery receipt; global
email and the historical queue were left unchanged. Delivery means recipient
mail-server acceptance, not guaranteed inbox placement.

`createNotify().opsNightly({text})` queues only to `aerobeat.workouts@gmail.com`
with a fixed readiness subject and `ops-nightly` queue/receipt tag. It accepts no
recipient, subject or tag overrides and is not exposed by the public API.
Only the actual boolean `notify.opsNightly.email.enabled: true` enables these
messages, through the existing admin-only settings route with a reason. Default
is off. Global email/SMS and DMCA switches remain independent; do not enable
global email or drain historical untagged mail for nightly alerts.

These internal nonmarketing messages use the existing provider and suppression
checks, without a postal/unsubscribe/navigation footer. No postal setting is
required for this precise ops path. `opsNightly` returns `notificationId`;
`emailDelivery(notificationId)` reads the existing durable receipt/events. Send
acceptance is `accepted`, not `delivered`; only the private provider event seam's
`Delivery` yields `delivered` (recipient mail-server acceptance, not inbox proof).
There is no new public sending or delivery-read endpoint. Authorized operators
can use the existing internal method or read `notifydelivery` receipt/event rows.
Deployment and one real approved alert/Delivery check belong to Backend2 after
C4 GO; source tests are not installed-email acceptance.

## Opt-in numeric Friends ghosts (backend integration candidate)

`createGhosts({social, blobs, files, graph})` reuses the existing social store,
Friend graph, BlobStore and size-locked private `presignPut`/`presignGet` convention.
Pass it as optional `createApi({ghosts, ...})`. The production adapter must compose
it with real current account identity; this source change is not a deployment.

- `POST /v1/ghosts` accepts `{requestId, shareWithFriends:true, completed:true,
  format, schemaVersion, byteSize, compatibleIdentity, score}` and returns
  `{ghostId, uploadUrl, expiresIn:3600, maxBytes:10485760, byteSize}`. Reuse one
  requestId on retries; a changed run needs a new ID. Consent is per run, not the
  existing Capture Data or score-sharing preference. Free owners may share.
- PUT exactly byteSize bytes to uploadUrl, then owner `POST /v1/ghosts/:id/complete`
  returns `{ghostId,published:true}` only after validating the actual stored file.
  Supported files are camera `aerobeat/play_movement_recording`, schemaVersion2
  (`.jsonl.gz`), and XR `aerobeat-xr-capture`, schemaVersion1 (`.abxc.gz`). No
  video/audio or judgement-only diagnostic exports are accepted. Configuration and
  calibration remain in the original numeric file; no supplied metadata can bypass
  byte validation. The compressed upload cap matches Capture Data:10MiB.
- `POST /v1/friends/ghosts/find {compatibleIdentity}` returns
  `{ghosts:[{ghostId,athleteId,name,score,format,schemaVersion,compatibleIdentity}]}`,
  never movement URLs. Only published consented exact matches from current Friends
  are returned. Consumer must currently be paid/admin; both participants need valid
  teen/adult age, Friends enabled and unrestricted Friends standing.
- `GET /v1/ghosts` lists only the signed-in owner's non-withdrawn records as
  `{ghosts:[{ghostId,score,format,schemaVersion,compatibleIdentity,published,createdAt}]}`.
  Pending uploads have `published:false`. No movement URLs are returned. This works
  after reload, downgrade, or Friends being turned off, so owners can withdraw old
  shares without retaining IDs in browser storage. All signed-in athlete tiers qualify.
- `GET /v1/ghosts/:id` returns those source fields plus
  `{downloadUrl,expiresIn:3600,byteSize}`. Current membership, consent and consumer
  tier are checked again. The owner can read after downgrade, even with Friends off.
- Owner `DELETE /v1/ghosts/:id` returns `{ghostId,withdrawn:true}` and stops new
  discovery/download authorization. It works after downgrade. **Already issued
  private URLs remain usable until their normal one-hour expiry; already downloaded
  data cannot be recalled.** Withdrawal cannot be reversed by an upload retry.

compatibleIdentity has exactly these required fields: `package`, `variant`, `chart`,
`mode`, `ruleset`, `recipe`, `mapHash`, `scoreIdentityHash`, `modifiers`, `inputKind`,
`gameSetup`. Modifiers are unique sorted strings; inputKind is `camera` or `xr`.
Other identity values retain the client's JSON shape; equality is exact, including
nested values (object key order is immaterial). No identity is guessed or relaxed.
Score is a finite nonnegative run score, not an anti-cheat assertion. Responses
are private/no-store. Generic admin tokens are not athlete accounts.

Objects use `ghosts/pending/<id>.gz` and `ghosts/published/<id>.gz`, never captures.
Finalization copies validated bytes to the published key so an outstanding PUT
cannot replace them. Social records are `ghost#<id>/meta`, `ghost#<id>/withdrawn`
and owner `ath#<id>/ghost#<ghostId>` index entries. Withdrawing intentionally keeps
bytes for already-issued URL expiry; it is not immediate physical account erasure.
`ghosts.forget(athlete)` is different: actual account removal first withdraws every
indexed run, deletes its pending and published private objects, then deletes its
full metadata and owner index. Only an opaque ghost-ID withdrawal timestamp remains,
without athlete identity, score, compatibility or movement. The handler calls it
explicitly in the actual under13/account-removal branch, alongside achievements
cleanup. It is **not** part of generic Friends deletion: both self-service and admin
Friends-only resets retain private owner recordings, while current-Friends access
naturally stops. Other actual account-removal adapters must call forget explicitly.
Existing object PUT grants cannot be individually recalled by this domain; their
normal one-hour expiry still applies. No new storage policy or lifecycle is configured.

Local composition: `createLocalPrivateFiles({blobs,origin,now?})` supplies the same
private-file seam and `handle(req,res)` for a loopback HTTP host. It creates no
accounts and supplies no authentication. `test/ghosts-http.test.js` composes it
with the real API/domain/file/social stores and synthetic numeric fixtures through
actual HTTP PUT and reads. It runs in normal `npm run check`; these are local-built
checks, not installed/public acceptance. Leaderboards are out of scope.

## Workout history (source only, not deployed; bfbg.50)

- `POST /v1/activity`: a `song_play` inside a playlist run carries `runId` (same format as `completionId`), equal to the finished `playlist_play`'s `completionId`. A song's own `completionId` keeps its per-song meaning (leaderboard dedupe). A finished `playlist_play` may carry an optional `run` Results summary: `{title, mode, input, grade, accuracy, feverKept, points, durationSec, calories, songs: [{song, title, artist, score, grade, accuracy, hits, misses}]}`. Invalid summary fields are dropped.
- `GET /v1/me/history?cursor=&limit=&q=&from=&to=&mode=&input=&grade=` (signed-in, private/no-store) returns `{items, nextCursor}`, newest first. One row per run (`runId`, else `completionId`); a song with neither is its own row. Unknown values are `null`. `limit` defaults to 20 (max 50). `from`/`to` are UTC days, inclusive.
- History names (7ok0): `song_play` events carry no title or artist. When a row lacks them, the server fills them from what it already stores, for that page only: a playlist row gets its playlist's `title` and `cover` (released AeroBeat playlists only, the same rule as `/v1/me/stats`; a playlist removed after a copyright notice keeps its title but has no cover, as on its public card); each song gets the cached BeatSaver `title`/`artist` (`songinfo#` rows); a single-song row takes its song's title. No provider is fetched on this route, and a name from the stored run summary is never replaced. Anything unknown stays `null`, so the client names the rest (for example My Music playlists). `cover` is `null` for song rows. `q` still searches only the stored names.
- `input` accepts `webcam`, `vr`, `ar` (kp69), `mouse`, `touch`, `gamepad`, `keyboard`; the history `input=` filter matches the row's value exactly.
- `DELETE /v1/me/history/<id>?tz=<IANA>` (pass the same `tz` as on POST; default UTC) removes every event whose `completionId` or `runId` is `<id>` and returns `{removed, rating}`. A missing id returns 404 `provider_not_found`. What follows the removal:
  - Rating: replayed from the remaining plays.
  - Achievements: the run's completion row goes, and so does its weekly-goal day row unless another remaining play marks that day. The completed-workouts count drops. Earned badges and themes stay: before the rows go, each achievement already earned (First Steps, Aero, holiday badges) gets a permanent `award#` row with its first earned time, and level and radio badges are never removed.
  - Stats, points and streaks read activity, so they follow automatically.
  - Song leaderboards: this athlete's Best, Latest and Global rows are rebuilt from their remaining runs of that song, or removed when none remain.
  - Playlist Global leaderboards: the run's finish goes, and the athlete's best for that board and sharing period is rebuilt from their remaining finishes, or removed.
  - Radio station boards: the run's play rows go.
  - Friends summary (streak, weekly minutes, playlist bests, recent feed): rebuilt from the remaining events. Reactions on the removed workout go.
  - A tombstone keeps the run removed: a later `POST /v1/activity` whose `completionId` or `runId` is that id returns 201 and credits nothing.
- Order and partial failure: the tombstone is written first, then rating, achievements, leaderboards and Friends are updated, and the events are removed last. If a step fails, DELETE returns 500 and the run stays in history, so retrying the same DELETE finishes the job.
- Limits: runs recorded before this change stored no per-board data, so their boards are rebuilt only from what their own events say (no Global song row, no playlist best from an older remaining run). `GET /v1/rating/history` keeps the before/after values stored on remaining plays (follow-up).
- Each history request reads the athlete's whole activity partition (fine at current volumes).

## Bookmarks (source only, not deployed; aerobeat-web-ui-8ok2)

Bookmarks are songs and playlists an athlete saved for later. They are stored on the account, so every signed-in device sees the same list. Guests and the admin token get 401. Successful responses are `cache-control: private, no-store`.

- An id is an API playlist id (1–128 letters, digits, `_`, `.`, `-`; not `.`, `..` or `merge`) or `beatsaver:<mapId>` for a song (1–16 hex characters, stored lowercase). Anything else returns 400.
- `GET /v1/me/bookmarks` returns `{items: [{id, kind: "playlist"|"song", at, song?}]}`, newest first. `song` holds display facts only: `provider, mapId, versionHash, name, songName, artist, mapper, seconds, bpm, cover, coverVariants, beatsaverDifficulties, previewUrl`. Other keys are dropped, strings are bounded, and URLs must be `https`. A `song` with nothing displayable left (only provider, map id or version hash) counts as no facts.
- `PUT /v1/me/bookmarks/<id>` with optional body `{song}` adds a bookmark. Adding it again keeps the first `at` and replaces the song facts when new ones are sent.
- `DELETE /v1/me/bookmarks/<id>` returns 200 even when the bookmark is already gone.
- `POST /v1/me/bookmarks/merge` with `{items: [{id, song?, at?}]}` (at most 500) is the one-time upload a device makes on first sign-in to recover its local bookmarks. It only adds, never deletes, and returns the full list in the GET shape. Invalid ids in the upload are skipped. A row that already exists keeps its song facts (a device's copy may be stale; fresh facts come through PUT) and takes the upload's facts only when it has none. Its time moves only to an earlier device time; an `at` that is unreadable, in the future or before 2020 becomes the server time.
- Each athlete can keep 500 bookmarks. A PUT or merge that would pass 500 returns 400 with a message, and a merge then adds nothing.
- Storage: the social table, one partition per athlete (`bookmarks#<athleteId>`, sort key `b#<id>`). Writes are one PutItem per row (the API role has no BatchWriteItem).
- Account export (`GET /v1/me/data`) includes `bookmarks`. Deleting the account, or an under-13 answer at the age step, removes every bookmark row.

## Account achievements

`GET /v1/me/achievements` requires an athlete identity and returns
`{completedWorkouts, earnedThemeIds, canEquipRewards, achievements, grandfathering}`.
Responses are private/no-store. Each achievement has `id`, `name`, `requirement`,
`earnedAt` (null until earned), optional theme `reward`, and seasonal `window`
with start-inclusive/end-exclusive UTC `from`/`to`. Seasonal entries have no count
requirement. First Steps earns at one completed workout; Aero at five. Winter
Visitor runs Dec 18–26 UTC and Midnight Mover Dec 28–Jan 2 UTC, repeating annually.
Free and Pro earn equally; only current paid/admin may equip earned themes.
Downgrade never removes earned ownership. Historical Aero ownership is not guessed:
`grandfathering.status` is `no_reliable_server_evidence` until trustworthy server
history and an approved migration exist. Aqua remains the default.

Actual scored workout completion uses existing `POST /v1/activity` with
`{kind:"playlist_play", playlist, completed:true, partial:false,
context:"workout", completionId}`. Create one opaque `completionId` (1–128 letters,
digits, `_`, `.`, `:`, or `-`) at actual workout-run creation; reuse it on retries.
The first server completion timestamp wins. Every new exercise run gets a new ID,
including repeating a Library workout. Recorded playback uses `context:"replay"`;
preview/Test use `preview`/`test`. None qualifies. Start, abandoned/partial runs,
per-song events and legacy events without both ID and explicit workout context do
not award. No minimum score or duration is required. Private/local playlists may
submit their own identity through the same authenticated activity route. Never
submit completion from the collection UI. The response adds
`achievements:{counted:boolean}`; retry false means already recorded or ineligible,
not a failed activity request.

Signed-in `GET /v1/me?tz=America%2FNew_York` accepts the device's IANA time zone.
Optional `progress.days` marks Monday through Sunday in the current local week.
`completedDays` counts distinct workout dates, including zero for an empty history.
Signed-in `PUT /v1/me/prefs {"goalDays":5}` saves a weekly goal and returns
`200 {"prefs":{"goalDays":5}}` (only the updated fields). Other preferences stay
unchanged. A goal must be an integer from 1 through 7 or the whole update fails
with 400. `GET /v1/me` returns the saved `prefs.goalDays` even without a time zone.
`progress.goalDays` is the same goal or null if unset. `level` and `points` remain null.
Missing or invalid zones and failed achievement reads omit progress, not identity.

`progress.lifetimeWorkoutMinutes` sums reported song seconds and divides by 60.
`progress.lifetimeEstimatedCalories` sums reported estimates in kcal. Each is null
when unavailable, including an activity read failure. Hide missing tiles; a measured
zero is not missing. Playlist summaries, captures and explicit preview, replay or
test events do not count. Estimates stored only on a device are not account history.

The existing social store retains immutable, account-scoped completion timestamps
with atomic first-write-wins insertion. Readback derives awards deterministically;
there is no client grant route, new anti-cheat service, or browser-storage backfill.
Account deletion clears these records; deleting only Friends data does not.

### Your Progress stats

Signed-in `GET /v1/me/stats?tz=America%2FNew_York&weeks=12` returns lifetime stats
for the calling athlete only. Every signed-in athlete gets it; it is not Pro-gated
(Pro `GET /v1/me/trends` is unchanged). Admin tokens, pending removals and
copyright-terminated accounts are refused as on `/v1/me`. `tz` defaults to UTC;
an unknown zone is 400 `invalid_request`. `weeks` is an integer from 1 through 26
(default 12); anything else is 400 `invalid_request`. Responses are private/no-store.

```json
{"totalWorkoutMinutes": 42.5, "workoutsCompleted": 7,
 "currentStreakDays": 3, "bestStreakDays": 9,
 "favoritePlaylist": {"id": "winter", "title": "Winter Nights", "plays": 4},
 "topGenre": {"tag": "electronic", "name": "Electronic", "plays": 11},
 "weeklyMinutes": [{"week": "2026-W41", "minutes": 0}, {"week": "2026-W52", "minutes": 12.5}]}
```

- `totalWorkoutMinutes` equals `progress.lifetimeWorkoutMinutes`; null when no play reported a duration.
- `workoutsCompleted` counts completed scored workouts, as achievements do. A single
  song counts as a one-song workout. Retries with the same `completionId` count once.
- Streaks count consecutive local days with a completed workout or workout song.
  The current streak stays alive until a whole local day is missed. Best is all-time.
- `favoritePlaylist` is the playlist with the most completed workouts. Single-song
  workouts do not count. `title` is shown only for released AeroBeat playlists, or the
  removed card other playlist routes show; private My Music and For You mixes give null.
  Null without any completed playlist workout.
- `topGenre` counts BeatSaver genre tags across played workout songs, weighted by plays.
  It reads only cached song metadata; this route never calls BeatSaver. Style tags
  (`tech`, `dance-style`, `speed`, `balanced`, `challenge`, `accuracy`, `fitness`,
  `poodle`) and the `ai` flag are ignored. Null when no played song has a genre tag.
- `weeklyMinutes` lists the last `weeks` ISO weeks in the athlete's zone, oldest first,
  zero-filled, rounded to 0.1 minute.

The route reads the athlete's own activity history once, plus at most 200 cached
song-metadata reads (distinct songs, most played first, 8 at a time).
The AWS adapter must supply `putIfAbsent(pk,sk,data)` and compose `createAchievements`.
Local HTTP regression: `test/achievements-http.test.js` (normal `npm run check`).
This source contract does not itself mean the live Lambda has been deployed.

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

Public music, released playlists, the archive and ordinary Flow are free, including
anonymous cached and uncached requests. Public picks/requests use the existing
provider intake and deduplicated queue at normal priority, without daily song caps
or usage reads/charges. Anonymous selection never reads/writes account picks.
Authenticated selections retain their own existing pick/Library history without
reading pick quotas. Guests see eligible public BeatSaver catalog songs in Library;
signed-in Library remains personal history. Private My Music,
owner/current-Friend sharing, copyright removals and account safety stay protected.

Premium applies to explicit recipe selections: Boxing/other modes, lane changes,
knees and other musical variants. A selected-v1 Flow/off/no-knees request is free.
Omitted/null selections retain the ordinary dual Flow+Boxing bundle and historical
cache identity; bundle contents alone are not a paid selection. No request is silently
coerced to Flow. BeatSaver audio remains provider-streamed; no shared-song audio
store or cross-athlete private-audio deduplication is enabled. Existing private/legacy
admission and provider resource safeguards remain in place.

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

## Baked musical analysis

Trusted musical recipes explicitly set `musicalAnalysisVersion: "1.0.0"`.
Ordinary recipes retain the current-main null/unannotated default and exact cache
identity; source intake does not activate a new default recipe. Opted-in workers require
`gambit-bsgen` source `261aef3ba8d1fe95ded771258b006e6e90090dcf`
(`review/shared-musical-analysis`) and its existing Python environment with NumPy
and SoundFile. The service invokes the pure `bsgen/musical_analysis.py` module
without importing generator models. No generator source changes are needed.

`compute.analyzeAudio({audioPath, outDir})` reads the original, native-rate float32
PCM and averages channels before `compute.run`. It does not pad, resample or change
gain. After generation, the service parses the same lead used by the audio manifest
and exports `audioManifest.musicalAnalysis` in both stored raw and converted output.
Its schema is `bsgen.musical-analysis`, `schemaVersion: 1`, algorithm `1.0.0`.
Every event/section/energy boundary has `chartSeconds = sourceSeconds +
audioManifest.edits.leadSeconds`, applied once. Beats remain null: the service has
no explicit full chart-time beat map and does not guess one from BPM or offsets.
Consumers use these baked annotations, not runtime audio re-detection. Acoustic
sections are not semantic verse/chorus labels; heuristic limitations remain in the
analyzer record.

The analysis version participates in the **generation** fingerprint. Existing raw
charts without analysis cannot be reconverted and relabeled as new analysis.
Explicit `musicalAnalysisVersion: null` retains the exact historical identity;
old queued payloads without the field remain unannotated. Existing package-by-key
reads remain byte-for-byte unchanged. Explicit musical lookup targets the selected
recipe; ordinary default lookup is unchanged. Converter-only changes preserve baked annotations
without analyzing again. No migration or fabricated annotation is performed.
The genuine pre-storage intake gate and charts-only storage remain unchanged.

`npm run check` includes focused nonzero-lead generate/export/cache regressions with
explicit analyzer/model fixtures. For the actual CPU analyzer and export boundary,
replay an existing generated archive using:

```sh
node scripts/check-musical-export.js ORIGINAL_AUDIO GENERATED_ZIP BSGEN_ROOT PYTHON VENDOR_ROOT OUTPUT_DIR 1.75
```

This uses the real analyzer, intake gate, converter, stripped storage and cached
response, and writes `audio-manifest.json`, `converted.json` and `summary.json`.
The supplied nonzero lead is a controlled alignment input, not a claimed model log.
Archive replay is not new model inference, a claim that those charts match that
original, or deployed/installed acceptance. Run only on approved CPU hardware.

## Selected workout profiles (0.1.4 source candidate)

The existing pick/request route now accepts `recipe.musicalVariants` as exactly:

```json
{"profile":"selected-v1","mode":"flow","lane":"90","knees":true}
```

`mode` is `flow|boxing|mixed`; `lane` is `off|90|360`; `knees` is a boolean.
Unknown/missing fields, coercion and client timing/policy knobs are rejected with
existing `400 invalid_request`. Omission/null and full v1–v3 objects keep their
historical behavior and identities. Selected-v1 requires analyzed1.0.0; omission
of `musicalAnalysisVersion` selects that version, while explicit null is refused.

Use the SAME JSON DTO in the `musicalVariants` GET query for map lookup, package,
audio and **job polling**. For example, set it with
`url.searchParams.set('musicalVariants', JSON.stringify(selection))`. Normal
recipe query fields (version/stars/seed/etc.) still identify the same base.
Selected202 `Location` already contains the normalized encoded query; follow it.
A bare poll describes the shared base job, not a requested selected final result.
GET lookup/package stays read-only: derive via admitted POST or the selected poll.

200done/cache metadata and completed selected polls include `selectedMusicalProfile`.
Requested lanes additionally report `laneChangesAvailable`; false includes exactly
`message: "no lane changes available for this song"`. Lane off does not invent a
lane-availability claim. These are response/catalog metadata, NOT annotation wire
fields. The package endpoint remains normal converted JSON plus audioManifest;
the client attaches verified original audio and exports/imports the FULL family.
No full-song hosting, hand-copied package or silent ordinary fallback is added.

BeatSaver resolution is currently latest-version only for a mapId. There is no
supported requested `versionHash` field; the provider chooses `versions[0]` for
both lookup and audio. Do not label an older upload selection as the generated
version. Explicit version support is tracked separately in so29l; generator
version/tier selection is not a BeatSaver upload-version selector.

Only selected-v1 shares the expensive analyzed base across profile choices. Existing
rawChartsKey/catalog/queue and conversion.profileHash/chartKey bind each requested
DTO, versioned server preset and converter identity to its own final result. One
base job can serve concurrent profile polls; each derives its REQUESTED profile,
not the first caller's profile. Matching analyzed-base hits/toggles never call
analyzeAudio or compute.run again. Unannotated legacy raw is not a selected hit and
is not silently backfilled. Raw/base bundle bytes stay immutable. Private baker
policy changes must bump the internal preset revision (or converter profile
identity); callers never supply that policy.

Server preset1.1.0 adds bounded preparation windows for genuine90° turns: four
paired Flow swings or a Boxing breath followed by the opposite hook. Full knee,
body and Mixed phases take priority. Only selected-mode ordinary conflicts inside
the reserved windows may be replaced; outside-window notes and the analyzed raw
base stay unchanged. The final content/package hashes and annotation bindings are
rebuilt. Existing360° remains twelve30° steps with no special preparation window.
A window that cannot safely fit stays unavailable, with the same plain message;
it is never a shortened warning, partial circuit or positive empty route. The
new final-profile revision still reuses the analyzed base without another model
run. This is source/local-test behavior, not a deployed-service claim.

Focused source/cache command: `node --test test/selected-api-cache.test.mjs`.
It exercises the real handler/pipeline/converter/local stores with existing
synthetic audio/archive and counted compute plus an injected annotation seam;
it is NOT positive choreography/native/installed acceptance. The disjoint normal
baker supplies genuine90/full-circle/knee output and closed-loader proof. Explicit
Premium selections require paid/admin; ordinary public Flow has no account song caps.
Queue leases/fencing and unselected recipe/cache defaults remain unchanged.
No production API/environment/deployment or paid generation was performed here.

## Opt-in Mixed and heading annotations

A recipe may explicitly select `musicalVariants`; omission/null changes no existing
recipe hash, chart bytes or output fields. Selection requires current baked analysis
and the following **complete** object (there are no safety-policy defaults):

- `version: "1.0.0"` and nonempty unique `variants`: `mixed`, `ninety`, `full-circle`.
- `policy`: explicit `cueLeadMs`, `recoveryMs`, `maximumShiftMs`,
  `minimumSpacingMs`, and positive `beatStep`.
- `lateJudgementMs`: the complete late judgement/deadline allowance for these charts.
- `activityIntervalsMs`: all other scheduled activity/preparation/recovery intervals
  as `{startMs,endMs}` records. Explicit `[]` means there are none.

The full selection uses the existing **generation recipe fingerprint**, so different
cold selections cannot join the same generation job and receive the wrong plan.
Changing selection/policy can require regeneration. Converter-only upgrades reuse
that selected recipe's raw analyzed charts and rebuild its annotations. No second
cache or default recipe is introduced; legacy stored packages are never relabeled.

The exported converted bundle gains only `musicalVariants`, a closed versioned
`aerobeat.musical-variants` schemaVersion1 / plannerVersion1.0.0 sidecar annotation.
It binds every original package hash/chart ID and contains named plans with initial
state and transitions (source candidate ID/kind, cue/cut milliseconds, canonical
beat, and Mixed mode or clock heading state). Existing strict v6 song-package fields,
validators, charts and chart hashes are not extended or loosened. The existing
converted blob digest includes the annotation. The coherent producer pin is
`dcdc47089975be97e7f0fbe65c512bb9a171bbf2` (directional code
`df569f5ecb17935d5845b0fd56dda211d1c2b494`). Ninety/full-circle retain only complete
four/twelve-cue cycles ending at12, strictly before the song end even with zero
recovery. Unfinished tails are omitted; Mixed and ordinary notes are unchanged.

Generation unions **every** converted chart/difficulty/mode's full visible approach
(source half-jump reaction time), active start→end and explicit late judgement span,
including obstacles and knees, plus the supplied activity intervals. Canonical
piecewise timing maps beats across tempo changes and stops; all difficulties must
share that timing. No audio lead is added again. Unsafe candidates are omitted, and
an empty plan is valid. The common endpoint is the earliest authored/audio endpoint.
Selected output is refused if its original authored package/hash is invalid.

The actual matched304ea CPU/export replay produced five strictly validated package
bindings and12,585 reservations, with **zero safe cuts in all three plans** under an
explicit TEST policy (500ms cue/recovery,2000ms shift,8000ms spacing,0.25beat grid,
1000ms late judgement, no extra activities). These values are not approved gameplay
defaults. To repeat, supply that explicit selection JSON as the final optional
argument to `scripts/check-musical-export.js` after the historical manifest argument;
use a fresh output directory. It additionally writes `musical-variants.json`.

### Explicit knee configuration (annotation v2)

Trusted internal callers select `version: "2.0.0"` with the same fields above plus:

```json
"knees": {
  "profiles": [["left"], ["left", "right"], ["right"]],
  "durations": {"prepareMs":2000,"holdMs":600,"descentMs":600,"recoveryMs":800}
}
```

These are VR owner C19's provisional DEVICE-TEST values, not measured physical
acceptance. All profiles and Seated use the same explicit durations and calibrated
upper reach. There is no Seated timing variant, fallback or HTTP configuration knob.
Omission keeps v1 exact; v2 without complete explicit configuration is rejected.
Tuning uses this same hook and existing recipe fingerprint; no second cache exists.

The public `bakeMusicalKneePlan` receives the analyzed contact with lead already
applied once. It reserves involved hands for the full prepare→hold→descent→recovery
window. Activity is unioned across every root-bound package/chart/variant/difficulty;
whole-body activity and caller global intervals occupy both hands. Knees take priority
over generated mode/turn changes: bake every requested knee profile first against
complete ordinary/supplied activity, then reserve EVERY full knee window for global
planning. Global cuts shift or omit, never knees/ordinary notes/contact. Directional
plans must still finish at12 strictly before the endpoint. No drop evidence means no
knees. Old leg-knee charts are not a source of new knee actions. Derrick approved this
priority rule through C4 at18:25 December4; opt-in/defaultOFF is unchanged.

Output is the existing closed `musicalVariants` schemaVersion2/plannerVersion2.0.0.
The existing public audio-attachment exporter rebinds final package hashes and writes
AEROPKG1 metadata v2; strict song-package v6 and ordinary charts stay unchanged.
Consumer pin `5c5a7c3727c643f2c7dc780d0ba7784cc4b4d8ff` verifies that transport.
The replay checker now loads/reloads every fresh export through this closed consumer,
using the matching archive's existing rendered audio (no new audio/model generation).

Fresh approved304ea replay: five packages,12,585 activity spans,284 aligned points,
0.3s lead once; **zero safe directional cuts and zero knees for all three profiles**.
This proves fresh music-based bake/export/consumer safe omission, not positive knee
play or finish-forward motion. Positive cycles/phases/conflicts/tuning are synthetic
regressions. Frozen dependency pins, commands and retained output boundary are in
`.plans/archive/2026-12-04-knee-planner-generator-integration.md`. Independent QA passed the same checks and verified exact historical recipe/cache hashes; positive real-music movement remains follow-up `aerobeat-web-assembly-tc8x4`. Screenshot N/A (backend).
No deployment/default recipe activation occurred. Paired-client release hold remains;
physical tuning and installed gameplay acceptance belong to their existing owners.

### Approved typed transition cues (selection/annotation v3)

New trusted typed generation selects `version: "3.0.0"`, the complete v2 knee
configuration and policy shape, with `policy.cueLeadMs: 2400` explicitly required.
The hook reads approved V6 durations: mode2400ms, turn600ms, existing stance1000ms.
Each existing global baker call uses its type's lead and exports the already-owned
v3 `plan.cueDurationMs`. Canonical Mixed→ninety→full-circle planning reserves each
accepted full global window before the next type. Complete4/12 cycles and hard
end-facing12 remain mandatory after any retiming/omission. Stance is the existing
explicitly authored1000ms kind; detected generation emits `stanceActions: []`, not
new stance candidates. This is the existing closed v3 contract, not extra v1/v2 fields.

The version is part of the existing recipe/queue/cache fingerprint. Typed generation
cannot hit an old500ms result and pretend it was fixed. Historical normal/default,
v1 and v2 identities/closed packet decoding stay unchanged; legacy500ms annotations
are historical compatibility, not approved typed output. No new API, flag or cache.
Transport remains AEROPKG1 metadata v2 with strict v6 song-package/chart fields.

Fresh6b55Hard typed replay on service23912e0 passed actual CPU analysis→normal hook→
strict export/closed load/reload:8mode cues2400ms,8ninety heading cues600ms ending12,
and1generated knee per hand profile at68s. All1289events/four charts/original audio
remain exact. Source checks403/403, existing1000ms stance checks and legacy v1/v2
closed decode/byte identity passed. This is local data proof, not installed/visual
or physical acceptance. The new output and full hashes are recorded in the plan.

Typed producer intake uses existing committed authoring
`7bf1625d65e0e8396894aacb64148f811228f94f` and content
`f52a6743c6717064afa7eacae32ce9cdf5ded55c`. No source in71's isolated lanes is edited.
The new `.tmp/tqu6z-frozen` closure and `.tmp/tqu6z-service-source` Git-archive stage
use separate pinned dependencies. Old `.tmp/aqda6-frozen` and root dependency links
remain intact. Run the normal check from the new source stage, not against stale v2
package links. Exact pin/setup commands and actual output evidence are in
`.plans/archive/2026-12-04-positive-generated-mixed-package.md`.

C4 authorizes curated6b55 LOCAL/internal testing and private handoff to71, excluding
1059c. This is NOT public/commercial redistribution permission. No published build
may host song audio/charts; a separately authorized review must use normal in-browser
BeatSaver import. No public build, deployment, UI work or default activation here.

### Local lane-change choreography prototype

The Dec5 qp96j trial is a separate local module/CLI, not a production route or flag.
It may replace ordinary notes only in declared turn/approach/correction windows;
notes elsewhere, audio, full knee windows and obstacle/body reservations stay exact.
Adjacent30° turns have no special gestures/breath/grace. The legacy v3 path stays
30°-only. The separately approved, explicit opt-in v4 samd3 path is documented below;
no legacy decoder or default is relaxed. Announcing sign, step cadence, note cadence, burst/hold and phase
goals are a small editable prototype config, not gameplay defaults. Outputs use
normal closed package/annotation codecs and truthful replacement traces/hashes. The active
scope is `.plans/2026-12-05-lane-change-choreography-prototype.md`; parent owns its
edits/ledger and installed/physical feedback stays with71. Existing frozen `ninety`
states are30° bounces, so a genuine90° export cannot be claimed from that label.
C4 narrowed the first deliverable to30° on Dec5 at09:12; no big-turn geometry is
implemented in this slice. Follow-up samd3 owns the later mixed-angle contract.

Implementation: `src/prototype/lane-change-choreography.js`, package edit/hash/trace
helper `src/prototype/choreography-package.js`, local CLI
`scripts/prototype-lane-change-choreography.mjs`. Use an isolated Git-archive source
stage with the existing7bf1625/f52a674 frozen dependencies; do not change shared links.
The CLI accepts a NEW private output directory, existing typed6b55 cache directory,
and optional local configuration JSON. It imports no analyzer/model/cache writer.
Music-led steps use cached section fractions/drop-relative beat offsets and the
existing public authored-grid baker. They are program-derived prototype choreography,
not hand-timed showcase points or new detector findings. Existing closed v3 expresses
that authored-beat binding plus unchanged knee profiles; no codec is relaxed.

R1 passed structural checks but is NOT the final playtest candidate: its warning
clearing turned an actual349ms contact gap into2791ms. hqvar/R2 removes that blanket
visual-approach/warning clearing. A repair targets only its offending original note;
unchanged neighbors are not culled. Upcoming visible notes may cross the warning.
The existing SDK active/judgement cut gate is NOT weakened: default180ms before and
1000ms offscreen deadline remain. A conflicting cut first moves into a nearby
already-existing safe gap within the existing±2000ms beat-grid tolerance; otherwise
only its genuinely native-conflicting notes are removed. Protected knee/body windows
still use their full phases. Warning duration itself does not clear ordinary notes.

Actual R2/final restores124186.047→124534.884ms (349ms) contacts around the diagnosed
old cut, moving that cut349ms earlier into an already-existing1395ms gap.24adjacent
turns/two circuits remain; first12at123.924s (47.8%),last214.535s (82.8%),44.465s forward
hold. Three pre-drop steps/three ordinary notes per lane and≥8s drop hold stay exact.
183notes removed,43added,1106untouched exact (1149events total). Audio and complete
68s knee profiles/windows stay exact. Eleven focused data tests pass. Some dense
seams still need1.4–2.0s contact gaps under the existing native gate; nominal zero
breath/grace is NOT a claim of zero actual pause or comfort.

Historicalbcae33c probe exposed a consumer legacy-knee helper error;71 fixed it at972
without weakening the gate, then all four R2 bindings passed.71 subsequently passed
the existing public1030 R2 review; qp96j/hqvar/publication tasks are closed. Those old
artifacts/builds/evidence remain immutable during v4 work. Their acceptance does not
establish v4 VR/rendered or physical comfort acceptance.

**Import the FULL changed prototype package.** Reimporting the original chart and
attaching only its annotations would discard replacements and fail the new binding.
Note starts remain canonical beats; cue/cut times and configuration durations are
song-clock milliseconds. All window/replacement details are private; safe source/pins,
counts and artifact hashes are in the owned result metadata under `.plans/results/`.

### Explicit opt-in mixed-angle v4 (i5uq6 / samd3)

C4 approved the bounded v4 slice Dec5 at11:47. The same local producer/CLI accepts
`--lane-turns-v4`; absent that flag or `variant:'lane-turns'`, the v3 default path and
identities are retained. No production API/cache/default flag is added. Use a NEW
isolated dependency/source stage with the paired authoring/content v4 commits; never
rewrite the old R2/tqu6z stages, frozen sources, shared links or published1030 build.
The legacy root dependencies cannot supply the newer authored baker and are not the
v4 test closure. Actual paired snapshots are authoring562bb3d/content2d8f7f5 with
unchanged contracts/hash/vendor closure, and the SAME562 instance for both readers.
New private source/dependency snapshots are under `.tmp/lane-turns-v4-*`; no old
shared link is rewired. The actual6b55 Hard package03c584bb passed strict export,
inspect, load/reload/audio, nine numerical checks and four source-level native bindings,
but its rendered-grace claim FAILED actual Flow1107: a current-camera mesh appeared
174ms before grace ended. The old numerical boundary omitted sky prelude. Do NOT count
03c grace/native/public as accepted; its packet/evidence stay immutable. DefaultOFF
v3 package+annotations remain canonically identical to frozen R2 in memory.

The existing music-led anchors are grouped into genuine30/60/90 steps, preserving
three pre-drop small steps, a complete clockwise circuit and counterclockwise return.
Big steps alone use configured four Flow pairs (approved inner→outer hand/cell v2),
or600ms note-free Boxing breath then a hook from the public canonical factory.
Right turns use hook_left/inward-right; left uses hook_right/inward-left. Warning,
two-beat pair cadence, native finish margin and1500/2500ms grace are local config.
Grace targets actual incoming visibility, not scoring immunity. NormalSpawn C-reaction
alone is NOT first appearance: the frozen renderer can stage an incoming GLB during
its1000ms sky prelude, and actual camera/mesh bounds decide admission.
All prep notes must finish their native spans before the cut; full knee/body windows
remain reserved. Actual native1180ms dense-note limits remain disclosed.

The closed v4 wire uses planner4.0.0, a four-key policy without global cueLeadMs,
and one three-key lane-turns plan without cueDurationMs. Only existing seven cut
fields are serialized; variable warning is cutTimeMs-minus-cueTimeMs. No gesture,
grace, angle or reporting-only field is added to that wire. Genuine unwrapped turns,
geometry, cadence and approach checks are producer-data checks;71 owns real native
VR Start/rendered hand/cell evidence and Derrick owns physical timing/comfort.

The actual route has14cuts:30,60,90,30,30,30,30,60,-90,-60,-30,-90,-60,-30degrees.
Unwrapped heading reaches+360 then returns0 through a full counterclockwise circuit;
this is not a12-cut requirement or microstep imitation. First return123.924s and last
214.535s are47.8%/82.8% of authored259s, versus45.8%/79.2% of previously decoded
270.759s; the axes are distinct. Final authored forward hold is44.465s. Seven big
turns produce28per-chart blocks:56Flow prep notes and21canonical Boxing hooks;
all last-prep native ends precede cuts. The original1500/2500ms first-visible assertion
was disproved by actual camera admission; those requested grace values stay unchanged. Thirty-degree steps have no special block/breath/grace. The real
101.5s drop retains three ordinary-note small lanes and≥8s energy hold. The initial03c attempt had436notes
removed/114added/853untouched exact (967events); current840b figures are below. Audio and all three complete
68s knee profiles stay exact. Actual obstacle/body count is0. Source/data acceptance
has screenshot N/A, not physical comfort or assembled/native VR Start acceptance.
Private handoff/result metadata records full selection IDs, pins, config units and
measured prep/breath/grace/cadence. Legacy zero-breath/grace summary counters apply
only to adjacent turns; per-big-turn timing is in gestures/config/gestureChecks.

### Visible-grace correction1ggl0

Causal RCA/checkpointf93b09f preceded the patch; see
`.plans/archive/2026-12-05-mixed-angle-visible-grace-debug.md`. For actual event118,
normalSpawn125494.186ms passed grace125424.419ms, yet sky prelude began124494.186ms
and the VALID native camera admitted its real GLB at125250.333ms. The recordedY/Z
match the frozen sky-offset math. No flat/raw-alpha/culling simulator is acceptance.

The minimal correction adds LOCAL generation-only `incomingSkyPreludeLeadMs:1000`
from that actual frozen prelude configuration. It selects only incoming ordinary
notes after big turns whose model hard gate could precede requested grace. It does
not extend whole warning windows or alter turns/preparation/native judging/knees.
Before that existing hard gate no unresolved icon is emitted; this is a conservative
source availability fence independent of guessed camera thresholds, NOT a native PASS.

One same-cache replacement840b4b14 changes ONLY34additional incoming ordinary
removals:933events/470removed/114unchanged added/819original untouched. Exact14turns,
angles,cues,all preparation/breath records,knees and audio remain unchanged. Ten
focused source checks pass (the affected9 plus the actual03c counterexample/existing
FROZEN assembly target index regression), including all four unchanged SDK bindings.
Old03c and all old stages remain immutable; the replacement has a NEW private stage
and package binding.71 ran the SAME actual current-camera Flow+Boxing observer
on the FULL replacement: both local and actual PUBLIC cases passed, including all14
turns, preparation hits/real score,7rendered graces, transport, fresh restart and cleanup.
Owner tracker502633 accepts the scoped source/native/public3/3; public cases are
Flow1145 and Boxing1147. See `.plans/archive/2026-12-05-mixed-angle-choreography-contract.md`
for the retained private package and full evidence. Physical Quest comfort, original-six
and global integration remain separate, not accepted by these checks. No observer,
camera, threshold, default, schema, audio, model or cache change was made.

## Initial implementation snapshot (historical)

This is the old pre-AWS baseline, not the current deployment status.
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

## Library discovery (source contract)

Guests and free athletes can use both reads. Send a bearer token only for a signed-in athlete.

- `GET /v1/playlists/popular` returns `{window: '30d', playlists: [...]}` with public archive entries. Rank by completed playlist plays, newest first on ties. Preview by playlist ID. This is not the paid `/v1/stats/popular` distinct-athlete report.
- `GET /v1/workouts/for-you` returns `state: 'ready'` with `basis` (`taste` or `popular-fallback`) and an unsaved `workout`. Preview `workout.songs` in order. If `state` is `insufficient_catalog`, there is no workout to preview.

Only intentional discovery fixtures count toward Library ranking, not paid, creator or community totals. Workouts from server-marked test accounts stay in personal history but do not contribute to shared rankings, aggregate stats or For You popularity. See `.plans/2026-12-15-discovery.md` for deployment status.

## Athlete features (2026-12-01)

- **Tiers v2:** picks (`POST /v1/picks`, daily cap in server settings), library, daily playlist + archive, For You, activity events (`POST /v1/activity`). Plan: `gambit-bsgen/.plans/2026-12-01-aerobeat-tiers-v2.md`.
- **Curation:** playlist drafts, mechanical checks (incl. chart sanity: notes within the audio, no empty difficulty), curator → reviewer → Derrick → scheduled hand-off, `themeNotes`. Runbook: `aerobeat-vendor-aws/ops/curation/README.md`.
- **Roles:** `admin`, `dev` (→ `devMode` in `/v1/me`); admin route `/v1/admin/athletes/:id/roles`.
- **Athlete rating:** song_play v2 sections update the rating (`src/domain/athlete-rating.js`, vendored from aerobeat-web-gameplay 21bdbf8); `/v1/rating`, `/v1/rating/claim`, `/v1/rating/history`.
- **Capture Data:** `POST /v1/captures {bytes}` → size-locked presigned upload; `complete` is idempotent; opt-out via `PUT /v1/me/prefs {captureOptOut}`.
- **Chart sanity in the pipeline:** small overshoots past the audio are trimmed; anything else fails the job.
- **My Music (paid):** a private song library from file uploads (size-locked presigned PUT, then `complete`) or YouTube links (home-network relay); each song is `upload:<sha256>` and its charts are shared by hash. Personal playlists shared with friends; limits in server settings (`music.*`); confirmed copyright strikes can block uploads (`uploads_disabled`) pending separate reviewed account termination, which denies service access. Routes `/v1/me/rights`, `/v1/music…`, audio via `GET /v1/maps/upload/:sha/audio`. Code: `src/domain/music.js`. Plan: `aerobeat-web-assembly/.plans/2026-12-02-my-music.md`.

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

## Playlist song metadata (deployed December 17)

Requires the admin account tier. The developer-mode admin role alone is not enough.

`PATCH /v1/admin/playlists/:id/songs/:provider/:mapId` corrects one song on an
`approved`, `derrick_pending` or `scheduled` playlist. Use the provider and bare
map ID (BeatSaver ignores case). Send `title`, `artist` or both as strings of
1–200 JavaScript code units after trimming. Omitted fields are unchanged.
For example, `{"artist":"Example Band"}` adds a missing artist without rewriting the title.

Only admins may edit. A missing playlist or song returns 404. Ambiguous matches,
unknown fields, invalid values and other statuses return 400. Success returns the
full admin playlist (200). Changes append one log entry with the song key, actor,
time, unchanged status and old/new values for changed fields. Identical edits do
not write. Song identity, order, schedule, checks and review evidence stay intact.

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

### Weight (private health data)

`PUT /v1/me/weight {value, unit: "kg"|"lb", consent}` saves the athlete's weight on
their private social profile, next to birthday. It needs an age-set (13+) profile. The
server stores canonical `kg` rounded to 1 decimal plus the display `unit`; values outside
25–300 kg return 400 `invalid_request` and error messages never echo the value.
`consent: true` is required whenever no weight is saved (first set, or after clearing);
each consent is appended to `weightConsents: [{version, text, at}]` on the profile.
`DELETE /v1/me/weight` removes the value and, like SMS consent proof, keeps the consent
records; saving again needs fresh consent. Own `GET /v1/me` returns `weight: {kg, unit}` or `weight: null`.
Weight never appears on the Friends profile, friend cards, feeds, community,
leaderboards or public profile cards. `GET /v1/me/data` exports it with the profile and
`DELETE /v1/me` removes it with the profile. Resetting Friends (`DELETE /v1/friends/me`)
or an under-13 age correction also removes it. Weight PUT/DELETE responses are
`private, no-store`.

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

Copyright mail has a separate, default-off switch: `notify.dmca.email.enabled`.
It sends only transactional rows explicitly tagged by the DMCA domain with
`copyright:{noticeId,kind:"notice"|"counter_notice"}`. The existing private postal
setting and `notify.dmca.email.deliveryEventsReady:true` are also required. This
never turns on social mail or SMS. Historical untagged transactional rows still
require the existing global email switch; review/requeue them through the owning
DMCA flow rather than enabling social delivery to drain them.

`transactional()` returns an opaque `notificationId`. Protected delivery receipts
use the existing social store's `notifydelivery` partition, keyed by this ID.
`emailDelivery(id)` reads queued, accepted, delivered, bounced, complained,
suppressed or no-recipient state and the matching provider message IDs/events.
The receipt stores notice ID/type but no recipient, body or footer. These receipts
have no automatic expiry. The ordinary protected queue still expires after 30 days.
Only the private authorized AWS event consumer may call `recordEmailEvent()`;
there is no public delivery-event HTTP route. See the vendor README for deployment.

A successful send/SES MessageId records **accepted**, never **delivered**. Only an
actual SES Delivery event records delivery to the receiving mail server; it does
not prove mailbox placement, reading or appearance. Bounce/Complaint take
precedence over Delivery, including duplicate or out-of-order events. Provider
events and send acceptance occupy separate durable rows, so an event arriving
before send acceptance is not overwritten. Accepted/event-recorded rows are not
resent after a queue-delete retry. An ambiguous network failure before acceptance
is persisted can still retry a send; this existing queue is not an exactly-once
mail transport. Missing provider events remain an explicit delivery evidence gap.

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
2. **Review promptly.** `GET /v1/admin/dmca/review-queue` is a protected, contact-free view of received notices, oldest first. It includes unresolved/suspicious notices rather than automatically rejecting them. Derrick, the designated agent, reviews notices within two business days (Derrick's December3 15:07 coverage choice). Deadlines use the UTC U.S. federal business calendar; a24-elapsed-hour age flag is an internal escalation signal, not a staffed-weekend promise. Missing receipt times are flagged for correction. Inspect the full protected notice and record reasons; suspicious but facially complete notices still require human review. The approved read-only15-minute watchdog alerts the Coordinator on new queue/incoming-mail IDs; the Coordinator relays phone alerts to Derrick. Incoming-mail coverage must not be claimed before the human-owned Gmail forwarding rule is configured and verified.
3. **Preview and remove access.** `GET …/:id/plan` lists the affected material, serving objects, playlists, replacements, notifications and pending allegations without changing anything. `POST …/:id/action` tombstones the material and removes access. Retained content stays restricted; private audio is quarantined and its former serving key is removed so existing signed URLs cannot continue fetching it. Playlist/calendar replacement behavior is unchanged. Removal records an allegation, not a confirmed strike. Uploader notification IDs are retained in the protected result/audit; SES acceptance alone is not delivery.
4. **Confirm infringement and review the account separately.** `POST /v1/admin/dmca/strikes/:athlete {noticeId,decision:"confirmed"|"reversed",reason}` records an authenticated operator decision. Three active human-confirmed infringements within365 days meet the fixed published threshold. Pending, disputed, reversed, expired or unreviewed historical records do not count. `POST /v1/admin/dmca/accounts/:athlete {decision:"terminate"|"reinstate",reason}` is the separate human account decision. Termination requires three qualifying strikes and denies authenticated service access, including stale bearer identities—not only uploads. Account data is retained and billing management remains available. Reinstatement requires a reviewed count below the threshold; a counter-notice does not silently reinstate an account. GET the same account path to inspect standing/audit.
5. **Accept a full valid counter-notice.** `POST …/:id/counter` requires `from:{name,email,address,phone}`, `material` (removed material/former location), `signature`, `jurisdiction` and `statements:{mistakePerjury:true,jurisdictionConsent:true,serviceConsent:true}`. Protected records retain the complete affirmed copy for claimant forwarding and its notification ID. The related strike is disputed while the counter is processed. For one reviewed case, `POST /v1/admin/dmca/notices/:id/restore` applies the same timing/validation/court checks only to that notice and returns its updated record. Owned installed tests must use this exact route, never fall back to the global runner if unsupported. The normal due runner `POST /v1/admin/dmca/run` restores the same retained content/access without reupload or chart regeneration after the10-business-day lower bound, within the14-business-day window, unless `…/lawsuit` records court action. Other independent holds still apply. A restored strike is reversed with audit retained. Review reinstatement separately if an account remains terminated. Request-supplied test clocks are rejected; legacy incomplete counters require human re-review, not automatic restoration. Previously deleted historical bytes cannot be invented as recovered. Waiting periods use UTC calendar dates, excluding weekends and U.S. federal observed holidays; receipt time of day is preserved. This operational calendar convention is not legal certification.

Operators close a deficient notice with `POST …/:id/reject {reason}` after review; receipt/queue inspection never performs this action automatically.

What athletes see:
- A removed playlist comes back from `GET /v1/playlists[/:id]` as `{removed, replacement, songs: []}`.
- The daily carries `swapped: true` when today was re-pointed.
- `GET /v1/inbox` lists messages; `POST /v1/inbox/:id/read` marks one read.

Existing outbound copyright email subjects use `[AeroBeat-DMCA]` for the human-owned Gmail filter. The public form returns an on-page ID/status receipt; it does not currently send an email confirmation.

The published threshold is fixed at3 confirmed infringements within365 days; counter timing is fixed at10–14 business days. Historical strike/counter setting keys do not override that policy. `dmca.replacementGapDays` (14) still controls clean daily replacements.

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
