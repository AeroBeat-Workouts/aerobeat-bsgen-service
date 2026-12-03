# For You — an automatic workout, not another builder

Status: shape confirmed by Coordinator at 15:31 ET; pure composer approved to start; API wiring follows DMCA handoff.
Owner: For You Lead session-c7262e4d-5fb3-486d-ba0e-9b445cfedfb4.
Coordinator: session-43415b9f-d800-4133-977e-393b093a76a8.
Bead: aerobeat-web-assembly-biy4 (assembly owns the existing polyrepo ledger).
Goal rounds: Maximum safe integer.

## Decision and next check

Offer one ready-to-play personal mix on Home, with explicit Save to keep its song order. It changes as the athlete plays more, rather than asking them to configure a builder. This is song selection/sequencing, not an audio remix. No staff picks, thematic editorial calendar, new audio storage or public publication of an athlete's library.

Next: Coordinator review of this shape and bsgen owner's confirmation of available candidate metadata and HTTP wiring. Implementation follows that review. Deployments belong only to bsgen Lead session-6364dc40-67fe-4170-9abf-f676429d7b6c. Home design/wiring belongs to Layouts/Integration; this slice does not alter visible UI or approved 0.1.3.

## Product scope

- Basic For You generation and playback should be free, including a non-personal popular fallback for guests. Saving requires sign-in and uses the same bounded basic playlist allowance proposed by Safe Harbor (five, pending the owning entitlement cut). Pro keeps fixed difficulty and Boxing under that paired transition; a configurable smart builder is future scope, not needed here.
- Candidates are eligible public community songs and BeatSaver songs we already know about. Start with an explicitly eligible BeatSaver catalog; public AeroBeat community publication is not yet a proven contract and must not be faked using private shares. Private uploads, friend shares and YouTube relay entries are never global candidates. Listening history remains internal to the athlete's recommendation.
- Require available metadata, known Standard Expert NPS (Hard only when Expert does not exist), duration, supported charts and current removal eligibility. Unknown source metrics mean ineligible, not zero NPS or invented ratings. Reuse provider metadata cache and tombstone/service checks. No request-time unbounded provider crawl or GPU work.
- Use the athlete's recent completed song plays and existing library signals for artist/tag affinity; count play preference, not physical performance or private capture data. Use AeroBeat song popularity over 30 days and BeatSaver's actual available popularity signal for cold start and tie-breaking. Missing provider popularity is omitted, never fabricated. More plays update taste on subsequent requests.
- Keep ranking deterministic: normalized artist/tag affinity first, then documented popularity, stable song identity for ties. Avoid repeat versions by normalized song title/artist and canonical provider identity; prefer songs not played recently without making a small catalog unusable. No commercially motivated boosts or editor overrides.
- Compose 3–4 songs totaling 15–25 minutes when a valid sequence exists. Reuse the rubric's exact curve: first is lowest or second-lowest NPS; upward steps at most 1.6 NPS; every song at most 6 NPS; last strictly below the peak. BPM is not a difficulty substitute. Search a bounded top-ranked candidate pool for a valid sequence, maximizing preference after validity. Do not weaken the curve to fill a card. If none exists, return an explicit insufficient-catalog state. Do not silently return an old curated daily.
- Save creates a private playlist snapshot, not a reference to a mutable recommendation. Explicit Save uses existing ownership/quota/removal checks. Do not silently pick/charge songs during a read. Resolve the existing picked-song admission requirement with API/My Music owners before save integration; no broad permission bypass. Saved playlists do not silently change when recommendations change.

## API and ownership

Current GET /v1/playlists/mine is paid-only and selects three existing curated archive playlists. It does not generate a workout. Leave the scheduled daily/archive serving unchanged. Prefer an additive GET /v1/workouts/for-you returning `{state, basis, workout}` where a ready workout carries a generic title, ordered provider/mapId songs, total seconds and algorithm version. Final route/shape is agreed with API owner before implementation; do not break existing consumers. Guest requests use only public popularity and catalog data; authenticated requests reuse checked identity and current account restrictions.

Reuse POST /v1/music/playlists and library read-back for saving where possible. If a small generated-save adapter is necessary for legitimate public-song admission, API/My Music owners review that exact seam rather than adding a second playlist store or signed recommendation receipts.

File ownership: this Lead owns a new domain workout composer and focused tests/docs. handler.js and vendor deployment/bootstrap wiring are shared API-owner files: agree the small patch before editing. Existing dirty README.md, dmca-review.js and its test belong to others and remain untouched until owners reconcile. Baseline service HEAD at inspection: 3014e28 on main tracking origin/main. Create a Git checkpoint before product edits; stage explicit owned files only.

## Tasks

1. **In progress — plan and contracts** (biy4). Confirm candidate source, popularity metadata, public eligibility, save admission and free/Pro boundaries with API owner. Send concise summary to Coordinator. No new UI framework, security mechanism, provenance layer or proof dashboard.
2. **Pending — composer and API** (biy4). After shape review, delegate the independent pure composer/test slice to one ordinary child; parent integrates agreed HTTP seam and privacy/removal cases. No deployment by this Lead.
3. **Pending — tests and real HTTP** (biy4). Run focused domain/API regressions, then normal `npm test` and `npm run check`. Exercise genuine local HTTP generation → private Save → library read-back and later recommendation refresh without changing saved order. Verify guest/free/paid/current standing, insufficient catalog, unknown NPS, duplicate versions, privacy and removed-song negatives. Local synthetic service proof is not deployed acceptance.
4. **Pending — deployment and Home handoff** (biy4). API owner deploys approved source and repeats affected real HTTP journey with an authorized test identity. Hand exact response and save semantics to Integration. Integration captures actual new Home states/Save/playback in published review flat webcam and IWER, against newly approved design references and existing performance budget. This Lead does not fabricate screenshots or claim Home accepted from API checks.
5. **Pending — documentation and wrap-up** (biy4). Update service contract docs/README with API owner and feed product docs owner. Record tests, remaining gaps and commits; close only completed work, commit/push explicit owned changes and verify upstream status. Keep release date/version with Coordinator.

## Acceptance and fidelity

Live acceptance belongs to this session's acceptance_tracker after API shape/build adoption, with semantic keys `for-you-compose`, `for-you-save-snapshot`, `for-you-access-privacy`, `for-you-deployed-http`. Nonvisual service rows use screenshot N/A and actual functional test results; installed proof requires deployed HTTP, not a handler unit fixture. Home visual/playback acceptance remains Integration-owned and is a dependency, not a duplicate matrix here.

No new approved Home mockup exists in the parent plan. Do not implement or rebaseline Home visuals here. Existing unchanged Round5 references remain binding. API readiness is not a legal eligibility assurance or permission to bill under a new offer.

## References and findings

- Parent: ../aerobeat-web-assembly/.plans/2026-12-03-safe-harbor-execution.md (direction adopted; wider execution design pending).
- Curve authority: ../aerobeat-vendor-aws/ops/curation/README.md, rule 4; src/domain/playlist-check.js matches these numeric rules.
- Existing implementation: src/domain/activity.js, src/api/handler.js lines 557–575; src/domain/music.js private playlist creation.
- Verification: ../aerobeat-web-assembly/.plans/2026-11-30-aerobeat-verification-standard.md; release remains under ../aerobeat-web-assembly/.plans/2026-12-01-release-process.md.
- Memory supporting context: mem_20261203T163544Z_df2a80c0 confirms shared audio store canceled and new curated publication stopped; repo plan remains authority. Search backend local-vector.

## Checkpoint — December 3, 2026

Planning only. API owner confirmed no public discovery endpoint exists. DMCA Lead currently owns handler/music/pipeline/account/notify until its current handoff; independent composer/new test files may proceed after plan review. Preserve the API owner's 16:00–16:20 ET integration-fixture stable window. No product edits, tests, jobs, workers, hardware or deployments. Existing service dirty work preserved. Existing archive recommendation is not a substitute for requested song remix. Exact next step: API owner confirms source/save seam; Coordinator reviews this proposal; then start composer and HTTP implementation. Hourly session check remains armed while work is open.
