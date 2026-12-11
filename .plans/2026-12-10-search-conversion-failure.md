# Investigate searched BeatSaver conversion loading

Status: DELIVERED — C4 authorized closure of the bounded backend diagnosis at20:15ET on December10. Exact user incident correlation and the client pending-state fix/end-to-end test remain with C4/Integration467. The whole incident is NOT closed or claimed fixed.

Owner: Backend2, session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb.
Coordinator: pico/session-43415b9f-d800-4133-977e-393b093a76a8.
Client integration: pico/session-4672642e-3b18-4eaa-b364-1df9269fb221.
Bounded diagnosis Bead: aerobeat-web-assembly-paobm (closed as delivered, with explicit dependency handoff). Read-only helper: aerobeat-web-assembly-yvmj4 (closed by its actual owner). C4 retains the overall incident.
Owning repos: paired-014-recordings-service and paired-014-recordings-aws. Push target: review/paired-014-recordings.
ui_fidelity: not_applicable (backend API). Integration owns the genuine menu flow and screenshots.

## Decision and next action

No backend product-code fix is justified by the current evidence. An existing Linkin Park conversion succeeded after about nine minutes. Its worker did not start within the client's two-minute foreground budget. The client must not call a still-running server job a song-loading failure.

C4 approved preserving the 120-second foreground budget while showing truthful pending state, cancellation of waiting, and later re-entry. Integration467 owns that implementation and Search > Select > Preview > Workout > Play proof. Stopping the client wait does not cancel the server job. Cold generation time and activation of an already-ready song are separate measurements.

C4 is requesting the user's exact song/time. Map5E is a matching candidate, NOT confirmed as Derrick's request. Resume at that correlation or Integration's actual E2E result. If the exact map differs, inspect its existing job and records before any new model submission. Do not duplicate the other actor's4dab0 conversion. Read-only follow-up found it also completed successfully. Keep it read-only: normal Search uppercases the ID to4DAB0 and may create separate cold work. Uppercase5E is proven only for matching ordinary/null-analysis GETs, NOT as a guaranteed no-model fixture for the current selected-v1 Preview POST.

### Post-closure QA correction — C4 authorized December10 at21:28ET

The installed5E proof exercised ordinary job/package/audio GETs with null musical analysis. No normal signed-in pick or selected-v1 Preview POST was tested. Integration467's21:28 report that Preview always sends selected-v1 was superseded by its22:02 source correction: the run snapshot is always selected-v1, but the called selectedApiRecipe omits the API recipe for Flow OR Boxing with lanesOff and kneesOff. Mixed, lane-turning OR kneesOn sends selected-v1. Paid native setup can enable knees unless Preview overrides it. Backend2 independently read app.js100–110 and run-recipe.js12–35 in the owning Integration tree on December10 at22:03ET.

Matching ordinary requests can use the ordinary cache; selected-v1 requires analysis1.0.0 and a different generation/conversion identity. The ordinary DONE job/raw charts do not establish a selected family or reusable analyzed raw. This correction does not authorize a POST or lift the QA hold. Preserve the bounded diagnosis closure. The new .plans/2026-12-10-beatsaver-spark-prebake.md covers both actual request paths and the separately planned source-audio migration.

A matching shared catalog hit short-circuits submit before enqueue, independent of actor. But absent usable selected cache/analyzed raw, a normal selected POST can enqueue a model run; there is no cache-only POST guarantee. Live normal Preview POST QA remains HELD by C4 under no-new-models while C4 seeks Derrick's disposition. Do not force an ordinary selector, alter identity, bypass the runner guard, or treat the old GET proof as POST authorization. This is a documentation-only correction; the bounded backend diagnosis stays closed, with no new HTTP, POST, model or product changes.

## Tasks

1. DONE — Inspect existing API/queue/worker/cache evidence and trace the ordinary Expert contract. Candidate5E completed successfully; no correlated producer exception. Exact incident identity remains a C4 dependency.
2. DONE — Exercise the actual ready-song backend boundary. No backend source patch, deployment or new model run was necessary. Preserve the separate source findings below rather than changing identity or worker policy speculatively.
3. DONE (handoff only) — Integration received the ordinary job/package/audio GET contract, cold-versus-ready latency and casing warning. The earlier recommendation of uppercase5E as a safe normal-Preview fixture is withdrawn: current selected-v1 POST identity was not covered. C4 explicitly retained exact incident correlation; Integration467 retains the pending/cancel/re-entry fix and genuine menu regression. Neither client nor physical performance acceptance is supplied by the backend API check.
4. DONE — README, diagnosis, native acceptance, Beads and pushed source checkpoints are recorded. Final closure commit/readback is recorded in paobm. Closing this bounded diagnosis does not close the whole incident.

## Diagnostic record

Problem: webcam Search "Linkin Park" > select BeatSaver song > preview > Expert > Workout waits minutes, then reports "Couldn't load the next song".

Observed candidate: map5E, "Linkin Park - What I've Done", originally Standard/Expert. Guest job dc07efbf-17e2-457f-acb6-f0d238f07811 is DONE, attempts1, lastError null. Ordinary recipe is seed42, stars2–6, Flow+Boxing, null musical analysis. All generated difficulties, including Expert, exist. No selected-v1 selector is required for this ordinary recipe.

### Actual timeline (UTC, December10)

-23:26:30.460: job enqueued.
-23:26:35: EC2 i-0e109b160fb6acba0 launched with existing template64.
-23:28:50–23:29:18: console bounds the worker-service start. That is approximately139–168 seconds after enqueue, already beyond the client's120 seconds. Boot/setup and source overlay occur before this start.
-23:35:32: immutable raw chart archive published; actual S3 head recorded64,504 bytes.
-23:35:35.054: converted catalog record created. Total544.594 seconds. Worker fetch/model/gate/publish phase is bounded at approximately377–405 seconds; individual GPU stages are not observable from the retained boot console.

Current runtime worker file logs were unavailable through existing routes: no SSM-managed instance entry; SSH port22 timed out. No security-group, key, IAM, service or workload change was made to gain access. The terminated candidate worker's console remains sufficient to establish startup exceeded the client budget. Historical Dec7 cold guest proof also took587,816ms; it is corroborating old evidence, not a current-build re-attestation.

Cause supported for this candidate: the client budget ends before a healthy conversion completes. This is not a demonstrated producer failure, difficulty mismatch, missing Expert package, or casing mismatch. The exact user's cause remains unconfirmed pending song/time.

Read-only follow-up at19:51ET: map4dab0, "Somewhere I Belong", job673c1505-cd4a-4421-9991-ab63e6e9291c is also DONE/attempts1/error null. It was queued December11 00:11:36.961Z and catalog d5223ada1c4e17d6967a41b7eccb3820f614b23ee9ebcabcce2c7abdcd99171c was created00:21:30.669Z:593.708 seconds. Its worker terminated normally. Catalog lists all five difficulties including Expert; original BeatSaver map is ExpertPlus-only, which does not restrict the generated ladder. audioBlobKey remains absent. Backend did not call this map's normal API, finalize audio, resubmit or modify it. Correction from Integration467: normal Search uppercases IDs. Selecting this map can request4DAB0, miss the lower-case4dab0 cache and queue duplicate generation. It is therefore NOT a safe no-new-model normal Search fixture. Retain its evidence read-only. Uppercase5E only has proven ordinary/null-analysis GET evidence here; its current selected-v1 Preview POST cache was not established. No case migration or client lowercase patch is authorized. This is not a second full native/audio acceptance or a confirmed user request. Neither known job is currently queued/leased, so they cannot supply a genuine live-pending state for E2E; local fixture coverage must remain labelled local.

### Actual installed ready-song result

Normal UUID GET returned200/done with chartKey and package SHA. It took19.134s while the already-installed lazy path prepared final audio. The next ordinary package GET returned200 in1.464s. All five real authored packages and hashes validate. Expert contains real Flow and Boxing charts. Final audio is server-delivered with zero remaining edits; normal JSON signing then a separate no-bearer S3 GET returned200 and3,858,894 Ogg bytes. Full SHA matches manifest/native bindings: ce591532c3faec109ad351c5d7922792f257b026d21eeb9af6b0221ff28e7cae.

Chart key remains0fd0bfeb58b37c6c4bf427a85abdf5bb0b24254c6959d240b649c5fbb871d7e0. Installed lazy finalization changed only the normal delivery package hash to ce8deee58117c1d2734102d25e22e05754498e545db19f54e6a9ab2108b9a6e2. No model submission was made. This proves API readiness, not client playback or the exact incident.

A private checker initially treated curl-preserved gzip as plain JSON and failed. It was corrected to decode the actual wire gzip; final real native/audio validation exited0. A later offline assertion incorrectly compared HTTP-compressed bytes with the stored-artifact SHA. Source explains the difference: storage uses gzip level9; fetchPackage decodes it; Lambda can recompress at its default level. Reconstructing the documented stored encoding exactly matches the job SHA; actual Expert Flow and Boxing chart selection also passes. Both were checker assumptions, not product defects.

Evidence in paired-014-recordings-aws/.tmp: rc-5E-request.json; rc-5E-package.json (gzip wire bytes despite suffix); rc-5E-ready.mjs; rc-5E-ready-proof.json; rc-5E-worker-console.txt; rc-conversion-api.json. Signed URLs/tokens were not persisted. Historical corroboration: .tmp/guest-flow/cold-result.json.

## Separate findings and disposition

- t6ntf, P2: BeatSaver map-ID casing splits cache/generation identity. History/tombstones lowercase, provider and generation identity do not. Normal cross-entry requests can duplicate expensive work. Same-case package/audio/POST remain consistent; UUID polling is unaffected. Actual lowercase5e has no catalog or queue entry, so this was not duplicate cached work for candidate5E. Fix separately with deliberate compatibility handling; do not blindly invalidate accepted legacy keys.
-1hdax, P2: conditional expired-lease recovery hole if the only foreground worker exits. GET does not wake; POST joins leased work; launcher counts queued only. Not observed in successful5E. Recommended bounded follow-up using the existing lease/launcher seam, not an incident redesign.
- wf98q, P3: future AMI containing zip but no unzip skips the bootstrap install. Current conversion succeeded, so safe to defer to the next approved AMI preparation.

## Acceptance and preserved boundaries

Backend2 native tracker owns row search-expert-ready-contract. It is installed PASS for the existing candidate's actual job/package/native Expert/final audio. Historical required rows and the previous three server-final-audio rows remain intact; no unrelated scope was re-attested. This plan is not a duplicate live matrix.

API remains Lambda khW+fuWeolWExNmcrUhlZuQgjXjiqsckv6YkskIlL18=/revision3d414da1, runtime service5eba6da/AWSf3fa935. Worker artifact, generator/converter, template64, configuration, bucket/CORS, auth/admission and private contracts are unchanged. New tracked edits are documentation only. Existing private .tmp/dependencies stay untracked; assembly's unrelated Git work is untouched.

Plan checkpoint9e1f5b7 was pushed before any consequential source edit (none followed). C4 edited and reopened the existing native goal for this assignment (rev63 active); Backend refreshed its milestone text atrev64 without changing phase. Prior audio completion remains preserved in its completed plan/results. The redundant hourly timer schedule-49 was disarmed atrev1. Scheduled dependency wait50 was cancelled for C4's authorized bounded closure. All finished diagnostic jobs and the helper result have been collected; no background server or paid worker was started by this lane. Final goal revision is sent to C4 for native closure after bookkeeping.

## Dependency handoff — whole incident remains open

- C4: obtain the exact user's song/time and correlate the actual request. Both healthy Linkin Park jobs are candidates only.
- Integration467: ship and test truthful pending/cancel/re-entry while retaining the120-second client budget. Cold conversions observed9–10 minutes; worker startup alone139–168 seconds. Do not label running work failed.
- Ordinary GET evidence only: uppercase5E with its matching ordinary/null-analysis recipe. This is NOT proof that the current selected-v1 normal Preview POST is cached or cannot enqueue. No normal signed-in pick POST was verified.
- Lower4dab0 remains read-only evidence; uppercasing also risks a different cache identity. Neither casing nor an ordinary DONE UUID establishes the selected recipe's cache.
- Genuine current pending-state proof is unavailable from these now-completed jobs. Label local fixtures honestly. Live normal Preview POST QA is HELD under no-new-models pending C4/Derrick disposition. No new model submissions, forced ordinary fallback or case migration are authorized.
- Future backend work: t6ntf for costly case-split duplicates;1hdax for conditional abandoned-lease recovery; wf98q at a future AMI preparation. None is the demonstrated cause of these successful jobs.
