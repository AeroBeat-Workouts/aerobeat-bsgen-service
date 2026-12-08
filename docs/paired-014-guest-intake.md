# Frozen paired014 public-music intake

This is source/local validation only. Parent owns deployment, installed smoke, the active hotfix plan and assembly Bead qut97. No push, environment change, cloud call or real generation is performed by this intake.

## Exact intake and overlaps

Approved order: edde4b2d, 3d34c1cc, 10832128, dce3d561, on hotfix225118b. Excluded7e83b27 and unrelated main/Kai work are not imported.

The first commit conflicted in README, handler and musical-pipeline tests. The frozen baseline has no selected-v1 domain or v2/v3 baker. Keep its supported v1 recipe schema, omit unrelated selected-profile helper/docs/tests from three-way conflict context, and retain its recording/account routes verbatim. Use normal job Location and result fields. Full supported musical variants remain Premium. The final commit conflicted only around that result shape; keep authenticated own-history writes without selected-profile fields. No framework, account surrogate, parallel cache or runner is added: reuse the handler, pipeline queue, provider metadata and existing local HTTP tests.

## Commit mapping and validation

- edde4b2d → e4c3fafc001eb91a1f0035f85d81659a6e4beb96
- 3d34c1cc → 65ead76359ac09391c356efc457414649f0b7321
- 10832128 → cd1f86e0b2d49c4d6f4284699503d7625276e6fc
- dce3d561 → 1843f5f6fe1b3eb9a7847c28e71c2bd546966c2b

The bounded follow-up adapts unsupported fixtures and GET parsing, corrects the README's stale analysis default, and records this handoff. Identity source/tests are unchanged from225118b. Recording/account authorization and rights blocks are unchanged in the baseline-to-intake handler diff. The active hotfix plan has concurrent Parent edits and is never staged by this child. The pre-existing untracked node_modules link is retained.

Command: `NODE_OPTIONS=--import=/home/derrick/.dsh/projects/aerobeat/.paired-014-recordings-aws/scripts/paired-014-loader.mjs npm run check`.

Initial log: `/tmp/paired-014-guest-intake-check.log` —475 passing,2 failing, exit1; diagnosis below. Final log: `/tmp/paired-014-guest-intake-check-final.log` —477 passing,0 failing, plus11/11 recording-analysis admission cases; exit0. Seam/vendor/taxonomy checks pass. The public HTTP lifecycle explicitly completed with safe stale-catalog fallback, guest no-pick I/O, own authenticated history, shared job, package/cache and Premium denials. Full check includes the existing genuine loopback public HTTP lifecycle, recording/account HTTP checks and identity regression. Screenshots are not applicable to this nonvisual API slice. No installed test is claimed.

## Diagnosis of the first full check

Observed:475 passing,2 failing; picks.test.js45 and worker-usage.test.js168 returned400 where403 was expected. Both use selected-v1 DTOs absent from this frozen source. Expected: supported explicit Premium recipes deny guests/free with403; malformed or unsupported recipes retain400. Execution: POST→premiumRecipe→normalizeRecipe→normalizeMusicalVariants→exact v1 object validation→400 before tier access. Root cause is fixture/source-version mismatch, not guest admission, recording auth or hotfix identity. The v1 normalizer accepts only version/variants/policy/lateJudgementMs/activityIntervalsMs and requires explicit analysis1.0.0. Alternative auth or queue failures are contradicted by the completed guest lifecycle and other475 passes. No failed runtime repair was attempted; the initial conflict resolution deliberately excluded unsupported selected-v1 ancestors. Minimal reproduction is an anonymous pick with selected-v1. Verification is the same existing tests with supported explicit v1 variants and explicit analysis1.0.0, plus malformed selected-v1 remaining400. Unknown until rerun: remaining checks after these assertions. Smallest correction: align imported fixtures with the frozen schema and carry supported recipe selection through GET query parsing so package/poll checks actually inspect it. Preserve omitted analysis=null and explicit1.0.0 identity.

Problem: imported tests assume newer selected-v1 source.
Observed symptom:400 rather than403 in two cases.
Root cause: frozen v1 validator correctly rejects unsupported DTO before tier check.
Evidence: full-check log and domain/musical-variants.js exact fields.
Failed approaches: none; one full run exposed the mismatch.
Corrective action: use supported explicit v1 fixtures, retain unsupported DTO400, parse supported GET selection.
Verification test: frozen-loader full check and existing public HTTP lifecycle.
Related files/components: handler, picks.test.js, worker-usage.test.js.
Remaining uncertainty: deployed behavior belongs to Parent's installed smoke.

## Installed-smoke interface for Parent

Use no Authorization header for the guest path. POST /v1/picks with {provider:"beatsaver",mapId:"<verified-public-id>",recipe:<same ordinary recipe used for lookup>}. Omit musicalVariants and musicalAnalysisVersion for the historical ordinary identity. A cold response is202 with jobId, chartKey, counted:false and Location:/v1/requests/<jobId>. Follow Location until state done; concurrent POST /v1/requests with the same body joins that job. GET /v1/maps/beatsaver/<id>/package with matching stars/bsgenVersion/weightsHash query returns converted JSON. A cached POST returns200/done. Provider errors/tombstones still apply; do not assume a202 means generation finished. An authenticated selection also appends only that account's Library history; it does not consume a song quota.

The approved series report contains only synthetic abc/def/123 fixtures, not a verified real cache-miss candidate. Do not use those as real songs. Parent must select a current safe provider map, confirm lookup404 with the exact same recipe, and then exercise this interface within its approved live-generation budget. Existing daily IDs15c6,2c785,11b49,1a0b8 are hotfix cache-hit checks, not cold candidates.
