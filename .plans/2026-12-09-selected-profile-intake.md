# Restore knees and Mixed API intake

Status: IN PROGRESS. C4 approved the narrow production correction December9 at10:02 ET.
Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Coordinator: pico/session-43415b9f-d800-4133-977e-393b093a76a8.
Bead: aerobeat-web-assembly-knkme in the aerobeat-web-assembly ledger.
ui_fidelity: not_applicable to this backend patch. Integration467 owns genuine client chart-start proof and existing visual requirements.
Goal cap: Maximum safe integer.

## Current decision and next check

The live API remains the December7 paired build UQfN/f54a. The client uses the canonical selected-v1 profile, but that source was not included in the narrow paired deployment. Reuse the existing validated profile and baker rather than invent client timing plans or weaken the strict normalizer. Inspect the exact dependency slice before changing code. Next check: canonical existing selected-cache and baker tests against the selected paired intake, then the real paired Node22 artifact.

## Tasks

1. IN PROGRESS — diagnose and checkpoint the exact selected-profile source/dependency slice. Research child e234b990-8a9d-48d6-b884-e985485c5625 launched and verified running; read-only, no cloud changes.
2. PENDING — integrate the smallest compatible existing implementation and focused regressions. Preserve public Flow, account/auth/recordings, paid-only modifiers and default cache identities. Do not downgrade converter code to match a legacy label.
3. IN PROGRESS — actual UQfN rollback downloaded and hash-verified; preguard all eight December9/10 songs passed. No running worker. Build and deploy the approved API correction with a revision guard. Read-only daily751f has only analysisnull charts; known-good worker archive lacks any analyzer integration. C4 explicitly approved ONE analyzed shared-base job for751f on the existing EC2 worker if no legitimate reuse/CPU-only path works, then normal shutdown. Never fabricate analysis or substitute an old demo song. Prepare the existing service analyzeAudio path with the exact pure analyzer261aef and verified Python prerequisites before launching. Worker-preparation child37dcb10c-ed6b-446f-87d3-6c0ce6bdc964 is verified running. Keep template64, default identity, idle10, nightly and notifications unchanged. No broader backfill.
4. PENDING — real POST Flow+knees and Mixed return200 and matching package readback. Integration467 reruns the real built chart-start journeys. A source or bundled smoke pass alone is not installed acceptance.
5. PENDING — update affected documentation, close/push Bead, commit/push explicit owned changes and hand off exact results. Noncritical cleanup is separate, not a new gate.

## Diagnostic report before code changes

### Exact observed failure

Integration's December9 real built runner reaches native Workout but both Flow+knees and Mixed receive HTTP400 from live POST /v1/picks: `recipe.musicalVariants selection must contain exactly version, variants, policy, lateJudgementMs, activityIntervalsMs`. Source log is the Integration checkout's `.tmp/014-dec9-built-policy-knees-mixed-r1.log`, lines80–86. Its synthetic actors were cleaned up. No new reproduction write was needed to establish this error.

### Expected behavior

The supported selected-v1 request contains exactly profile, mode, lane and boolean knees. The server validates it and derives authored content through its existing baker. Knee and premium-mode admission remain enforced. The resulting package must reach actual chart start, not merely return a permissive200.

### Execution path

Client Workout constructs recipe.musicalVariants selected-v1 → public POST picks intake → requireRecipeAccess/premiumRecipe → normalizeRecipe → normalizeMusicalVariants. The installed paired normalizer accepts only the older full-selection DTO and rejects the four-field profile before pipeline.submit. Canonical service has selected-musical-profile.js and selected-aware pipeline/cache/baker code absent from the paired root.

### Most likely root cause

An undeployed existing backend feature, not malformed client timing. Canonical a373533 implements selected014 API/cache intake; the installed paired582376a has no selected profile module and still contains the exact five-field-only normalizer that produced the error. Live Lambda configuration confirms UQfN/f54a unchanged since December8 02:23:55Z.

### Alternatives

1. Wrong client wire shape: contradicted by the exact existing canonical four-field selected-v1 validator. Still verify Integration's actual pins.
2. Auth or paid admission: not the observed400; rejection is structural before submit. Preserve and test admission afterward.
3. Converter failure: not reached by the reported requests. Existing baker dependencies must be included and genuinely exercised; accepting the DTO alone is insufficient.

### Previous approaches and unknowns

No fix has yet been attempted for this P0. The December7 deployment deliberately selected nightly/public-Flow changes without the selected-profile feature. Unknown: smallest compatible commit closure, current converter exports and analyzed daily-base availability. Resolve through git history, actual local baking/build and read-only installed catalog inspection. Do not synthesize timing policies or run broad paid backfill to hide missing data.

### Minimal reproduction and verification

Use an owned paid/admin test actor, POST an actual current daily song with selected-v1 Flow/laneoff/kneestrue, then Mixed/laneoff/kneesfalse. Before patch the exact normalizer independently reproduces the400; after patch strict valid inputs pass and malformed/nonpaid inputs still fail. Existing selected pipeline/cache tests distinguish real baking from a wire-only adapter. Real installed package and Integration chart start complete acceptance.

Problem: live selected-v1 requests rejected.
Observed symptom: exact five-field selection400.
Root cause: known canonical selected intake absent from paired deployment.
Evidence: Integration live responses, paired normalizer, canonical selected module and actual Lambda revision.
Failed approaches: none for this P0.
Corrective action: intake the existing compatible selected implementation, not a validator bypass.
Verification test: real Flow+knees and Mixed POST/package/chart-start plus daily/nightly regression.
Related components: domain identity/profile, API, pipeline baker/cache, paired AWS build.
Remaining uncertainty: exact dependency slice and actual analyzed-base availability.
