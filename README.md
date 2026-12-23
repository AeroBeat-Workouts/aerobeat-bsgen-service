# aerobeat-bsgen-service

## Selected choreography 1.2.12 (review source, not installed)

When no section starts in the legal Mixed interval, use one measured energy change. Pick the strongest absolute change between adjacent energy bins that fits after snapping to the authored beat grid. Keep the knee windows and at least 30 seconds at the beginning. Leave more than 30 seconds at the end of both audio and playable Boxing targets. The annotation identifies the authored cut as `energy-fallback`, not a detected section. A section counts only if it is also more than 30 seconds before the last playable target. If the only chosen section fails that check after edits, the producer picks once more from earlier sections or the energy change under the same rules.

Knees use qualifying drops first, then section starts, an energy peak or a central beat. The producer keeps the 3.6-second lead, 0.8-second recovery, 20-second spacing and six-strike limit. If knees block every legal Mixed section change, it reserves one change and picks knees again. If knees still block every Mixed change, including the energy fallback, Mixed takes the first legal change anyway and removes only the knee strike(s) that overlap it. It never removes the last knee; that song still fails with the typed Mixed error.

Boxing stance warnings start no earlier than 30 seconds and finish before the last 30 seconds of both the audio and the playable targets. If no section fits a Boxing span, the producer looks for an unblocked beat using the measured energy. The rule applies with lanes off and knees on too.

## Selected lane continuity (review source, not installed)

Ordinary hits can approach during a turn warning. Only hits or holds overlapping
the final gesture clearance (250 ms Flow or 600 ms Boxing before the gesture)
through one second after the pivot are removed for the turn. Scheduling, body,
knee and Mixed switch protection still use full presentation windows.

### Stored BeatSaver variants

`src/pipeline/bake-stored-variant.js` exports `bakeStoredVariant` for the Spark
runner. Pass the catalog, blobs, deployed converter, exact base `chartKey` and
`packageSha256`, and one selection from `variantSelections` (3 modes × 3 lane
settings × knees on/off). It reads an analyzed base and publishes all its
difficulties for that selection. Missing analysis requires separate work with
the original audio, not a new model run.

The runner uses the deployed 1.2.3 lookup keys without the optional Flow guard.
It writes a new compressed object before switching the catalog pointer. The
catalog, bundle and difficulty wrappers identify `bsgenVersion` and
`variantHeuristicVersion`; native packages keep their existing schema. A new
heuristic changes the tags, not the lookup key. Regenerate existing variants
before new bases; build all variants alongside each new base.

## Raw Flow guard (reviewed; deployment optional, not installed)

Conversion keeps the longest playable same-hand, same-beat chain containing the
original first note. Each swing must match its incoming and outgoing step within
45degrees; any-direction notes accept either. The shared source step covers new
bsgen output and cached-raw CPU conversion, without changing raw files or audio.
`flowChainFilter` records dropped source notes by difficulty and native chart.
The converter's `flow-chain-1.0.0` postprocess identity prevents stale cache reuse,
even when the authoring version is pinned. Existing raw needs no model/GPU rerun.

All70 recovered December10/11 source charts are unchanged by this rule. The
reported bug was instead reproduced after the SDK's camera near-hand remapping.
The isolated SDK fix at e9f5500 passes actual packaged public-runtime checks;
Root owns its post-hold client intake and real Webcam/Auto acceptance. Backend
deployment is optional and is not needed for that fix. The installed backend
remains ZIP741/f3/2048MB; no worker or cached chart migration was performed.

## BeatSaver source audio (installed December11)

The source backend was installed at06:28:29ET using the approved service0410278/AWS707531d product bytes. Lambda ZIP41a8089cdd00 and worker source3ced4533f3a3 were read back successfully; environment, IAM and launch template64 stayed unchanged. There were no old workers or active leases to drain.

New BeatSaver outputs store derived charts, not BeatSaver audio or covers. The v1
package audio manifest identifies a verified Published version, its download URL,
exact archive SHA256 and full original audio entry/SHA256. The browser obtains the
ZIP directly from BeatSaver and applies the recorded lead/gain once before native
export. Published40hex hashes are not archive64hex or audio64hex SHA256 values.

Legacy ready charts recover their original edits and aligned analysis from the
immutable raw manifest, never from the zero-edits server-final manifest. Generation,
producer and accepted native/chart identities stay unchanged. Changed delivery bytes
get a new content-addressed object and genuine package SHA; old objects are untouched.
Native export must replace any legacy final-audio reference with the browser's actual
rendered audio hash and recompute native/selected bindings.

All BeatSaver publishers use this path, including normal/Spark workers and CPU
selection/reconversion. Both `/audio` forms return `audio_unavailable`, without
signing an old S3 URL or recreating audio. New BeatSaver raw ZIPs omit audio and
covers; reconversion accepts missing covers and converted bundles have no inline
media. Upload, My Music, YouTube, ownership and DMCA paths remain unchanged.

Actual live ordinary b769/5E and paid selected6b55 packets passed source recovery,
original edits/analysis, unchanged raw/native/chart identities and15 native-package
validations. Both BeatSaver audio forms returned422 without a URL; guest selected,
invalid selection and private authentication guards passed. Upper/lower5E metadata
and the original completed request agree on the new source package.

The backend is ready for467's separately assigned paired browser/cold-generation
E2E; that playback is not claimed here. Backend2 ran no model/Spark/bulk or live
backfill, and made no IAM/credential change or media deletion. Historical stored
media remains until separately authorized cleanup. See
`.plans/2026-12-11-source-audio-backend-rollout.md` for the exact deployment,
rollback and results; the December10 source-audio contract retains local history.

## Historical installed server-final BeatSaver audio (2026-12-10)

Ordinary BeatSaver packages, including daily and selected profiles, now prepare
final Ogg Vorbis on the server. The existing v1 delivery manifest declares
`source.serverDelivered: true`, the final byte SHA and zero remaining lead/gain
edits. `/audio` delivers those final bytes as `audio/ogg` through the existing
signed-file path (five minutes or less) to avoid Lambda's response size limit.
Browser clients use `/audio?as=url`, then fetch the returned `url` separately
without a bearer token, as they already do for My Music. A cross-origin302 would
otherwise change the browser Origin to `null` and fail the existing bucket CORS.
The JSON is `{url, expiresIn}` and must not be cached. Plain `/audio` remains a
302 for ordinary HTTP downloads. The package keeps its existing song filename.
Headsets must not replay the original audio edits.

Existing cached packages upgrade on their normal next request. The service reuses
an available final rendition from the same generation and retains audio for24h.
Expired audio is recreated from the immutable raw source manifest, without model
analysis or chart regeneration. Raw archives, chart IDs, chart timing and aligned
analysis stay unchanged. Only final audio fields and necessary native package and
selected-binding hashes change. Planning/reconversion always reads the original
raw manifest so the audio lead is never counted twice.

This P0 targets the reported public BeatSaver path. Private library/upload and
YouTube ownership, copy and redirect contracts are unchanged. The installed
2026-12-10 check verified b769's final5,694,704 bytes, matching manifest/native
hashes and exactly150ms added decoded lead. A real public-origin browser downloaded
the same bytes through the JSON URL flow. These are API/audio checks, not a claim
about headset performance or client publication. Local codec tests alone are not
deployed-product acceptance; installed status lives in Backend2's native
tracker rows `server-final-audio-ordinary`, `server-final-audio-selected` and
`server-final-audio-lazy-cache`. See `.plans/2026-12-10-server-final-audio.md`.

## Ready-cache source catalog

The installed source backend canonicalizes new hexadecimal BeatSaver IDs while
preserving historical chart keys, map values and native bytes. Actual uppercase5E
and lowercase5e now return the same ready generation. Default requests can reuse
compatible accepted older producer output; explicit version/weights pins stay
strict. Published provider hashes remain distinct from archive SHA256s.

One analyzed ordinary base can serve ordinary Flow/Boxing and CPU-derived selected
families. Ready hits do not enqueue or wake a launcher. Active leases stay intact;
queued analyzed work can be joined/promoted. New EC2 worker code excludes background
priority0 even with the legacy bootstrap setting. These routing/pool behaviors have
focused source checks; actual cold-worker playback belongs to467's separate E2E.

Live metadata backfill, watchdog, stored-media cleanup and bulk Spark remain held.
The historical Spark wrapper still needs selected-source/analyzer/window integration;
do not run it as-is. Paying uploads and YouTube behavior are unchanged.

## Cold searched-song conversion

A cache miss can take several minutes, including starting the GPU worker. A `202`
from `POST /v1/picks` supplies the existing request `Location`. Poll that exact
location: `queued` and `leased` mean work is pending, not failed. A completed
request supplies `chartKey` and `packageSha256`. That SHA identifies the stored
gzip artifact, not necessarily a recompressed HTTP response. The ordinary package
contains the full difficulty ladder, including Expert. Ordinary Flow/Boxing with lane changes
and knees off does not require a selected-profile selector.

The client's 120-second foreground wait is not a server generation deadline.
Stopping the workout wait does not cancel the server job. Keep pending distinct
from failure and allow later re-entry without blindly submitting another job.
Ready-song activation is separate from the initial GPU conversion. The first
ready read on the historical installed path can prepare final audio. Phase2B's
local source candidate instead recovers source instructions without rendering or
hosting BeatSaver audio.
The installed path described here can still have separate uppercase/lowercase
identities. The local Phase2A candidate above repairs new identity and compatible
legacy reuse; no installed metadata backfill or deployment is claimed.

The December 10 investigation verified an existing ordinary Linkin Park/5E
conversion after 9m5s, then valid Expert charts and final Ogg through GETs. This
recipe had null musical analysis and no selected-profile selector. Current Preview
omits the API selector for Flow or Boxing with lane changes and knees off. Mixed,
lane-turning or knees-on choices send `selected-v1` and require analysis1.0.0.
The ordinary cache can serve a matching ordinary request; it does NOT prove a
cached/no-model selected POST. Paid native setup can enable knees, so inspect the
actual captured choices. No signed-in pick POST was exercised by those historical
GET checks. Live POST QA is separately C4/Integration-owned; this local candidate
is not authorization to run it. See `.plans/2026-12-10-beatsaver-spark-prebake.md`
for the corrected client contract and planned charts-only/source-audio migration.
Those historical observations do not attest the Phase2A candidate or a new deployment.

The user's historical job is not confirmed. Integration owns the pending-state UI
fix and full Search-to-Play proof. No new backend release or model run was needed
for the ordinary check. See `.plans/2026-12-10-search-conversion-failure.md`.

## Private recording-analysis compute admission (source candidate)

`createRecordingAnalysisAdmission` in `src/domain/recording-analysis-admission.js`
reuses the recording store's `read`/`transact` seam under a private project key.
It adds only `analysisAdmission` to the existing mandatory snapshot collections.
Worker3 must call it **before** submitting CPU analysis, across every analysis entry
point, using the same shared project store. This module does not launch workers.
Root20:47 clarification: **video assembly/finalization is always outside this
analysis budget**. Capture must still publish, play and replace the oldest recording
normally when analysis is paused, busy or unavailable.

Trusted factory settings are required: `rateMicrousdPerBilledSecond` (positive
integer micro-US dollars, conservatively rounded UP for the full configured CPU
and memory price per billed wall second), `worstCaseBilledSeconds` (positive integer
maximum billed CPU-analysis job wall time, including its startup and preparation), and `monthlyLimitMicrousd`
(positive integer at most10000000 = $10). There is no default AWS price. Missing or
invalid settings refuse analysis. Storage and playback are not this compute budget.
Runtime6364 owns actual pricing, resource limits, enforced wall deadline, global
configuration, no-idle lifecycle, alarms, deployment and controlled-cost testing.

- Read-only `preview()` supports create/start warnings. It uses only
  `store.read(PROJECT)`, never reserves, transacts, submits or creates ledger state.
  It returns `{status:"available"}` or the refusal reasons below, with no rates,
  spend or ledger fields. Missing settings refuse without reading; storage failure
  propagates so the caller can mark **analysis only** unavailable, never block
  recording capture. Availability is not a reservation or future-admission guarantee.
- `admit({athleteId,sessionId,deviceId}, submit)` derives a canonical job key,
  atomically reserves worst-case cost and the one global slot, then invokes
  `submit({jobKey,deadlineAtMs})` once outside the transaction. The provider must
  honor this absolute deadline and disable submission SDK retries. Concurrent or
  repeated same-job calls return `status:"existing"` and never resubmit. Successful
  submission returns `status:"submitted"`; thrown/unknown submission returns
  `status:"held"` and retains cost/slot. A process crash before submission also
  retains them. Only trusted reconciliation may resolve uncertainty; do not use
  a new ID, re-reserve, or interpret a lost response as proof no job ran.
- Budget refusal is `status:"refused", reason:"monthly_compute_budget"` with
  `nextMonthAtMs` and message **Analysis is paused this month.** Worker3 maps it to
  existing private-feedback unavailable behavior, not fake queued work. Global
  busy uses `reason:"analysis_busy"` and must be deferred separately. Missing
  settings use `analysis_configuration`; a recorded overrun uses
  `analysis_cost_overrun`. No new public settings or endpoint are introduced.
- Trusted-only `finish(ids,{billedWallSeconds})` charges rounded-up actual billed
  **CPU-analysis job wall time**, including its startup/preparation but excluding
  separate video finalization, using the reservation's stored
  rate. It releases unused reservation and the slot atomically. Repeat completion
  returns the original charge. Actual cost above reservation is retained and
  latches future admission closed for operator review; no automatic reset exists.
  Never expose settlement to athlete requests. A confirmed never-started job may
  settle at zero; an ambiguous provider response may not.
- Active work blocks new work even after a UTC month rollover or its deadline.
  Settlement conservatively charges full actual cost to every UTC calendar month
  touched, rather than guessing a prorated bill. This may pause more analysis than
  strictly necessary, but cannot silently forget cross-month exposure. Normal
  clean UTC month rollover restores the budget, unless an overrun is latched.

Focused source check: `node --test test/recording-analysis-admission.test.mjs`.
These eleven cases use the real atomic local file store, including concurrent store
instances, and a discarded-CAS-attempt wrapper. Run this explicit command alongside
`npm run check`; the legacy `.test.js` discovery does not select `.test.mjs`.
No installed, globally deployed cost-cap or actual AWS pricing claim is made.

## Internal nightly operations email (source only)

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

The existing social store retains immutable, account-scoped completion timestamps
with atomic first-write-wins insertion. Readback derives awards deterministically;
there is no client grant route, new anti-cheat service, or browser-storage backfill.
Account deletion clears these records; deleting only Friends data does not.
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

Premium applies to explicit Boxing/other modes and musical variants. Omitted/null
selections retain the ordinary dual Flow+Boxing bundle and historical cache identity;
bundle contents alone are not a paid selection. No request is silently coerced to
Flow. BeatSaver audio remains provider-streamed; no shared-song audio store or
cross-athlete private-audio deduplication is enabled. Existing private/legacy
admission and provider resource safeguards remain in place.

## Running

```sh
npm test          # full service suite
node --test test/selected-musical-baker.test.js  # one file
node --test --test-name-pattern='equal duplicate beats' test/selected-musical-baker.test.js
npm run check     # + seam and cross-repo taxonomy contract checks
```

In a paired checkout where linked packages resolve dependencies from this service, put `--preserve-symlinks` before `--test`.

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

Without a selected-v1 profile, omitted `musicalAnalysisVersion` defaults to null for
historical cached-map identity. Explicit `musicalAnalysisVersion: "1.0.0"` or a
selected-v1 profile selects baked analysis. Those workers require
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
Omitted or explicit `musicalAnalysisVersion: null` retains the exact historical identity;
old queued payloads without the field remain unannotated. Existing package-by-key
reads remain byte-for-byte unchanged. Explicit1.0.0 lookup targets a separate analyzed
recipe and may miss until generated. Converter-only changes preserve baked annotations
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

## Selected workout profiles

The existing picks/requests API accepts exactly
`recipe.musicalVariants: {profile:"selected-v1", mode:"flow"|"boxing"|"mixed",
lane:"off"|"90"|"360", knees:boolean}`. Unknown fields and coerced booleans are
rejected. Timing policy remains server-owned; clients do not supply it.
Public Flow with lane off and knees false remains free. Mixed, Boxing, lanes and
knees require paid/admin access, including package and poll reads.

Selected requests automatically require baked analysis1.0.0. Matching analyzed
raw charts serve all selected profiles through CPU-only conversion, with separate
final keys bound to the selector and preset1.2.0. Historical unannotated raw is not
a matching analyzed base; first use can queue generation. Omitted selection and
ordinary/default cache identities remain unchanged.

Keep the same selector as JSON in `musicalVariants` on metadata/package/audio GETs
and polling; queued responses include it in Location. Ready responses return
`selectedMusicalProfile`. Requested modifiers also return their availability:
`kneeStrikesAvailable`, `modeSwitchesAvailable`, or `laneChangesAvailable`.
A song mathematically too short for a requested modifier reports its flag false
and an explicit `Song is too short for ...` message; long songs never silently
succeed with ON and zero moves. Flow lane-off knee-only output uses an empty,
unselected carrier, not a positive full-circle route. Both lane choices use the
existing version4 `lane-turns` plan; 90° stays in the front arc. Knees retain the
canonical phase fields. Preset1.2.4 uses2000/1000/600/800ms for preparation,
READY hold, strike descent and recovery; historical presets retain their original phases.

### Song-modifier rulebook v1

**Approved by Derrick, December 9 at 11:59 ET.** This is the canonical producer
contract implemented by selected preset1.2.4, replacing preset1.1.0's gap-only
policy. Preset1.2.1 corrected the selected song endpoint. Derrick's December11
policy update in1.2.2 allows one genuine Mixed switch instead of requiring two.
Preset1.2.3 corrects Flow's final four-note swing and samples local buildup energy.
Preset1.2.4 adds a full READY second and left-first alternating single-knee strikes.
KneesON uses annotation schema5/planner5.0.0; kneesOFF retains schema3/4. Historical
schemas1–4 keep their original validation rules. This source update is not installed;
the live lane release remains preset1.2.3 until coordinated client/backend intake.
Only selected derived cache identities change; the raw/generator and frozen base
converter identities remain unchanged. Source implementation is not a deployment claim; the active release plan
records installed status. Numbers may be tuned after playtesting, not silently
changed by clients.

#### Global rules

1. The server writes a **derived chart for each selected modifier set**. Original
   charts and audio never change; changed derived packages get regenerated hashes.
2. Moves **replace ordinary notes in their own choreography window**. They do not
   wait for a naturally quiet gap. Existing native movement and hit checks remain
   real; the producer makes room rather than giving runtime immunity.
3. Moves anchor on genuine analysis1.0 musical moments—section starts and drops—
   snapped to the beat grid. Apply audio lead exactly once. Do not invent analysis
   or insert events in the UI.
4. **ON guarantees visible moves.** An enabled modifier meets its minimum count.
   Only a song too short for that minimum is explicitly marked unavailable for
   that modifier; never silently return ON with zero.
5. Overlapping windows use this priority: **knee > mode switch > lane change**.
6. Every song ends facing **12 o'clock**.

#### Knee strikes

- Place them at real drops. Clear a4.4second window: grab rings first for2000ms,
  then a1000ms READY gap, one knee target during600ms descent to the drop, then
  800ms respite before ordinary Flow/Boxing targets resume.
- The native consumer requires the grab by holdStart to guarantee that READY gap;
  it uses the authored phase times, not a second clock.
- The striking knee starts LEFT and alternates LEFT/RIGHT for every grab-hand
  profile. `endpointSide` selects the one knee target independently of `hands`.
  Mirror flips the side through the existing consumer transform.
- **One genuine eligible drop is enough**, up to **six per song**. A song with
  zero eligible drops explicitly reports knees unavailable; never fabricate anchors.
  This follows Derrick's one-opportunity precedent, confirmed by C4 on December11.
- At least **20 seconds between strikes**.

#### Mode switches: Mixed

- Place them at section changes, replacing about **2.5 seconds** of notes with a
  transition.
- Minimum **one genuine switch per song**; start in Flow and switch to Boxing.
  Further eligible sections keep alternating. A song only needs room for one full
  cue/switch/recovery window; the30second pre-switch dwell still applies.
- Stay in each mode at least **30 seconds** before switching; alternate Flow and
  Boxing.
- Selected choreography uses the original audio duration plus its one recorded
  lead, not the shortest difficulty's last-note duration. Genuine section changes
  in the remaining audio are still eligible. This changes only selected conversion
  cache keys; expensive generator identity and original charts/audio stay unchanged.

#### Lane changes: 90° and 360°

- There is **no fixed cadence**. Jump size follows song energy: small **30°** steps
  in calmer sections, larger jumps up to **90°** at high-energy moments and drops.
- **No quiet gap is required; notes keep playing.** Replace only a short
  choreography window for each change.
- Flow's last preparation swing is **ONE same-beat FOUR-note double-arm swing
  toward the new lane**, two adjacent directed notes per hand—not four repeated
  double-note swings. Boxing uses a short rest, then a hook toward the new lane.
  Allow about **one second of pivot grace** before the new lane's notes.
- Before a big drop, make a few rapid changes with few notes each, then hold one
  lane through the drop. The24/16second buildup opportunities use actual local
  RMS at their snapped grid times, not the future drop's energy or kind. Missing
  local RMS stays calm rather than borrowing a future peak. The final8second
  drop lead retains its large90° jump; final return steps remain geometric.
- Keep the sign and new lane in view. Return to **12 o'clock for the final stretch**.

#### Required checks

Use the three existing genuine analyzed bases **751f, 6b55 and 6932**, CPU-only:

- Knee count meets its minimum and 20-second spacing.
- Mixed meets its minimum, alternates, and respects 30-second dwell.
- Lanes start/end at 12 o'clock and jump size follows energy.
- No ordinary notes remain inside any replaced window.
- Original charts remain unchanged; derived package hashes are regenerated.

Then exercise the installed API and real receiving client. A source fixture or
empty packet is not positive-event acceptance. Placement rules above are separate
from runtime knee hit-judgement tolerances.

Use compatible normal authoring with closed typed-v3/v4 annotations; the frozen
v2-only dependency is insufficient. The focused command is
`node --test test/selected-api-cache.test.mjs`; `npm run check` also invokes this
file explicitly because the regular runner discovers only `.test.js` files.
The cache suite injects an annotation seam; the existing musical
pipeline/baker suites also exercise real baking and strict export/load. Source
checks are not deployed acceptance; actual returned-package/chart-start proof is
owned by the receiving integration lane.

## Opt-in Mixed and heading annotations

The historical full-selection recipe remains available. Omission/null changes no
existing recipe hash, chart bytes or output fields. This form requires explicitly
selected current baked analysis and the following **complete** object:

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
converted blob digest includes the annotation. The schema/validator and pure planner
come from authoring review `review/backend2-mixed-annotations`, based on planner
`bfb6fef18d6efdbdf33980ba4bacb8b418421805`; see the owning Mixed integration plan
for exact tested pins.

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

This is generation/export/cache source integration, not new model inference,
installed gameplay or a runtime consumer. Clients must deliberately consume this
sidecar; the existing audio-attachment/AEROPKG1 path does not silently add it to strict
song packages. Production safety policy, runtime selection/cue handling and actual
Mixed/turning play remain separate owning integration work. No UI was changed.

## Status

Pre-AWS. Product logic, seams, local implementations, API handler, dev server, and
tests are in place and verified against real hardware: five real maps generated a full
star ladder and passed AeroBeat's own intake gate.

Not yet built, deliberately: AWS provisioning and `aerobeat-vendor-aws`,
multi-version corpus retention, playlist and batch endpoints. Those need Derrick.

See `aerobeat-docs/docs/architecture/generated-chart-service-api.md` for the client
contract.

## Private workout recording control (local reference)

`src/domain/workout-recordings.js` and optional `createApi({recordings})` provide
same-account recording setup/control, one or two consenting cameras, server Pro
creation, three retained slots and private deletion/playback. A replacement keeps
its old slot until ordered silent video has been inspected and stored. The local
adapter reuses BlobStore and real ffprobe; test video is generated synthetically
with ffmpeg. No video enters numeric Capture Data.

Registration adds `kind: "player" | "camera"`, independently of video `role`.
A single `{kind:"player",role:"front"}` participant supports one-page webcam play
and recording; `{kind:"player",role:"player"}` is VR/gameplay-only, while dedicated
cameras use `{kind:"camera",role:"front"|"side"}`. Without kind, legacy role player
infers player; front/side infer camera. Camera kind cannot use role player. Only
stored player kind may Start; a Start-body kind cannot upgrade a registered camera.
Front/side remain video-eligible regardless of kind, with existing readiness,
upload/finalization, Feedback and playback rules. No second tab or unique-player
gate is introduced. Registration returns kind and camera commands include it.

This is **not deployed Form Tips acceptance**. Feedback explicitly reports analysis
unavailable; there is no pose worker or invented metric. Production transactional
storage, media access/revocation, scheduled cleanup and account-removal composition
still need integration. Limits are configurable **LOCAL TEST defaults only**:
128MiB cannot hold a typical30-minute two-camera playlist. Production must choose
playable caps and a suitably bounded/streaming media adapter; no readiness is claimed.
See `docs/workout-recordings.md` for frozen DTOs,
local runtime seams, deletion semantics and the next executable integration step.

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
- **Portable calibration (0.1.4 source/local):** `PUT /v1/me/prefs {bodyMetrics}` and `GET /v1/me` preserve strict native webcam/XR profiles across sessions. Source profiles merge; null clears them. Input mode and raw/room tracking stay local. Native dimensions are not a promise of anatomical measurements. Contract: `docs/account-data.md`.
- **Own-account data (0.1.4 source/local):** `GET /v1/me/data` exports owned JSON and one-hour private-file downloads. `DELETE /v1/me` removes actual owned data and cancels only owned AeroBeat-plan subscriptions without charges/refunds. A `202 deletionPending` means application cleanup finished but the existing nightly must finish minimal identity removal; sign out without claiming final closure. Legal-retention and issued-grant limits: `docs/account-data.md`. This is not Friends-only reset or installed acceptance.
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
preferences. Teen/adult band changes are logged as `audit#…` social items containing
only the old/new bands and time.

An adult-to-teen correction locks handle search and score sharing off, cancels
active and pending SMS opt-in (retaining the existing consent proof), and turns off
all social email except friend requests. Queued alerts recheck the current teen
rules before sending. Becoming adult does not turn sharing or notifications back
on automatically. Under-13 corrections use account removal and delete the social
profile, unique keys, friend graph, music-rights acceptance and all prior age-band
audits, without writing a new under-13 audit. Phone-based SMS consent and opt-out
proof retains its existing legal retention behavior. Guest play remains available.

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
