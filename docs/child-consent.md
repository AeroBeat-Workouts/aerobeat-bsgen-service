# Private-child consent and parent data rights — source/local

This source supports private-child consent, parent rights and resumable cleanup.
It is not authorization to enable real child accounts, provision a provider account
or deploy these changes. The paired production API and frozen 0.1.4 artifact are
separate from this source/local slice. A genuine authorized Kai lifecycle and the
no-child-email Cognito provisioning/configuration check remain separate work.

## Consent and private accounts

`createChildConsent` uses the existing SocialStore and AthleteStore. A pending
request is not an athlete or child login. `start` accepts transient completed age,
confirmed residence, parent contact and the current notice version. It stores no
birthdate, child email, identity token or workout data. Unsupported under13 markets
remain guests. Country rules and capacity caveats are in `child-eligibility.md`.

The pending row contains an opaque ID, parent contact, country/derived eligibility,
notice version, seven-day expiry and provider challenge/link. Initial direct notice
uses the existing email sender. Failed delivery does not claim success and removes
the local undelivered contact. At most one additional reminder is allowed. Guest
recovery masks the contact and never returns provider credentials or account IDs.
After withdrawal, contact is absent and recovery returns status without a destination.

A normal, currently authenticated parent needs a verified email matching the
pending contact. That routes the request; it does not prove consent. The Kai adapter
must separately verify the parental challenge, a fresh matching active session,
configured private permissions and the actual approving adult's attested email.
Only then is the authenticated parent ID pinned. Accounts are never looked up,
merged or transferred by email. That parent's later email change cannot transfer
the relationship to another account with the old address.

Only a server-verified child identity can reach `bootstrap`. After fresh consent,
`createChildByIdentity` atomically creates the athlete and identity binding, with
protected enrollment/parent prefs and capture disabled. No intermediate ordinary
child account is created. Conflicting or deleting identities are not reused.
A child needs no email in the AeroBeat athlete record; this does not establish
actual Cognito username/alias/required-attribute compatibility.

Both ordinary and device child-token paths consult the same current-consent guard.
Missing consent, stopped consent, provider errors and current permission denial do
not mean approved. Social, rooms, voice, ghosts, uploads and recordings remain
unavailable. Browser `parentApproved` and provider callback claims have no authority.
An in-flight first bootstrap that finishes after withdrawal, pending expiry or
parent deletion is denied and left discoverable for full cleanup, not admitted.

## Parent review and deletion

Parent rights use the immutable parent ID and a genuine current normal sign-in,
not a child bearer, device-only parent identity, matching mailbox or generic admin
token. The private relationship and actual athlete prefs are checked before data
access. Parent B cannot review, export, retain or remove parent A's child.

Review/export/deletion do not require a fresh gameplay grant after withdrawal.
An authenticated owning parent can still inspect or export a remaining account
while cleanup is failing. Exports reuse the actual account-data inventory and
fresh private-file manifest, not a separately maintained copy. Once the athlete is
gone but provider finalization remains, review reports `deletionPending` and export
returns no account data. Completed relationships are erased rather than archived.

Withdrawal first durably stops authorization. It removes contact, hosted URL and
raw child-identity binding before attempting downstream cleanup. Remaining consent
proof is minimized to the product session ID needed for scoped provider erasure,
with parent/child ownership links and retry status. A store/provider failure cannot
turn the stopped grant back on. Full account cleanup then uses the existing
account-data and identity-removal helpers; self-child deletion and parent deletion
use the same before/after hooks. Parent deletion stops every linked child before
attempting any child's potentially failing cleanup.

`deleted:true` requires the athlete to be absent and any stored provider session
to have a confirmed deletion result. A returned `deleted:false`, unavailable seam
or thrown error is not confirmation. Rights routes return HTTP202 with
`deletionPending:true` while cleanup remains. The existing nightly retries without
needing the deleted child's credentials. A saved successful provider confirmation
prevents unnecessary repeats while remaining local records are erased.

## Finite retention and retry

- Unapproved pending contact/link data expires after seven days. Physical removal
  occurs on the existing nightly job or an expired-request read, not a new timer.
- Active private-child relationships are not deleted merely because their original
  pending deadline passed. Current consent is still rechecked for access.
- After 365 days without account creation, actual activity or an authenticated
  retention confirmation, the existing sender issues an inactivity notice. Disposal
  follows a further 30-day opportunity. Recent activity or current-consent `retain`
  cancels that deadline. No notice is treated as delivered if sending fails.
- A stopped session with no athlete retries immediately on the next nightly run;
  it does not wait for the original seven-day pending deadline.
- Authoritative `athletes.managedChildren()` inventory recovers a crash between
  atomic athlete creation and consent linkage. Orphan/expired inconsistent records
  receive full real cleanup, not merely consent-row deletion.
- After actual cleanup and confirmed scoped provider deletion, local contact,
  provider proof, relationship and retry records are removed. Interrupted metadata
  erasure is also retried. There is no indefinite archive of completed child proof.

An unresolved provider result retains only retry/ownership information until it
can be resolved; the job reports failures and counts stopped work older than
30 days as overdue. If a provider deletion succeeds but its local confirmation
cannot be saved, manual provider resolution may be needed: a later missing-session
response is not retroactively treated as proof of physical erasure. These are
cross-store operations, not a transaction spanning providers or concurrent clients.

The Kai adapter's confirmed scope is **the addressed product session and its
embedded consent only**. Standalone pending challenges, the KUID profile, adult
accounts, other products, provider logs and backups are not guaranteed erased.
Unapproved pending expiry removes local contact without falsely claiming challenge
erasure. No raw ID, card or selfie data is copied into this service.

Full account cleanup retains the existing disclosed copyright, financial and SMS
exceptions. Existing private file grants can remain usable for up to one hour;
already downloaded material and backups cannot be recalled by this domain. See
`account-data.md` for that contract, billing and failure boundaries.

## API contract

All responses are private/no-store. Enrollment IDs cannot contain private key
suffixes such as `:parent` or `:proof`.

| Route under `/v1/parental-consent/enrollments` | Behavior |
| --- | --- |
| Guest `POST /` | Start limited pending enrollment. |
| Guest `GET /:id` | Limited masked/status recovery. |
| Guest `POST /:id/remind` | At most one additional notice. |
| Guest `DELETE /:id` | Cancel unapproved pending only. |
| Parent `GET /` | List its managed-child relationships. |
| Parent `GET /:id` | Poll current consent; hosted link only while pending. |
| Parent `POST /:id/bootstrap` | Verify supplied child token at the server, then bootstrap privately. |
| Parent `GET /:id/account` | Review relationship and cleanup status. |
| Parent `GET /:id/data` | Export the remaining child's real account-data inventory. |
| Parent `DELETE /:id/account` or `POST /:id/revoke` | Stop access and attempt full cleanup; 202 when pending. |
| Parent `POST /:id/retain` | Confirm retention with current consent and reset inactivity opportunity. |

## Evidence boundary

`test/child-consent.test.js` uses real durable local social/athlete stores, atomic
private-child creation and injected offline provider/export/removal seams. It
covers parent isolation, stopped-rights access, cleanup failures/retry, provider
nonconfirmation, finite retention, authoritative orphan discovery and actual
in-flight late-bootstrap cases. It does not by itself establish deployed sharing
revocation or physical provider behavior.

The AWS supplier owns actual signed localhost HTTP and composed Lambda checks,
including both child-token paths and populated account-data cleanup. Its fake
transports/outbox are local evidence, never a genuine Kai/cloud check. Real provider
manager/claim-flow verification is a later explicitly authorized slice; this work
neither reads a provider key nor sends one to a legacy game API host.
