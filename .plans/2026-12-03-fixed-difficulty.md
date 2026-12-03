# Server fixed difficulty

Status: isolated source/test work complete; ready for parent integration (not installed acceptance).
Owner: delegated API coder; Bead aerobeat-web-assembly-t9rb remains parent-owned and open.
Base: 53880f6. Main and production frozen. Push only review/api-013-difficulty.

## Current decision
Reuse authoritative resolveIdentity (accounts reads the stored athlete tier on every request). Fixed activity requires tier `paid`; never trust body tier. Missing difficulty is Automatic. Preserve legacy string activity metadata as Automatic behavior.

No playlistOptions boundary exists in this service. Existing athlete preferences only accept capture/region settings. Parent and Score Lead confirmed Dec 3 07:07 ET: Options remain client-local, with actual `/v1/me` tier binding in the host and a per-song difficulty snapshot serialized into activity. There are no server Options calls, no new endpoint and no new store; no customer need justifies adding persistence. This is the approved simplification, not deferred server work. The only new server boundary is authoritative fixed activity admission (free 403, paid normal activity with no adaptive mutation). Client integration owns effective Automatic downgrade and handles a fixed activity 403. Approved parent plan is `.plans/2026-12-02-birthday-fixed-difficulty.md` in this service worktree (read after parent corrected its location). Its older options-write wording is superseded by the explicit client-local-only confirmation above. Do not edit that combined parent plan from this lane.

## Tasks
1. Inspect account/options/activity seams and coordinate contract (complete).
2. Implement fixed activity validation and rating isolation, preserving normal activity and Automatic behavior (complete).
3. Add focused domain/handler tests; run npm run check (complete: final run 234/234 passed, including six new fixed regressions; seams and 22-code taxonomy passed).
4. Update README and this plan (complete); commit explicit owned files and push review ref only (handoff step).

## Handoff
Next check: parent cherry-picks this isolated slice into its third integration worktree alongside birthday work, reruns npm run check, and coordinates client-local Options/downgrade behavior with score Lead dda2cd23. The installed acceptance Bead stays open. No source suite result claims deployed behavior. No AWS/deploy/Cognito/browser work performed.

## Implementation and checks
- `src/domain/difficulty.js`: minimal shared object validator, missing means Automatic.
- `src/domain/activity.js`: accept validated difficulty objects and preserve old string chart labels.
- `src/api/handler.js`: resolve authoritative account once, require exactly paid for fixed activity, return unchanged current rating and retain ordinary activity/friend-summary writes. Future Automatic blend history excludes fixed minutes.
- `src/domain/rating.js`: fixed input returns original record before any idle inflation or rating math.
- Six focused cases cover tier spoofing, immediate downgrade with unchanged token, legacy/missing Automatic, invalid levels, unchanged record/write count and blend weights, normal workout/streak/minute/community recording, and new-account fixed play without sections.
- First npm run check failed only because this clean worktree lacked fflate. npm ci --offline --ignore-scripts succeeded; next full check passed seams, 22-code taxonomy and all 233 cases.


## Verification and boundaries
Nonvisual handler/domain work: screenshots not applicable. Full local service check is source/local handler evidence, not installed acceptance. No AWS, deploy, Cognito or browser work. Parent integrates combined birthday/difficulty work in a third worktree and owns installed checks. No new attestation framework or parallel preference store.
