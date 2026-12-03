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

- Basic For You generation and playback should be free, including a non-personal popular fallback for guests. Saving requires sign-in. Coordinator confirmed Derrick-approved five saved playlists for free athletes and unlimited playlist count for Pro at 15:34 ET. Existing upload/bytes quotas are unchanged; API owner owns this entitlement patch after DMCA handoff. Pro keeps fixed difficulty and Boxing under that paired transition; a configurable smart builder is future scope, not needed here.
- Candidates are eligible public community songs and BeatSaver songs we already know about. Start with an explicitly eligible BeatSaver catalog; public AeroBeat community publication is not yet a proven contract and must not be faked using private shares. Private uploads, friend shares and YouTube relay entries are never global candidates. Listening history remains internal to the athlete's recommendation.
- Require available metadata, known Standard Expert NPS (Hard only when Expert does not exist), duration, supported charts and current removal eligibility. Unknown source metrics mean ineligible, not zero NPS or invented ratings. Reuse provider metadata cache and tombstone/service checks. No request-time unbounded provider crawl or GPU work.
- Use the athlete's recent completed song plays and existing library signals for artist/tag affinity; count play preference, not physical performance or private capture data. Use AeroBeat song popularity over 30 days and BeatSaver's actual available popularity signal for cold start and tie-breaking. Missing provider popularity is omitted, never fabricated. More plays update taste on subsequent requests.
- Keep ranking deterministic: normalized artist/tag affinity first, then documented popularity, stable song identity for ties. Avoid repeat versions by normalized song title/artist and canonical provider identity; prefer songs not played recently without making a small catalog unusable. No commercially motivated boosts or editor overrides.
- Compose 3–4 songs totaling 15–25 minutes when a valid sequence exists. Reuse the rubric's exact curve: first is lowest or second-lowest NPS; upward steps at most 1.6 NPS; every song at most 6 NPS; last strictly below the peak. BPM is not a difficulty substitute. Search a bounded top-ranked candidate pool for a valid sequence, maximizing preference after validity. Do not weaken the curve to fill a card. If none exists, return an explicit insufficient-catalog state. Do not silently return an old curated daily.
- Save creates a private playlist snapshot, not a reference to a mutable recommendation. Explicit Save uses existing ownership/quota/removal checks. Do not silently pick/charge songs during a read. Resolve the existing picked-song admission requirement with API/My Music owners before save integration; no broad permission bypass. Saved playlists do not silently change when recommendations change.

## API and ownership

Current GET /v1/playlists/mine is paid-only and selects three existing curated archive playlists. It does not generate a workout. Leave the scheduled daily/archive serving unchanged. Prefer an additive GET /v1/workouts/for-you returning `{state, basis, workout}` where a ready workout carries a generic title, ordered provider/mapId songs, total seconds and algorithm version. Final route/shape is agreed with API owner before implementation; do not break existing consumers. Guest requests use only public popularity and catalog data; authenticated requests reuse checked identity and current account restrictions.

Reuse POST /v1/music/playlists and library read-back for saving. API owner's patch8729c10/vendorfb1df15 supplies public BeatSaver save admission and5free/unlimitedPro counts; no second playlist store or signed recommendation receipts. Coordinator separately ruled at15:56 ET that guest/free public BeatSaver chart-package reads must reuse the same eligibility callback. This Lead owns the minimal handler OR and extracting/passing the vendor Lambda callback into createApi. Upload, YouTube, audio, first-pick/cold-generation quotas stay unchanged. Current dynamic account-standing and tombstone checks remain; public eligibility is not a path to private bytes.

File ownership: this Lead owns a new domain workout composer and focused tests/docs. handler.js and vendor deployment/bootstrap wiring are shared API-owner files: agree the small patch before editing. Existing dirty README.md, dmca-review.js and its test belong to others and remain untouched until owners reconcile. Baseline service HEAD at inspection: 3014e28 on main tracking origin/main. Create a Git checkpoint before product edits; stage explicit owned files only.

## Tasks

1. **Complete — plan and contracts** (biy4). Coordinator confirmed shape, public playback and five free/unlimited Pro save counts. API owner confirmed candidate/save seam and deployment ownership. Summary sent to Coordinator. No new UI framework, security mechanism, provenance layer or proof dashboard.
2. **Complete — composer and API** (biy4). Final servicef82fe4d/vendor93ba85c committed and pushed, current branches verified tracking origin/main. Coordinator confirmed shape at15:31 ET. Coder child cafe4a8a-76ab-4800-bdc8-83f2b3519e26 launched and verified running; owns only new src/domain/for-you-workout.js and test/for-you-workout.test.js, pure deterministic composer and regressions, explicit file commit/push. Parent integrates agreed HTTP seam and privacy/removal cases. No deployment by this Lead.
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

## Debugging record — first local HTTP run

- **Exact observed failure:** four new HTTP cases returned500 rather than200. Direct adapter reproduction exposed `ENOENT: rename activity.json.tmp -> activity.json` in settings-picks.js save, called by concurrent putSongInfo from for-you-service.js:48. Composer's12 source cases passed.
- **Expected behavior:** parallel provider reads produce a valid recommendation and durable reusable metadata, not competing local-store writes.
- **Execution path:** HTTP GET → adapter.get → Promise.all metadata wave → concurrent activity.putSongInfo → shared local file read/modify/save/rename → missing shared temporary file → handler500.
- **Root cause:** the new adapter writes one shared local ActivityStore file concurrently; its existing save uses one fixed temporary path. Multiple writes race both data and rename. Exact stack and local-store source confirm this causal path.
- **Alternatives:** composer error contradicted by passing12 source cases; absent API wiring contradicted by adapter stack; AWS failure impossible in this local reproduction.
- **Previous fixes:** none; this was the first integrated run, not a retry loop.
- **Unknowns:** whether another caller also performs concurrent ActivityStore writes is outside this bounded repair. Deployed AWS writes use separate keys, but local proof must still work.
- **Minimal reproduction:** adapter.get with four fresh candidates and real local ActivityStore; metadata resolves immediately. A warm/no-write path does not exercise the race.
- **Proposed verification:** collect fresh metadata in parallel but serialize its cache persistence, then rerun the same cold HTTP cases and assert the next request does not refetch any row. This distinguishes cache persistence from composition.
- **Recommended fix:** persist the fetched wave after Promise.all in sequence. Keep provider reads parallel and avoid changing the shared store's entire concurrency design in this feature.
- **Compact record:** Problem: fresh metadata cache writes; symptom: HTTP500/rename ENOENT; root cause: fixed-path local file write race; evidence: direct four-candidate stack; failed approaches: none; corrective action: serial cache persistence; verification: cold→warm real local HTTP; components: for-you-service and local ActivityStore; uncertainty: unrelated concurrent callers not audited.

## QA diagnosis — bounded shortlist starvation

- **Observed:** independent QA reproduced guest ready versus signed-in insufficient_catalog when24 obsolete plays occupied the probe pool; also100 new-artist plays made no change when24 library identities occupied it.
- **Expected:** obsolete plays must not suppress popular fallback; more completed plays must affect an established account, not only a tiny fixture.
- **Path/cause:** adapter365-day read → library-first/any-age-play-first concatenation → slice24 → composer sees neither valid popular alternatives nor new-artist metadata. Composer correctly ignores old signals but cannot rank candidates it never receives.
- **Alternatives:** random ties/curve failures contradicted by byte-identical outputs and explicit candidate traces; provider failure excluded by deterministic synthetic metadata. No prior fix attempted for this failure; the earlier cache repair was independent.
- **Unknown:** optimum recommendation beyond the bounded pool remains intentionally approximate. No demonstrated deployment timeout; do not add an unrelated timing framework.
- **Minimal repro/verification:**28 eligible catalog songs,24 library identities plus repeated recent plays of identity25; also24 obsolete-history invalid songs plus4 currently popular valid alternatives. Verify new artist becomes admitted and old plays no longer suppress fallback.
- **Fix:** restrict history reads to30 days and round-robin recent-play, popular and library seeds before neutral fill. Keep24 provider probes and bounded composer unchanged. Add those concrete API regressions; tradeoff remains an approximate shortlist rather than whole-catalog optimization.
- **Record:** Problem: shortlist starvation; symptom: signed-in empty or unchanged taste; root cause: uncapped source precedence before global cap; evidence: QA real-module28-row repro; failed approaches:none; action:30-day balanced shortlist; verification: real local HTTP regressions; components:for-you-service/API tests; uncertainty: no global optimum claim.

## Public-package regression diagnosis

Observed first new package test:343/344 passed; only the ordinary first-pick negative expected429 but received403. The actual path handler:487–489 explicitly returns forbidden_tier/403 when its unchanged free daily allowance is zero, and429 only for an exhausted positive allowance. Expected product behavior is denial with no pick/generation charge. This is a test expectation error, not a gate regression; package positives, upload/YouTube/audio negatives and generated Save all passed. No previous fix exists for it. Correct the assertion to403 and repeat the identical normal gate. Unknown: deployed callback wiring remains unproven until API owner deploys. Compact record: Problem:test expected wrong unchanged denial; root cause:zero allowance differs from exhausted allowance; evidence:handler487–489 + actual HTTP403; action:expect403; verification:normal full suite, no product guard weakening.

## Checkpoint — December 3, 2026

Coordinator approved shape and five free/unlimited Pro saves. API owner owns the save-admission/entitlement patch. DMCA cleared handler ownership after freezing a157c3d. Composer source and12 focused tests pushed5a323f0. Actual BeatSaver popularity metadata/vendor tests pushed0fb1b25; vendor npm test99/99 (AWS emulators unavailable/skipped). Additive GET route, bounded catalog adapter, real local HTTP regressions and API docs are written. First HTTP run exposed the local cache race above; serial cache persistence repaired it and subsequent npm run check passed (including4 new actual-HTTP cases and12 composer cases). No installed or Home proof claimed.

Coder cafe4a8a completed and pushed13 composer tests plus both actual plays/downloads metrics6a29ff2. QA e82869b0 completed read-only review, reproduced two shortlist defects;30-day balanced admission repairs them with two actual HTTP regressions. API owner's save patch8729c10/vendorfb1df15 is integrated. Local real HTTP now exercises generation→private Save→read-back after taste changes, guest/free public chart packages, private/audio/quota negatives and removals. Final `npm run check` passes seams/taxonomy and344/344 tests; vendor `npm test` passes105/105 (AWS emulators unavailable/skipped). Logs: .tmp/for-you-check.log and ../aerobeat-vendor-aws/.tmp/for-you-vendor-check.log. Every relevant job135/144/161/165/184/198/205/206/211 collected; failures and repairs documented above. No running worker, job, hardware claim or deployment.

Real read-only catalog4332maps→provider metadata→production composer returned969sec four-song mix in2205ms, source/provider proof only. API contract handoff sent to Integration session-4672642e-3b18-4eaa-b364-1df9269fb221. Preserve16:00–16:20 ET stable API window. Final source commits servicef82fe4d/vendor93ba85c are pushed; branches checked against origin/main, unrelated vendor deployment-plan/operator edits preserved. Native acceptance_tracker in owning session has3/4 required rows passing (75%): source composer plus two local-built HTTP rows; installed row remains pending. Exact next step: API owner6364 has the controlled deployment request with same generated→private Save→read-back and public package negatives. At16:22ET Coordinator corrected the active integration freeze to16:15–16:35ET; deploy must therefore wait until after16:35, not the earlier16:20 boundary. A single read-only public HTTP check at16:22 returned400 `no route for GET /v1/workouts/for-you`, consistent with the still-frozen old runtime; no Save identity, generation request or customer write was used. This is pending deployment, not evidence of a defect in the new source. Job231 collected, no running job. Await owner live pins after16:35 without deploying independently, then run the requested installed check and complete scoped handoff. Home visual/playback acceptance remains Integration-owned, not claimed here. Hourly check remains armed while work is open.
