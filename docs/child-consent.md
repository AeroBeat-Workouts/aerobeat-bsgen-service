# Private-child consent and parent data rights — source/local

This source implements the official Kai claim flow, private-child consent, parent
rights and resumable cleanup. It does not authorize real child accounts, signup or
production deployment. The paired production API and frozen 0.1.4 artifact remain
separate. Genuine Kai TEST verification and no-child-email Cognito provisioning
are separate acceptance work; offline tests do not prove either.

## Official SDK claim and authenticated ownership

**Decision:** C4 explicitly approved replacing supplier approver-email comparison
on December5,2026. The binding is the official single-use SDK token exchanged by
the server, plus a genuine authenticated, verified normal AeroBeat parent who owns
the pending enrollment. Kai performs parent verification. Comparing a supplier's
optional email response is not an additional gate or a substitute for this claim.
No accounts are found, merged or transferred by email, and browser callbacks cannot
supply authoritative provider IDs or a successful status.

`createKaiManager({client, appIconUrl?, now?})` is framework-neutral. It uses only an
injected raw server client, with no supplier import, browser globals or environment
lookup. Composition caches one manager alongside the API instance. Its methods are:

- `publicConfiguration`: secret-free SDK configuration with the client's fAPI base,
  AeroBeat name/icon, support `aerobeat.workouts@gmail.com`, four actual features,
  and the C4-authorized AeroBeat TEST `publishableKey` required by KidCoreProvider.
  That `kgp_test_` value is intentionally public client metadata, never the server
  `KID_SECRET_KEY`. This configuration is TEST-only; allowed browser origins remain
  a separate live SDK check, not a new source-side preflight gate.
- `createConsentRequest({jurisdiction,age})`: returns local pending configuration;
  it creates no vendor challenge/session and calls no age-gate helper.
- `claim(binding,claimToken,{parentAthleteId})`: exchanges the SDK's single-use,
  ten-minute token once and returns sanitized `{status,binding}`. Invalid/reused
  tokens fail; there is no automatic redemption retry or token storage.
- `onSession(binding,{parentAthleteId})`: reads only a previously server-claimed
  challenge, once per signal. It ignores callback session/challenge IDs and never
  loops. Once a session is bound it does not poll the challenge again.
- `verifyCurrentGrant(binding,{parentAthleteId})`: reads the current session only.
  It requires matching ACTIVE status, session, jurisdiction and pinned KUID, plus
  `hasApproverEmail === true` as Kai's parental-consent signal. A generic age-only
  session is insufficient; no approving email is compared, stored or returned.
- `deleteConsentData(binding)`: confirms only the addressed product session and
  embedded consent, and only when the client's deletion result is literally true.

The four vendor features are `multiplayer`, `leaderboard-and-rankings`,
`in-game-purchases`, and `custom-username`. Responses expose their current boolean
values, optional age category/status and exact age only when genuine optional
vendor evidence supports it. A valid birthdate may be used transiently to calculate
current age; raw birthdates, tokens and vendor objects are never persisted or
returned. Missing optional age metadata stays missing. `private-account` is an
AeroBeat-local scope, not a made-up vendor permission. These feature flags do not
unlock under13 social, rooms, voice, recordings, uploads or paid routes.

The configured raw client uses the approved `kai-api.test.k-id.com` server/fAPI
hosts. There is no obsolete-host fallback, secret in public SDK config, new UI,
framework, server age-gate helper or alternate authentication system.

## Limited pending enrollment and state

`createChildConsent` uses the existing SocialStore and AthleteStore. `start` accepts
transient completed age, confirmed residence, parent contact and current notice
version. It stores only an opaque enrollment ID, parent contact, country/derived
eligibility and jurisdiction, notice version and seven-day expiry. It returns public
SDK config, not a hosted server verification URL. No athlete, child email, raw
birthdate, token, vendor challenge or workout history is created during start.
Unsupported under13 markets remain guests; see `child-eligibility.md`.

Direct notice uses the existing sender. Failed delivery does not claim success and
removes local undelivered contact. At most one extra reminder is allowed. Guest
recovery masks contact and never returns provider credentials or account IDs.

A genuine verified normal parent's current email routes an unclaimed request to
its owner. The first claim attempt pins that authenticated parent ID immutably;
a later email match cannot replace it, even after an invalid SDK token. The same
owner can subsequently use a changed currently verified email. Device-only, child,
unverified and generic admin-token principals cannot perform parent operations.

A private `:claim` record stores only the pinned parent ID, jurisdiction and
server-derived challenge/session IDs. An `inFlight` flag prevents withdrawal or
nightly cleanup from erasing an outstanding exchange/status read before it can
publish a late session ID. It is protocol state in the existing store, not a new
queue or proof archive. Invalid/reused-token failures clear the unbound exchange
so the same parent can supply a new SDK token; they never transfer ownership.

Only a server-derived PASS session followed by fresh parental consent can reach
`bootstrap`. The store's atomic `createChildByIdentity` creates both athlete and
identity binding with protected enrollment/parent prefs and capture disabled.
Conflicting/deleting identities are not reused. Known fresh age13+ rejects a NEW
managed-child bootstrap and returns the existing normal account route. A birthday
does not erase an existing athlete or silently enable independent/social features.
Actual no-child-email Cognito configuration remains separately owned work.

Both ordinary and device child tokens consult the same current-consent guard.
Unclaimed/pending data, missing sessions, stopped consent, provider errors and
client `parentApproved`/callback status never authorize an account. In-flight
claim, challenge and bootstrap results after withdrawal, expiry or parent deletion
cannot restore contact, ownership authority or an athlete grant. A late known
session is retained minimally until scoped erasure is confirmed.

## Parent review, withdrawal and deletion

Parent review/export/delete/retain use the immutable parent ID and a genuine
current normal sign-in, never a child bearer or matching mailbox. Actual protected
athlete prefs and the private relationship are checked. Parent B cannot use A's
relationship. Review/export/deletion remain usable after withdrawal without a
fresh gameplay grant. Export reuses the real account-data inventory and private
file manifest, not another separately maintained copy.

Withdrawal durably stops authorization before any cleanup. It removes contact and
raw child identity, minimizes session proof to `{sessionId}`, then invokes existing
account-data and identity-removal hooks. Parent deletion stops every child before
attempting possibly failing cleanup. Child self-deletion uses the same hooks.
Absent athletes with remaining provider work report `deletionPending`; their
export returns no account data. A stopped relationship cannot be reapproved.

Only absent athlete data plus confirmed scoped session deletion permits
`deleted:true`. False/missing provider results or errors remain pending. Parent
rights and late claim/session routes return HTTP202 when deletion is pending.
Outstanding protocol responses are also pending work, not successful erasure.
The existing nightly retries without child credentials; saved successful provider
confirmation avoids unnecessary repeats while remaining local metadata is erased.

## Retention and honest erasure limits

- Unapproved pending contact expires after seven days, on the existing nightly or
  an expired read. There is no new timer. Pending retry metadata may remain after
  contact removal when an exchange or session erasure is unresolved.
- An active child's original pending deadline is not its account lifetime.
- After 365 days without creation, actual activity or authenticated retention
  confirmation, send an inactivity notice. Allow another30 days before actual
  disposal. Recent activity or current-consent `retain` cancels the deadline.
- Stopped sessions retry on the next nightly, not after the pending TTL. The
  authoritative `managedChildren()` inventory finds interrupted/late bootstrap
  athletes. Invalid orphan records get full real cleanup, not consent-only deletion.
- Completed contact, session proof, relationships and retry state are removed,
  including interrupted metadata erasure. There is no completed-proof archive.

Unresolved work keeps minimal retry information; failures and stopped work older
than30 days are reported. A process lost during a claim exchange can leave its
outcome unknown. A provider deletion whose confirmation cannot be saved can require
manual resolution: a later missing session is not proof of physical erasure.
These cross-store/provider operations are not one distributed transaction.

Confirmed Kai erasure covers **the addressed product session and embedded consent
only**. Standalone pending challenges, KUID profiles, adult accounts, other products,
logs and backups are not guaranteed erased. Challenge-only expiry/refusal removes
local contact without falsely claiming unsupported challenge deletion. This service
never copies raw ID, card or selfie data. Existing copyright/financial/SMS retention,
backups and up-to-one-hour private-file grants remain disclosed in `account-data.md`.

## API contract

All responses are private/no-store. Public enrollment IDs cannot contain private
key suffixes such as `:parent`, `:proof` or `:claim`.

| Route under `/v1/parental-consent/enrollments` | Behavior |
| --- | --- |
| Guest `POST /` | Start limited enrollment; return public SDK config. |
| Guest `GET /:id` | Limited masked/status recovery. |
| Guest `POST /:id/remind` | At most one additional notice. |
| Guest `DELETE /:id` | Cancel unclaimed pending only. |
| Parent `POST /:id/claim` | Body `{claimToken}` only; exchange at server, pin authoritative IDs. |
| Parent `POST /:id/session` | Ignore body IDs/status; one stored-challenge read, then current session. |
| Parent `GET /:id` | Current claimed session only; pending does not poll a challenge. |
| Parent `POST /:id/bootstrap` | Server-verify child token; require fresh consent before private creation. |
| Parent `GET /` | List its managed-child relationships. |
| Parent `GET /:id/account` | Review relationship and cleanup status. |
| Parent `GET /:id/data` | Export remaining real child account data. |
| Parent `DELETE /:id/account` or `POST /:id/revoke` | Stop first, then full cleanup;202 when pending. |
| Parent `POST /:id/retain` | Confirm retention with current consent; reset inactivity opportunity. |

## Evidence boundary

Manager and consent tests use the real manager, API handler, durable local stores
and atomic child creation with injected offline transport. They cover direct and
pending claims, callback-ID rejection, current age/features, parent isolation,
late responses, provider nonconfirmation/retry and existing finite-retention rights.
Parent's AWS lane owns actual signed localhost HTTP, populated account-data/files
and the current Node22 Lambda build. Synthetic transports/outbox prove neither
physical provider behavior nor deployment. Genuine new-host TEST lifecycle remains
a separate authorized check; this coder slice reads no key and makes no provider,
cloud, signup, paid or production call.
