# Private birthday day — isolated API slice

Status: isolated implementation complete and locally checked; ready for parent review. Approved by Coordinator December 3, 2026 at 06:59 ET.
Owner: delegated birthday coder. Bead: aerobeat-web-assembly-d9af, claimed by parent in assembly ledger; do not close installed acceptance.

## Scope and next check

Implement only the birthday slice from `.plans/2026-12-02-birthday-fixed-difficulty.md` on isolated service baseline 53880f6. Main and production remain frozen. Next check: actual shared API handler and domain regressions, then `npm run check`.

- Validate optional day against the submitted Gregorian year/month, including leap years. Reject explicit null.
- Preserve conservative month-based age rules and existing correction/teen safety.
- Store only birthday month/day, never submitted year; existing derived adultFrom remains allowed.
- Own GET /v1/me returns birthday object or null; other profile/feed/community projections remain unchanged.
- Omitted day preserves a known birthday only for the same month; a changed month clears it. Under-13 removal retains none.
- Update README, commit explicit owned files, push only HEAD:refs/heads/review/api-013-birthday.

## Tasks

1. Inspect baseline and approved contract — complete; worktree initially clean, detached HEAD.
2. Implement validation and private retention — complete.
3. Add handler/domain regressions; run full check — complete. `npm ci --ignore-scripts` succeeded, zero audit vulnerabilities. `npm run check` passed twice (231 cases, zero failures); final run includes strengthened invalid-date and retention assertions. Seam and taxonomy checks passed. `git diff --check` passed.
4. Update README and this plan — complete. This plan's containing commit is the birthday review slice; push target is only `HEAD:refs/heads/review/api-013-birthday`. Parent receives the exact commit and remote verification in the handoff.

No observed failures. No installed acceptance claimed. Main, production and combined parent plan were untouched; installed-acceptance Bead remains open.

## Implementation results

The existing social profile holds the birthday object. Validation runs before any correction/removal side effects. Only own GET /v1/me projects birthday; existing friends views are unchanged. Legacy month/year calls retain their existing coercion and age behavior. Day is an integer number; null, strings, fractions and invalid dates return invalid_request (HTTP 400). A matching-month legacy edit preserves a known Feb 29 even if the newly submitted year is not leap: it makes no new day claim.

Three focused cases cover Gregorian validation (including 1900/2000 century rules), own GET/legacy correction behavior, and actual friend/feed/community handler responses. Existing correction and under-13 handler cases now also exercise supplied days. Existing notification safety tests remain in the full suite.

## Evidence and boundaries

Backend screenshots: N/A. Local handler/domain checks are not installed acceptance. No deployment, AWS, frontend/browser work, or client notification. Parent cherry-picks into isolated integration and runs combined checks before review. No new store/framework/security gate.
