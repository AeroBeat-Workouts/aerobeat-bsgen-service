# Canonical NPS workout curve

Status: complete, awaiting parent integration. Owner: isolated NPS coder. Bead: aerobeat-web-assembly-0nli (parent claimed).

## Current decision and next check
Implement corrected rule 4 from vendor ops/curation/README.md lines 63–66. Run the actual POST playlist-check handler regressions and full service check. Parent owns integration and local HTTP proof. No deployment, main changes, or public data writes. Push only review/api-013-nps in both assigned repositories.

## Scope
Select Standard Expert notes per second (NPS), or Standard Hard only when Expert is absent. Opener lowest or second-lowest; adjacent upward absolute difference <=1.6 NPS; every song <=6.0 NPS; maximum not last. Preserve song count, independent BPM spread/known checks, and all unrelated gates. Celebration waives only repeated artist and minimum minutes.

## Diagnosis
Observed symptom: Alien Signal (4b4/80b/2eece, NPS 4.057/4.087/0.893 and BPM 170/169/132) incorrectly fails the BPM warm-up rule.
Expected: it passes rule 4, independent of BPM ordering.
Execution path: POST admin playlists/:id/check -> pipeline lookup/fetchPackage and fetchSongInfo -> checkPlaylist -> stored report.
Root cause: playlist-check.js lines 52–55 uses BPM median and maximum as difficulty. Lambda fetchSongInfo supplies no NPS. Upstream read of BeatSaver 4b4 confirmed versions[0].diffs contains characteristic Standard, difficulty Expert, numeric nps 4.057 (ExpertPlus 4.885 must not be chosen).
Alternatives: bad ordering or wrong map replacement cannot explain the explicit BPM-based code. No earlier NPS fix was attempted in this lane.
Unknown: non-BeatSaver source Standard NPS. Existing converted bundles contain difficulty-specific Flow/Boxing beats, not a declared source Standard NPS; do not invent a metric from BPM or pretend gameplay targets are source notes. Missing data must fail explicitly.
Reproduction: check the observed three-song sequence with a celebration flag for independent short-duration/artist exceptions.
Verification: domain boundary tests plus actual handler persistence tests, vendor song-info tests and live read-only song-info probe. Installed/public validation is parent-owned.
Corrective action: replace only BPM difficulty ordering with NPS curve, expose selected NPS from the existing provider metadata lookup, retain independent gates.

## Tasks
1. [complete] Inspect path, upstream shape, scope and diagnosis.
2. [complete] Wire selected provider metric and canonical curve; add focused regressions and legitimate fixture metrics.
3. [complete] Run npm ci --ignore-scripts, full npm run check, relevant/full vendor tests; document DTO and limits in READMEs.
4. [complete] Commit explicit owned files and hand off review/api-013-nps in each repo; parent retains integration authority.

## Validation results
- Service npm ci --ignore-scripts: exit 0. Final npm run check: seam/taxonomy checks pass, 252 passing and 0 failing. Log: /tmp/aerobeat-api-013-nps-service-check.log (local transient evidence, not committed).
- Vendor npm ci --ignore-scripts and npm test: exit 0, 30 passing and 0 failing; existing AWS emulator cases skipped because emulators are unavailable.
- Domain regressions exercise inclusive 1.6/6.0, 1.601/6.001 failures, absolute-vs-ratio distinction, second-lowest and too-hard opener, hardest last including tie, cooldown, invalid/missing metrics, and celebration preserving NPS gates.
- Actual admin check handler regression persists reports and permits/blocks submission correctly across nine cases, including the observed 4b4/80b/2eece case and missing data.
- Live read-only vendor lookup: 4b4 Expert 4.057, 80b Hard 4.087, 2eece Expert 0.893; all audio available. Current upstream BPM is 228/169/132, not the originally reported 170/169/132. Both have valid independent BPM spread and NPS ordering.
- No generated source Standard NPS is declared in current converted bundles; non-BeatSaver missing data remains an honest check failure, not a fabricated metric. No HTTP/installed/deployed acceptance is claimed. No optional counterfactual run was needed.
- Changes remain isolated on review/api-013-nps. No integration worktree, main, AWS or public data was modified. Exact commits/push confirmation are returned in the parent handoff.

## Evidence scope
Nonvisual API/domain work: screenshot N/A. Source checks and local handler tests are not installed acceptance. Parent retains the integration acceptance record and Bead ownership.
