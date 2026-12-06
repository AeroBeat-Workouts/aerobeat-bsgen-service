# Portable measurements, account export and account removal

**Source/local contract, not installed production acceptance.** These APIs act only
on the signed-in athlete. A request body cannot choose another account. Anonymous
requests and the special admin token cannot export or delete an athlete. Genuine
current Cognito-user checks remain required. A copyright-terminated account may use
these two data-rights routes, without regaining ordinary service access.

## Portable measurements

`PUT /v1/me/prefs` accepts `bodyMetrics` alongside the existing preferences.
`GET /v1/me` returns the saved value in `prefs.bodyMetrics`. Responses are private
and not cached. A non-null save requires a known teen/adult profile under the current
under13 exclusion policy. Guests and unconsented under13 players have no durable
server calibration. Input mode remains device-local.

The envelope is `{schemaVersion:1,profiles:{webcam?:W,xr?:X}}`, with at least one
profile and at most 8192 UTF-8 JSON bytes. All nested objects have closed keys.

- `W = {version:1,units:'projected_world',shoulderWidthWorldUnits,shoulderToWristWorldUnits:{left,right},padding:{left,right,top,bottom}}`. Width and measured arms are finite positive numbers. Either arm may be null, not both. Padding is finite and nonnegative.
- `X = {version:1,units:'metres',armSpanM,shoulderHeightM,eyeToShoulderM,spanMeasurement}`. Dimensions and `shoulderHeightM+eyeToShoulderM` must be finite; individual dimensions are positive. `spanMeasurement` is `both`, `left-derived` or `right-derived`.
- A save merges supplied source profiles with the latest stored profiles. Saving webcam preserves XR and vice versa. `bodyMetrics:null` clears both. The response is `{prefs:{bodyMetrics:mergedOrNull}}`; unchanged other preferences need not be echoed.
- These are native calibration dimensions, not independently measured anatomy or full body height. Webcam values describe projected scene geometry, not metres. XR preserves the existing native shoulder-projection policy. The client reanchors locally; no camera/room placement, raw frames, device identifiers or active global mode are stored.
- Unknown fields/versions, arrays, invalid numbers and the provisional flat metre schema are rejected with `400 invalid_request`, without changing preferences.

## HTTP results

- `GET /v1/me/data`: `200` with the version-1 export below.
- `DELETE /v1/me`: `200 {deleted:true,retention:{...}}` when application and identity cleanup finish.
- If application cleanup and subscription cancellation finished but final identity removal failed, deletion returns `202 {deleted:false,deletionPending:true}`. The account cannot be used again; the existing nightly task retries the minimal remaining identity record. The client should sign out, not describe final identity closure as completed.
- A failure before that durable marker returns an error, not success. The current credential remains usable for retry, although already-deleted application data is not rolled back.
- Anonymous/deleted/marked credentials receive `401`. All export/delete responses use `Cache-Control: private, no-store`. `DELETE /v1/friends/me` remains Friends-only.

## Export contents and private files

The JSON includes `schemaVersion:1`, `exportedAt`, account email/tier/roles/preferences
(including measurements), social profile and owned social items, activity/rating
history, picks, retained usage, achievements, ghost metadata, own reactions on other
workouts, authored reports, involved referral records, queued notifications and the
account's phone consent/opt-out proof. Physically stored expired owned items are included.

Other users' private data and incoming reaction bodies are excluded. Device grants,
invitation bearer tokens, verification codes, provider bindings, passwords, stored
signed URLs and internal serving pointers are omitted. Protected copyright records
may contain other people's information and are not dumped into this self-export.

`files` lists actual owned capture/library prefixes, including unfinished uploads,
and pending/published ghost files belonging to the account. Each entry contains
`kind`, `key`, optional `bytes`, a new `downloadUrl` and `expiresIn:3600`. These grants
exist only in the response. Download files before expiry. Bytes are not embedded in
JSON; this is a manifest with downloads, not a single offline audio archive.
Quarantined copyright material is not served.

When private recordings are configured, `recordings.sessions` additionally contains
the account's recording metadata and derived personal analysis from its private
snapshot. `files` also includes physically existing owned recording clips and
uploaded source chunks, including unfinished uploads. These use `recording-video`
and `recording-chunk` kinds, session/device IDs and the same private recording
adapter's newly generated `downloadUrl`, `expiresAt` and `expiresIn:300` grants.
Already-cleaned or never-uploaded chunks receive no dead download links. This
export does not sweep or erase source media while producing the inventory.

## Cleanup, billing and recovery

The helper removes ordinary owned metadata and actual private bytes, not merely a
Friends profile. It stops SMS enrollment; removes captures/library files; repoints
shared upload generation to another actual owner's file; and reuses ghost,
achievements, Friends activity/graph/profile cleanup. It also removes orphan ghost
metadata, old handles, expired account items, music reverse indexes, invitations,
outgoing shares/reactions, ordinary moderation and authored reports, uncredited
referrals, ordinary alerts, activity/rating history, picks/counters, usage and approved
device grants. Configured private recordings are forgotten before billing/identity
finalization: owned source chunks/clips and participant/personal-analysis snapshot
fields are removed through the existing recording cleanup. The shared analysis
cost ledger and outstanding financial reservations remain, as does the original
durable cleanup for an issued PUT that can still arrive before expiry. Other
users' profiles, workouts, music, playlists and private recordings remain.

The existing Stripe adapter then lists the account's subscriptions and cancels only
unambiguously owned subscriptions whose complete items match the configured
AeroBeat plan. It does not create/discover a customer, cancel another product or
ambiguous subscription, refund, prorate, create a final invoice or charge. Financial
records remain. A cancellation failure prevents the deletion marker and identity
invalidation; it does not falsely report completed deletion.

After application cleanup and cancellation succeed, the existing athlete row is
replaced with only its ID, identity bindings, free tier, deletion flag and retry
timestamps. Email, measurements, roles and billing reference are removed. Existing
identity aliases remain until final cleanup, so old credentials cannot bootstrap a
replacement. Marked rows reject further updates. Final Cognito/athlete deletion is
idempotent; a failure retains this minimal marker for the existing nightly retry.
No new table, job service or cross-provider transaction is introduced. The original
under13 cleanup order remains separate and unchanged.

Deletion is not a global lock across devices. Other already-running application
requests can race cleanup. Issued private PUT grants cannot be individually revoked
and may recreate bytes during their existing one-hour lifetime. Ghost withdrawal
prevents publication of erased runs, but this slice adds no S3 revocation policy or
second purge. Previously downloaded data cannot be recalled. Do not claim instant
revocation of every previously issued grant.

## Narrow retained records

- **Copyright:** existing notices, decisions/strikes, delivery evidence and quarantined material remain for legal handling. An ordinary library item's title/shares are removed; only its held reference remains. There is no new retention duration or restored library owner index.
- **SMS:** existing consent/opt-out proof keeps its five-year expiry. Active ownership and verification codes are removed; proof does not mean enrollment remains active.
- **Financial/shared:** already-applied referral audit and provider payment records remain. Shared chart caches and project compute/accounting records are not private account files. Other products are not canceled.

These exceptions never justify keeping ordinary profiles, measurements, exercise
history, captures or private music.

## Composition and checks

`createAccountData({athletes,social,activity,ratings,picks,usage,kv,blobs,files,friends,graph,friendActivity,achievements,ghosts,removeAccount,now?})`
returns `export(id)` and `remove(id)`. Lambda injects `createAccountRemoval(...).finish`
as the final callback and runs its `resume()` from the existing nightly task. Required
cleanup methods are checked at composition rather than silently skipped.

AWS uses existing S3 Get/Put/Delete/ListBucket and Dynamo operations, including
TransactWriteItems for atomic minimization/alias guards. Existing deployment role
templates already grant the relevant operations. Installed permissions were not
inspected or changed in this source slice; no IAM policy is applied here.

`test/account-data-http.test.js` drives actual loopback HTTP, durable stores, private
file downloads and the real Stripe adapter with an injected offline transport. It
covers owned export/delete, a post-Cognito row failure, pending status, denied old
credentials, retry completion, no duplicate cancellation and a second preserved
account. Domain and AWS SDK tests cover fuller data inventory, legal retention,
pagination and failure cases. The local Node22 Lambda build/import also exercises
composition and authentication. These are source/local results, not live providers,
installed acceptance or emulator proof.
