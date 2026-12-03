# Ordinary reports and Friends conduct moderation

Status: API-owner review passed and exact source patch integrated; **not yet deployed**. Coordinator session-43415b9f approved implementation at 08:27 ET, December 3, 2026. Owner: Friends Lead session-ce35fc1e. Beads da54-8wk and da54-94f remain in progress for public acceptance.

## Current action

Source commit `5a5849860179a1df2a3cce651a3c7e420d1accc3` is pushed on `friends-reports-moderation-013`. At 09:48 ET, API owner session-6364dc40 confirmed the exact patch is integrated on parent main `98b30eee` via its reviewed `bb0/98b` commits. It reports combined293 passing, this report HTTP flow132 checks/104 requests, existing HTTP57 passing, and the actual matching vendor Lambda assembly/Node check passing. No demonstrated high blocker; the four-line music guard is retained and da54-fpn remains non-blocking. These are the API owner's integration results, not this Lead's installed proof.

Wait for the API owner to publish its next batch and send the exact live pin. At 09:48 it explicitly said **not deployed**, live API remains its `8d/f7/template57` curation batch and must not be used for new report/moderation proof. The Coordinator-added narrow atomic-playlist-revision change belongs to the API owner's separate batch; it is not this Lead's assignment. This Lead does not deploy or edit main/`.wt-api-013-integration`. The isolated source starts at reviewed `0c9ad0165a78e6246b08d78ed681e80f135ac23b`, preserving birthday and title fixes.

Independently, birthday/privacy public proof may proceed once Integration supplies its own exact published 0.1.3 web/build/supplier/API tuple; it does **not** wait for the later report/moderation batch. Last Integration update at 09:18: not published, old review artifact does not qualify, combined164 Node checks and Vite build passed. Its consumer cut excludes later reports/moderation/shared audio. Do not repeat passing local birthday/privacy work.

The Coordinator confirmed Pico's restart complete at 09:31. For public QA, first ask Spark Center on Chip (session prefix0c20067c; discover the full native ID), which will release a Spark with AeroBeat priority. Claim a fresh coordinated allocation only after the exact target is ready. No inherited slot or local Pico Chromium.

## Scope and implementation

- **Reports:** additive anonymous content intake on existing `POST /v1/reports`, report storage and protected admin list. Body: `{category:offensive|broken|other,details,context?:{playlistSource?:aerobeat|beatsaver,playlistId?,songKeys?},contact?:{name?,email?}}`. Details required, max 4000; name 100; email 254; each locator 256; at most 20 song keys. Optional contact is not identity or consent. Content gets `{reported:true,id}`; authenticated legacy athlete reports retain `{reported:true}` and their shared 20/day cap. No new queue, CAPTCHA, dashboard, takedown or copyright action.
- **Handle policy:** actual complete 449-entry MIT English @2toad/profanity 3.3.0 array, pinned to `19d6da192d61bd14544b7e417ea2613a2ba8357f`, with full 2019 MIT notice. Exact full/token, underscore-collapsed, normalized and trailing-digit candidates; explicit whole-name exceptions. Existing reserved identities remain separate. Source/update instructions are in the data README.
- **Adjudication:** only explicit authenticated admin `uphold_handle` or `reporter_abuse` creates a strike. Generic action/dismissal does not. Captured full reported handle plus change timestamp defines original handle conduct. Safe reset compares both fields and does not reset a later completed rename. Original confirmed conduct still counts if already renamed. Duplicate unchanged conduct counts once. Existing atomic claims choose one immutable final decision; deterministic strike events recover interrupted retries. Closed historical reports cannot gain punishments. Actual legacy statuses are `open|actioned|dismissed`.
- **Warnings/restrictions:** first two strikes write existing in-game inbox warnings, event-keyed to avoid duplicates/read resets; third restricts Friends requests/acceptance, invites/code use, discovery, new shares and reactions. Own profiles expose standing. State survives toggles/social reset. Block/remove/decline, reports, safe rename, opt-out/deletion, fitness/ratings, private music and existing share reads/unsharing remain available. Copyright standing and email/SMS flags are unchanged.
- **Storage fix:** real concurrent local writes exposed lost updates and shared `.tmp` rename errors. Serialize existing local store mutations per instance. AWS already supplies atomic conditional claim and strongly consistent reads/query; no vendor, table or deployment change is required here.

## Milestones and ownership

1. Complete — isolate approved backend from reviewed base and protect sibling lanes.
2. Complete — worker 90851859: reports module and seven actual-store cases.
3. Complete — worker bb0ed033: filter, complete data/license and six cases.
4. Complete — worker 7fc6b6ff: adjudication service and 13 actual-store concurrency/recovery cases.
5. Complete — parent: handler, graph, profile reset/standing, activity/reaction restrictions, existing inbox warnings, local storage fix and real HTTP integration.
6. Complete — actual `npm run check`, documentation and scoped source review. The `music.setShares` import/guard is an isolated four-line hunk. API owner and song-store Lead session-37176d3e cleared this exact overlap at 08:47–08:48; no other music/audio/pipeline behavior is changed.
7. In progress — push/handoff for API integration, then installed proof after publication. Keep overall Beads and required native rows pending until that proof and owned fixture cleanup succeed.

## Actual validation — December 3, 08:59 ET

`npm run check` passed: seam checks, no vendor imports, published taxonomy parity (22 codes), and **269/269 cases**. Log: `.tmp/reports-moderation-http-second.log`.

The new discovered `test/reports-moderation-http.test.js` starts the real Node HTTP server around the actual handler/domain/file stores: **132 checks over 104 genuine loopback HTTP requests**, all passed. Identity and legacy historical profile state are explicitly synthetic. It covers anonymous content receipt/storage/contact, legacy receipt, admin fences, immutable closes, real captured handle reset, concurrent duplicate adjudication, first/second warning and third restriction, actual inbox read/retry preservation, request/invite/accept/discovery/feed/reaction restrictions, existing music-share reads/unshare, private playlist creation, upload validation reachability, activity/trends, reports, block/decline, safe rename, toggles/social reset and birthday/no-year regression. All server/fixture resources are cleaned in `finally`.

This is actual local source-runtime HTTP proof, **not AWS deployment, completed upload, browser or installed acceptance**. Upload receives its genuine ordinary validation error, not a fabricated success. Screenshots are N/A for this nonvisual backend slice. Existing website/browser and birthday/privacy evidence remains separate.

Initial missing dependencies/ignored generation fixture were resolved by reusing the retained owning-service dependency tree and its actual `test/fixtures/bsgen-two-diff.zip`; nothing invented or committed. Initial complete source suite was 268/268. First new HTTP run passed through moderation then correctly rejected an intentionally pending/non-friend share with 400, while the test incorrectly expected 403. Corrected only the fixture to use a valid existing friend on a new private playlist; product gates unchanged. Diagnosis: `.tmp/debug-http-share-fixture.md`. Final full check passed. No further checks are required before owner review.

## Documentation, follow-up and acceptance

Owning README documents intake, final decisions, strikes, preservation and deployment limits. Website report plan records the backend handoff; no shared copyright/help source is edited.

Non-blocking **da54-fpn**: low-likelihood existing whole-profile-write race if a new rename/privacy update lands specifically between the reset's fresh comparison and its write. It could overwrite that concurrent choice. No real HTTP failure observed; ordinary completed safe renames and concurrent final-decision/conduct counts are protected/tested. Recommendation: safe to leave for a separately approved conditional-profile-write task, not a new lock/framework or release gate. Derrick decides whether to prioritize it.

Native acceptance in session-ce35fc1e owns `ordinary-report-public-flow` and `friends-handle-moderation`; retain installed-required pending. The existing public-build denominator/history is not repinned to a local candidate. Birthday/privacy installed rows also wait for the actual Integration target. Goal remains the same active goal, maximum safe-integer round cap; no landing or replacement session.
