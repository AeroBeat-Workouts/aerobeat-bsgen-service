# Child-consent foundation — test mode only

This source slice is not enabled in production. It does not authorize a Kai signup,
paid usage or new real child accounts. Full parent review/export/deletion and the
published retention schedule belong to follow-on **aerobeat-web-assembly-4r10b**;
those must work before a real private-child release.

## Small server boundary

`createChildConsent` uses the existing SocialStore and AthleteStore. A pending
request is not an athlete or a child login. `start` accepts transient completed age,
confirmed residence, parent contact and the current notice version. It keeps no
birthdate, child email, identity token or workout data. Unsupported under13 markets
remain guests. Country rules and capacity caveats are in `child-eligibility.md`.

The stored pending record contains an opaque ID, parent contact, country/derived
eligibility, notice version, expiry and provider challenge/link. It expires after
seven days. Initial notice delivery uses an injected existing email sender; failure
is not reported as success and deletes the undelivered local contact. At most one
additional reminder is allowed. Guest recovery returns masked destination/status,
never provider credentials, child/parent IDs or the hosted verification URL.

A normal signed-in parent must have a verified email matching the pending contact.
That is routing, not consent. The real Kai adapter must separately verify a
parental-consent challenge, a fresh active matching session, its configured private
permissions, and the actual approving adult's attested email. Only then can the
existing authenticated parent ID be pinned. No existing accounts are found,
merged, restored or transferred by email. Another account cannot replace that
parent link, even if it later presents the same mailbox.

The adapter returns only a match flag and minimal proof; raw provider responses,
ID/card/selfie data and approver email are not copied into proof records. Active
proof stores challenge/session/opaque child reference, method, scopes and timestamp.
All social scopes remain unavailable. Browser `parentApproved` or callback success
flags have no authority.

`bootstrap` takes a genuinely verified child identity from the server transport,
not an identity string from an HTTP body. It calls the existing store's atomic
`createChildByIdentity` only after fresh consent. The initial athlete already has
protected `childEnrollmentId`/`managingParentId` prefs and capture disabled. Ordinary
or conflicting identities are not converted. The child needs no email in the
AeroBeat athlete record. Cognito username/alias/required-attribute compatibility
still needs the approved configuration check before implementing actual child
login provisioning; this module does not invent another authentication service.

Both normal and device-token authorization must consult current consent and parent
standing. Refusal/expiry delete pending contact/link data. Revocation is monotonic;
a late provider result cannot restore it. Missing/error/current permission denial
never means approved. Active child cleanup, parent rights and finite post-withdrawal
proof retention are the next4r10b slice, not claimed complete by this foundation.
Do not enable this foundation for real users before that slice is complete.

## API integration contract

- Guest `POST /v1/parental-consent/enrollments`: limited start only.
- Guest `GET /v1/parental-consent/enrollments/:id`: masked limited recovery.
- Authenticated parent `GET` at that ID: current provider poll; hosted link only
  for the pending parent, not a guest.
- Authenticated parent `POST .../:id/bootstrap`: server verifies `childToken` and
  binds only that verified identity. No client parent/athlete ID is trusted.
- Authenticated parent `POST .../:id/revoke`: deny further child authorization.
- Guest `POST .../:id/remind`: at most one additional direct notice.

- Guest `DELETE .../:id`: cancel unapproved pending contact only. An approved
  account requires the authenticated parent withdrawal path.

The server supplies parent context from current authentication. For consent parent
operations it uses the raw identity provider's positively attested current email,
not stored contact or a device token's legacy verification bit. Device tokens still
work for private child gameplay. Once established, an immutable parent ID owns the
relationship; a later email match cannot transfer it, and that same parent's email
change does not replace the link. The opaque pending ID does not grant ordinary
APIs or dashboard authority. Private/no-store applies.

## Actual evidence and limits

`test/child-consent.test.js` uses actual durable local social/athlete stores and the
real atomic child-creation method. It covers pending/no-bootstrap, email delivery
failure, reminder limit, parent isolation, current grant, protected child identity,
refusal/expiry deletion, revocation and an actual in-flight late-result race.

The Kai adapter lives in the existing Cognito supplier's `src/kai.js`, without
changing its existing verifier. Its20 tests use injected offline HTTP against the
actual documented API contract; existing Cognito11 tests pass. The AWS supplier's
`test/child-consent-http.test.js` then drives real localhost HTTP through this API,
actual RS256 Cognito verification/current-user lookups, Kai adapter with documented
synthetic responses, device-token signing and durable local stores. It proves private
saved progress, both child token paths, parent isolation/current-email attestation,
refusal, cancellation, forbidden sharing/uploads, and current revocation. Transport
replies and email outbox are synthetic; this is not a real provider/cloud check.

The actual Node22 Lambda build includes all new domains plus the unchanged014
account-data/removal/metrics modules. Import/OPTIONS and unauthenticated rights
checks pass; unconfigured Kai returns unavailable. The enabled AWS/Secrets Manager/
SES runtime has not been exercised with live configuration. Existing nightly
composition now expires pending requests; physical deletion occurs when that job
or an expired-request read runs, not a new per-request scheduler.

A real authorized Kai test product/key/notice/permission mapping is still needed
for the genuine provider test lifecycle. No offline fixture passes that live-test
row. Screenshots are N/A for these backend checks.
