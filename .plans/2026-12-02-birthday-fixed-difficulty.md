# Birthday greetings and premium fixed difficulty — server plan

Status: approved via Coordinator at15:27 ET on2026-12-02, targeting0.1.3. Begin implementation only after0.1.2 freeze work is clear; preserve active SES/public-QA edits. The amendment is approved: fixed runs count toward workouts, minutes, activity and streaks but do not change adaptive rating. No product code changed yet. Release Lead confirmed at15:28 ET that freeze work is NOT clear: candidate/vendor pins and public API-dependent gates remain, with Spark testing16:00–21:00. Hold implementation and deployment until its explicit lane-clear notice; preserve live behavior and active QA. Then claim the two Beads and coordinate client work.

Owner: bsgen/API Lead session6364dc40. Dependencies: friends Lead ce35fc1e, athlete score Lead dda2cd23, menu integration4672642e. Beads in the assembly ledger: aerobeat-web-assembly-d9af (birthday), aerobeat-web-assembly-t9rb (fixed difficulty). Implementation not claimed or started.

## Goal and boundaries

Show a birthday greeting using the least retained birth data. Allow premium athletes to choose a fixed playlist difficulty, while free athletes remain Automatic. Use existing account, settings, activity and rating mechanisms; no new attestation or parallel preference system. No frontend design changes in this server lane. Backend screenshots N/A; genuine own-account API flows required after source checks. Client flows/goldens remain with their owners.

## 1. Birthday month/day

Proposed additive request: existing PUT /v1/me/age accepts `{year, month, day?}`. Validate supplied day against that actual date, including leap years. Preserve legacy month/year-only calls; never invent a day. Store only birthday month/day when supplied, existing derived age band/adultFrom metadata, and existing band-transition logs. Never retain/echo submitted year.

Own GET /v1/me exposes `birthday: {month, day}` when known, otherwise `birthday: null`. No birthday data in friends/profile/feed/public summaries. For legacy month/year edits, preserve a known month/day only if consistent with submitted month; otherwise clear the greeting data rather than invent a date. This rule is included in approved planc46fb87. Explicit `day:null` is invalid; omit the field for legacy/no-day behavior. No known day means own GET returns `birthday:null`. Contract communicated to friends Lead17:04 ET; still not implemented/deployed. Under13 retains no birthday/account data and uses existing removal. Existing conservative age/teen boundaries stay unchanged.

Client owns local-calendar greeting and day editor. Leap-day greeting behavior on non-leap years should remain a client product decision; server merely stores a valid month/day. No extra year retained for greeting.

Acceptance: legacy caller unchanged; valid month/day self-only; invalid dates rejected; Feb29 validated against submitted year; no raw birth year stored/returned; adult→teen locks and under13 removal still pass. Friends Lead confirmed additive request/own GET shape is workable, but active963ad1d public QA must remain frozen.

## 2. Premium fixed playlist difficulty

Proposed shared value: `difficulty: {mode:'automatic'} | {mode:'fixed', level:'Easy'|'Normal'|'Hard'|'Expert'|'ExpertPlus'}`. Missing field means Automatic. Do not overload workout Flow/Boxing mode or numeric stars.

Use the existing playlist Options persistence boundary after inspecting its source; don't create a second options store. Options writes and fixed-mode POST /v1/activity validate authoritative account entitlement, never client tier. Free fixed writes/submissions return403. Effective options after downgrade are Automatic. Tier downgrade does not require new receipt/provenance machinery.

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
