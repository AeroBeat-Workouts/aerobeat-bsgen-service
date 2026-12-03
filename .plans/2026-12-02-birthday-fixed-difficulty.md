# Birthday greetings and premium fixed difficulty — server plan

## Current result — 2026-12-03 08:19 ET

The approved title-only metadata follow-up mw7f is now included beside these two slices. Sourcec24c61b reviewed and cherry-picked as204d430; combined fullcheck242/242 and real localHTTP39/39 passed, including all original birthday/fixed checks. Existing evidence237/16 below remains the earlier checkpoint, not the current combined count. New evidence: evidence/api-013/metadata-combined-check.txt and metadata-local-http.txt. No source API contract changes for birthday/fixed. Main and deployedAPI remain frozen; no real-account or installed proof claimed. See .plans/2026-12-03-playlist-title-metadata.md for six held renames.

## Earlier isolated result — 2026-12-03 07:08 ET

Both approved source slices integrated and parent-reviewed, with no main/deployed/API changes. Birthday worker34f842a and fixed worker9e392e7+docs4d36202 were cherry-picked onto isolated53880f6. Combined npm run check237/237 plus seams/taxonomy passed. Real local Node HTTP requests against actual createApi/domain/file stores passed16/16 via scripts/e2e-api-013-local.mjs. Synthetic local identity only; no AWS/Cognito or deployed acceptance is claimed. Evidence: evidence/api-013/combined-check.txt and local-http.txt. Full test process/localserver/tempstores cleaned up.

Native acceptance tracker in publisher session6364dc40-67fe-4170-9abf-f676429d7b6c owns rows birthday-self-only-day-local-api and fixed-premium-activity-no-adaptive-local-api (required local-built); DMCA installed rows remain separate pending. Client owners receive exact worktree/commit and unchanged contract. Next: push review/api-013-integration, maintain main/API freeze, wait for explicit Coordinator/Release deployment clearance, then genuine account/tier deployed checks and client integration. The local acceptance milestone does not remove that release condition.

Status: approved isolated implementation/review/local HTTP checks complete. Main and deployedAPI remain frozen until explicit0.1.2lane-clear. All ordinary coders finished; parent integration is isolated here from53880f6. No main/deploy changes authorized. Approved fixed runs count workouts/minutes/activity/streaks but never adaptive rating. Next: explicit clearance, genuine account/tier deployed checks, and client acceptance.

Owner: bsgen/API Lead session6364dc40. Dependencies: friends Lead ce35fc1e, athlete score Lead dda2cd23, menu integration4672642e. Beads in the assembly ledger: aerobeat-web-assembly-d9af (birthday), aerobeat-web-assembly-t9rb (fixed difficulty). Birthday workerbb17b996 and fixed worker68a598ad finished; parent combined review/test complete. Beads remain open for installed/client proof. No deployment authorized.

## Goal and boundaries

Show a birthday greeting using the least retained birth data. Allow premium athletes to choose a fixed playlist difficulty, while free athletes remain Automatic. Use existing account, settings, activity and rating mechanisms; no new attestation or parallel preference system. No frontend design changes in this server lane. Backend screenshots N/A; genuine own-account API flows required after source checks. Client flows/goldens remain with their owners.

## 1. Birthday month/day

Proposed additive request: existing PUT /v1/me/age accepts `{year, month, day?}`. Validate supplied day against that actual date, including leap years. Preserve legacy month/year-only calls; never invent a day. Store only birthday month/day when supplied, existing derived age band/adultFrom metadata, and existing band-transition logs. Never retain/echo submitted year.

Own GET /v1/me exposes `birthday: {month, day}` when known, otherwise `birthday: null`. No birthday data in friends/profile/feed/public summaries. For legacy month/year edits, preserve a known month/day only if consistent with submitted month; otherwise clear the greeting data rather than invent a date. This rule is included in approved planc46fb87. Explicit `day:null` is invalid; omit the field for legacy/no-day behavior. No known day means own GET returns `birthday:null`. Contract communicated to friends Lead17:04 ET; still not implemented/deployed. Under13 retains no birthday/account data and uses existing removal. Existing conservative age/teen boundaries stay unchanged.

Client owns local-calendar greeting and day editor. Leap-day greeting behavior on non-leap years should remain a client product decision; server merely stores a valid month/day. No extra year retained for greeting.

Acceptance: legacy caller unchanged; valid month/day self-only; invalid dates rejected; Feb29 validated against submitted year; no raw birth year stored/returned; adult→teen locks and under13 removal still pass. Friends Lead confirmed additive request/own GET shape is workable, but active963ad1d public QA must remain frozen.

## 2. Premium fixed playlist difficulty

Proposed shared value: `difficulty: {mode:'automatic'} | {mode:'fixed', level:'Easy'|'Normal'|'Hard'|'Expert'|'ExpertPlus'}`. Missing field means Automatic. Do not overload workout Flow/Boxing mode or numeric stars.

Source inspection and score Lead confirmation07:01ET: playlist Options persist locally in the existing client; there is NO server options store/write endpoint. Keep that boundary, no new preferences/API/store. Host binds actual GET/me `tier==='paid'` (not `paid:true`) and yields effective Automatic after downgrade. The only new server boundary is fixed-mode POST/v1/activity, resolving authoritative account entitlement, never client tier. Free fixed submissions return403. Client owns Options persistence/effective downgrade behavior; server enforces activity eligibility. No new receipt/provenance machinery.

Athlete score Lead recommends fixed runs continue normal history/workout/community totals but skip rating, sigma, adaptive-section counters and adaptive blend weights, returning current rating unchanged; client must skip its local adaptive update too. **Approved by Coordinator at15:27 ET for0.1.3, after0.1.2 freeze work is clear.** This supersedes the original no-selector scope only for that follow-on release. Never trust client-supplied rating as authoritative.

Acceptance after approval: premium fixed options persist; free fixed rejected403; downgrade effective Automatic; omitted field backwards compatible; fixed play records workout without adaptive rating mutation if policy approved; Automatic remains unchanged. Coordinate exact event/storage/host shape with score and menu owners before coding.

## 3. Delivery sequence

1. Confirm contract/plan amendments and claim the two Beads before implementation.
2. Inspect existing source seams; implement independent slices without touching active SES files.
3. Add focused regressions plus affected existing suites.
4. Update service/vendor README and polyrepo client contract notes.
5. Deploy through normal owner; run disposable-own-account API flows and tier checks.
6. Hand exact API build/contract to frontend owners for real public journey/golden proof.
7. Record evidence, close completed Beads, commit/push intended files only.

## References

Existing service age correction plan `.plans/2026-12-02-age-corrections.md`; assembly athlete score plan `.plans/2026-12-01-athlete-score.md`; Coordinator requests and two peer contract replies2026-12-02. This plan does not change the deployed contract until approved and implemented.
