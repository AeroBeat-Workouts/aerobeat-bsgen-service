# Repair searched BeatSaver conversion loading

Status: IN PROGRESS; C4 assigned December10,19:08ET after Derrick's failed webcam workout.
Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb.
Coordinator: session-43415b9f-d800-4133-977e-393b093a76a8.
Parent Bead: aerobeat-web-assembly-paobm. Source-contract helper: aerobeat-web-assembly-yvmj4.
Repo: paired-014-recordings-service; AWS adapter in paired-014-recordings-aws. Preserve current branch target review/paired-014-recordings and unrelated work.
ui_fidelity: not_applicable (backend); Integration467 owns actual menu flow and its existing E2E runner.

## Current decision and next check

Diagnose existing failed work before changing code or launching another model run. Correlate the map/job/timestamp with live queue records, worker state/logs and API behavior. The prior cached b769 audio acceptance does not cover cold searched conversion. No exact song/map/job is known yet.

Observed user sequence: webcam Search "Linkin Park" > select BeatSaver song > playlist preview > Expert > Workout. Loading lasts minutes, then "Couldn't load the next song". Server timeout/producer failure versus client identity/difficulty/poll mismatch are hypotheses, not findings.

Current installed API remains khW/3d414da1 (the previous accepted final-audio release). Source tracked state is clean except intentional service test dependencies/private evidence. Recent API logs have normal request reports; no correlated failing invocation identified. Worker conversion is EC2 via the existing launcher, not the unrelated recording Batch group.

## Tasks

1. IN PROGRESS — Correlate actual failure and preserve a concise diagnostic record. Parent reads live API/queue/worker/cache. Read-only helper traces uppercase IDs, ordinary selector omission, POST/job polling and wake conditions. Do not guess from historical unzip or redirect defects.
2. PENDING — Reproduce and implement the smallest demonstrated owning backend fix. Preserve identity, admission, raw timing, source/audio contracts and existing safety gates. Add focused regression coverage in the existing suite.
3. PENDING — Validate the real built backend boundary, then support Integration467's genuine Search > Select > Preview > Workout > Play regression. Separate source/built/installed evidence; no headset claims. Coordinate exact map, auth, recipe, difficulty and job Location.
4. PENDING — Update affected docs, native acceptance, Beads and this plan; commit/push explicit owned changes and verify remote state; report exact outcome/gaps to C4.

## Scope and gates

Use existing logs/stores/tools and current paired loader. No new proof framework or speculative hardening. No changes to paid compute/model submissions, worker/launch template/config/IAM/bucket or public deployment without the existing approval boundary being satisfied. No live conversion retries just to obtain an ID while existing failures can be inspected. Source tests alone are not release acceptance. C4 owns release/test-environment assignment.

Native goal requested from C4 for this new assignment; the previous audio goal is complete and must not be silently reopened. Timer schedule-49 is armed hourly. The native tracker will receive only affected required rows once the failure and executable acceptance are identified; historical rows remain intact.

## References

- C4 assignment and Integration467 contract handoff at19:08–19:12ET.
- Previous final-audio plan: .plans/2026-12-10-server-final-audio.md (completed; not evidence of the new searched flow).
- Existing source: src/api/handler.js, src/pipeline/generate.js, AWS src/index.js, src/launcher.js and worker bootstrap.

## Diagnostic record

Problem: searched Expert workout fails after server-loading wait.
Observed symptom: user-facing "Couldn't load the next song"; exact map/job/time unknown.
Root cause: UNKNOWN; inspection underway.
Evidence: live API is prior khW release, no new conversion initiated by these lanes; actual queue/worker evidence being correlated.
Failed approaches: none for this incident. Historical missing-unzip/302 findings are not assumed to apply.
Corrective action: pending demonstrated cause.
Verification test: exact failed tuple plus existing backend regression and genuine menu Search-to-Play flow.
Remaining uncertainty: exact song, recipe, difficulty, request/error/state, worker outcome and elapsed conversion/poll behavior.
