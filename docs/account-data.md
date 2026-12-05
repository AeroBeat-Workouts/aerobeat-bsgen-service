# Account data export and ordinary account removal

This is a source/local-test contract, not a deployed endpoint. The API owner
composes `createAccountData` from `src/domain/account-data.js` and supplies only
the currently authenticated athlete ID. A body parameter must never choose an owner.
The existing Cognito current-user lookup and deleted local-session checks remain
mandatory. This helper is separate from Friends-only profile deletion.

## Composition

`createAccountData({athletes, social, activity, ratings, picks, usage, kv, blobs,
files, friends, graph, friendActivity, achievements, ghosts, removeAccount, now?})`
returns `export(athleteId)` and `remove(athleteId)`. All stores and cleanup domains
are mandatory. Missing cleanup methods fail composition instead of silently skipping
a class of data. `removeAccount` is the existing Cognito/athlete identity-removal
adapter; the helper calls it only after recoverable application cleanup succeeds.

## Export

The version-1 JSON contains the account's email, tier, roles, preferences (including
body measurements), social profile and owned social items, own activity and rating
history, picks, raw retained usage, achievements, ghost metadata, own reactions on
other workouts, reports authored by this account, referral records involving it,
queued notifications and its phone consent/opt-out proof. Other users' profiles,
private activity, audio and incoming reaction bodies are not exported. Expired but
still physically stored owned social items are included. Device sign-in grants, invitation bearer tokens,
verification codes, provider identity bindings, passwords, tokens, internal file
pointers and stored signed URL fields are omitted. Copyright notices may contain
other people's protected information and are not dumped into this self-export.

`files` enumerates actual private capture and library-audio owner prefixes, including
unfinished/unindexed uploads, plus pending/published ghost objects whose metadata
belongs to this account. Each manifest entry contains `kind`, `key`, optional
`bytes`, a newly generated `downloadUrl` and `expiresIn:3600`. These response-only
grants are not persisted. Download the files before they expire. Bytes are not
embedded in JSON, since an audio library can exceed Lambda's response limit.
Quarantined copyright material is not served through this export.

## Removal and retry

Removal stops active/pending SMS enrollment using the existing consent-retention
function. It deletes owned capture/library bytes, repoints a shared upload-generator
pointer to another real owner's copy (or removes that obsolete pointer), and reuses
the ghost, achievements, Friends activity, graph and profile cleanup domains. It
also handles orphan ghost metadata, historical claimed handles, expired account
items, music reverse indexes, invitations, outgoing playlist shares, its reactions
on other workouts, ordinary moderation data, authored reports, uncredited referral
records, noncopyright queued alerts, activity/rating history, picks/counters, usage
and approved device-code grants. Other users keep their profiles, workouts, music,
ratings, achievements and playlists. Only cross-account references to the deleted
account are removed from those records.

No cleanup exception is swallowed. A failed application write/delete leaves the
identity backing the current credential intact, allowing a retry. Already-deleted
application data is not rolled back; later attempts continue idempotently. Only after
these operations complete does `removeAccount` remove Cognito and athlete identity
records. A provider failure during that final multi-identity operation can still be
partial: if Cognito deletion succeeded before athlete-link removal failed, the
operator must finish identity cleanup using the same athlete ID. The helper does not
claim a cross-provider transaction or create a job service.

This is a synchronous operation, not a snapshot/lock across concurrent devices.
Serialize deletion against other activity operationally; concurrent outstanding
requests can race cleanup. Existing private PUT grants cannot be individually
revoked: they remain valid for their existing one-hour lifetime and may recreate
an object after deletion. Ghost withdrawal markers prevent publication of erased
runs, but there is no new S3 policy or scheduled second purge in this source slice.
Previously downloaded data cannot be recalled. These limits must not be described
as instantaneous revocation of every existing grant.

## Narrow retained records (ordinary deletion, not under-13 policy)

- **Copyright:** protected notices, decisions/strikes, delivery records and existing
  quarantined `dmca-retained/<athlete>/` files remain for legal handling. Only the
  minimal notice/quarantine reference remains in a held library item; its ordinary
  title/playlists/shares are removed. Its music reverse owner index is removed, so
  a future put-back does not recreate a deleted library. Copyright queues/receipts
  keep their existing retention. This does not add a new retention duration.
- **SMS:** phone consent and opt-out proof use the existing five-year expiry. Active
  ownership and verification codes are removed. Previous proof is not an active
  subscription to alerts.
- **Financial:** already-paid/credited referral audit remains; unrelated project
  compute/accounting records and shared chart caches are not account data. Provider
  billing/payment records are not erased or altered. **Deletion is not subscription
  cancellation. Use billing management before deleting a paid account.** This slice
  has no new cancellation/refund/provider seam.

These are specific existing record classes, not a blanket retention exception for
normal profiles, measurements, exercise history, capture files or private music.
The helper does not change the independent under-13 policy or relabel Friends-only
reset as account removal.

## Vendor requirements and checks

The AWS blob adapter supplies key-only, paginated `listKeys(prefix)` without loading
private audio into memory. The API role needs `s3:ListBucket` for `captures/`,
`library-audio/` and `upload-meta/` on the existing project bucket, along with the
existing required object Get/Put/Delete permissions. The current vendor
`ops/deploy.sh` role template already includes these bucket-wide permissions; the
installed role has not been inspected or changed here. Dynamo cleanup uses existing
Get/Query/Scan/Put/Delete operations on the existing tables; no new table or job
system is introduced. No IAM policy is applied by this change.

`test/account-data.test.js` populates two synthetic accounts over real durable local
stores and checks export isolation, physical files, reverse-index/shared-pointer
cleanup, retained legal evidence and retry after blob/store/identity failure. The
vendor `test/account-data-stores.test.js` exercises actual AWS SDK commands through
mock transports, including pagination and propagated failures. Neither establishes
live AWS/Cognito behavior or installed acceptance.
