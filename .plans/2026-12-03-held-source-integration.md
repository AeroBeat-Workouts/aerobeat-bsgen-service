# Held backend source integration

Status: bounded source integration and agreed checks complete; review-branch handoff only, no deployment. Owner: delegated integration coder. Assembly Bead aerobeat-web-assembly-ns65 claimed; o4ik remains parent-owned and neither Bead will be closed here.

## Decision and next check
Integrate only reviewed shared-audio dependencies 4875a08, 7731d13, 2aaee0a, da9fb7a, de19728 plus exact-job f1750bf/e206040 onto service b35f9db; vendor wiring-only 7c84025 and selector bb12d4f onto vendor 7f89cbc. Both repositories use review/api-013-held-integration, never main. No client or website changes.

1. Review dependency deltas and preserve current README contracts and four-line music moderation guard.
2. Integrate both features. Preserve default-OFF private uploads, ephemeral picked YouTube and upstream BeatSaver behavior. Strict environment flag is SHARED_SONG_AUDIO === 'true'. Inspect documented jobIds consistency: local queue currently ignores the new option, so add only a matching pre-lease filter and focused regression.
3. Run full service check (retained HTTP57/social132/revision20 automatically included), full vendor tests plus focused job adapters, and actual matching Lambda esbuild/Node syntax. Reuse existing dependencies and synthetic ZIP; no installs outside pair. Screenshots N/A: nonvisual source/local checks only.
4. Record results and adapter limitations, commit explicit code/tests/docs and push ONLY review branches. Parent owns canonical integration and Bead closure.

No AWS, live HTTP, users/data/profiles/global flags, worker starts, Sparks, deployment, new gates or audit frameworks. Local flag-ON tests use synthetic bytes only. SOURCE/LOCAL results are not installed acceptance or legal clearance. No public audio enablement before Derrick's legal clearance. Avoid legacy promotion and preserve flag-OFF serverDelivered behavior.

## References
- .plans/2026-12-03-curation-api-integration.md retains deployed baseline and pending handoffs.
- Shared source de19728, music da9fb7a; vendor 7c84025 only, never its whole backup branch.
- Exact-job service f1750bf/e206040, vendor bb12d4f.

## Bounded diagnosis before corrective edits
- Observed failure: initial full check reports 311 passing/1 failing. `local queue honors empty/unknown lists...` expected null but received the unrelated priority10 public job for `jobIds: []`.
- Expected/execution path: processNext forwards jobIds to queue.claim; local claim must filter before selecting/leasing, matching the documented seam and AWS behavior.
- Root cause/evidence: local claim destructures no jobIds and filters only state/minPriority, so the option is ignored. Alternative forwarding failure is contradicted by the three passing forwarding cases. No previous fix attempts. Unknown: none for this reproduction.
- Minimal reproduction/verification: enqueue public and approved jobs, claim explicit []; assert null and zero attempts. Then claim only approved, drain, and omit selector to retain public priority behavior.
- Recommended fix: add only the matching optional Set filter before local selection; retain lease/order/fencing logic.
- Additional directly observed flag-OFF mismatch: reviewed de19728 writes picked YouTube copies to `audio/${key}.ogg`, whereas baseline uses `transient-audio/${key}` and vendor lifecycle expires only `transient-audio/`. Default false selects the changed branch; this bypasses the existing lifecycle prefix. No runtime/AWS experiment is authorized or needed to observe the literal mismatch. Alternative expiry loss is contradicted by the retained audioExpiresAt assignment. Restore exactly the baseline prefix and add a synthetic generation/read/expiry/sweep regression. No broader storage redesign.

Debugging record: Problems: ignored local jobIds and OFF YouTube prefix drift. Failed approaches: none. Corrective actions: matching pre-lease filter, original transient prefix. Verification: focused regressions plus full agreed suites. Remaining uncertainty: live AWS intentionally untested.

## Results
- All reviewed commits cherry-picked cleanly; current moderation guard retained.
- Final `npm run check`: seams/no-vendor-import guard/taxonomy22 passed, **313/313** service cases plus **10/10** music-shared Node cases. Baseline303 retained; reviewed source adds8 runner cases (concurrent provider1/shared audio4/forwarding3), integration adds local-selector1 and OFF YouTube1. No broader regressions or framework changes.
- Retained `node scripts/e2e-api-013-local.mjs`: **57/57** passed. Full check automatically included reports/moderation **132 checks/104 HTTP** and revision **20 HTTP requests**. Existing moderation guard/import remain exactly intact; new sharing denied while existing access/unsharing remain covered by retained social HTTP.
- OFF proof: default-omitted pipeline never downloads/ingests BeatSaver audio and retains serverDelivered false; default-omitted music keeps per-athlete originals and relay bytes, does not promote on reads/retry, preserves other owners on deletion and DMCA cleanup. Picked YouTube generation retains serverDelivered true, original transient prefix, expiry/read refusal and sweep. Previously shared library entry is refused while OFF. ON cases use synthetic local bytes only.
- Strict environment flag was inspected in actual Lambda and worker wiring: only `env.SHARED_SONG_AUDIO === "true"`; Lambda passes that same boolean to music and pipeline. No deployed environment was read or changed.
- Vendor full `npm test`: **56/56**; focused `node scripts/run-tests.js all specific-worker-jobs.test.js`: **5/5**. Existing14 AWS emulator cases unavailable, not passed. Adapter tests use mocked clients; native serialization proof for retained playlist transactions is not live AWS proof.
- Actual final matching Lambda build: existing deploy-equivalent esbuild flags with Node22/ESM/banner, then `node --check dist/lambda/index.mjs`: PASS, **5,602,735 bytes**. Initial build needed the existing read-only YouTube sibling link; no substitution or simulated entry point. No deploy script was run. Source/runtime artifact uses the matching held service, not canonical main.
- No conflict markers or textual conflicts occurred; semantic resolution retained moderation, all current README contracts and both worker features. Retained package version0.1.0 rather than adopting the unrelated handoff version bump.
- Selector limitations: AWS still scans all pages before choosing allowed candidates; filtering is before conditional lease, not a targeted read or cross-worker reservation. Priority, age and existing fencing unchanged. `undefined` uses normal queue; explicit[] claims none; drain exits immediately only when selector present. Conditional loss tries only allowed jobs. Local adapter now matches. No worker run, shutdown, GPU or installed-job proof here; operator still owns deadlines and NO_SHUTDOWN.
- Temporary dependency links reused installed modules, with read-only sibling source links inside the held pair. No installs or edits outside the pair. Generated Lambda output is ignored; temporary test logs and repo-local dependency links are removed after checks.

## Next bounded parent step
Review the two review-branch ranges against service b35f9db/vendor7f89cbc, then perform the parent's canonical-source integration decision for ns65/o4ik. Do not close those Beads here. Client dada4ba0 remains peer-owned. Source readiness does not authorize deployment, worker launches, legacy promotion or public audio enablement; Derrick's legal clearance is still required before any enablement.


