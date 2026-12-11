# Referral test failure triage — non-blocking Phase2A investigation

## Exact observed failure
The provider helper's full source run reported535pass/5fail. `/tmp/resolver-phase2a-tests.log`420–447 records `undefined !== 30` at `test/referrals.test.js:67`, `0 !== 1` at84,132,155, and `Cannot read properties of undefined (reading 'c')` at97. These are actual source test failures, not installed results.

## Expected behavior
The synthetic referred friend receives a30-day trial. The inviter receives the promised held credit, which a refund reverses. Caps and teen exclusions remain enforced.

## Execution path
The test's `referred(h)` sets up inviter/friend, creates an invite and submits a Friends request. Checkout and the referral runner then inspect the resulting referral. The helper did not establish whether the Friends request or referral claim succeeded before the downstream assertions failed.

## Most likely root cause
Not established. Missing referral setup/eligibility is a hypothesis, not a conclusion. The harness injects December1 into athletes/Friends/referrals but not accounts/API; clock mismatch is another hypothesis. No evidence yet ties this to BeatSaver resolution or cache identity.

## Alternative hypotheses
1. Existing test/setup contract drift or mixed clocks. Inspect intermediate HTTP responses and compare baseline.
2. New provider tests leaking state. The helper reported injected fetch/clock usage; baseline distinguishes this from pre-existing failures.
3. New service mutation changes. The first failing helper run preceded most parent pipeline changes, but baseline is still required before excluding a regression.

## Previous attempts
No referral fixes attempted. A read-only archived249d5ff baseline initially stopped at missing ignored synthetic fixture `test/fixtures/bsgen-two-diff.zip`; this was reproduction setup, not a product failure. Existing generated fixtures were then copied without replacing tracked baseline source. Corrected baseline was captured without tool truncation in jobbash-145:517passing/5failing,522cases. The failures at the exact same five assertions are visible in `.tmp/phase2a-baseline-suite.log:402–429,551`. This establishes inherited baseline failures, not a new BeatSaver regression; the underlying referral/setup cause remains unestablished.

## Unknowns and minimal reproduction
Run the normal pre-code JS suite with the same installed dependencies/paired loader and generated fixtures. Compare exact failure names/assertions. The original helper reproduced the same five failures twice; parent has not claimed an all-suite PASS.

## Proposed verification and recommended fix
If249d5ff reproduces the same five failures, file a separate referral fixture/contract follow-up and continue approved BeatSaver work. If it passes, isolate provider-test side effects before any fix. Do not weaken assertions or change referral business behavior speculatively.

## Debugging record
Problem: five referral source tests fail during the broad Phase2A suite.
Observed symptom: missing trial/credit/reversal after synthetic Friends setup.
Root cause: underlying setup/referral cause unknown; same five failures verified on untouched249d5ff, so this is inherited source-test debt, not introduced by Phase2A. Follow-up aerobeat-web-assembly-4kyqg.
Evidence: original full-run log420–447 and actual test setup18–53.
Failed approaches: baseline lacked an ignored generated fixture; no product fix tried.
Corrective action: supply existing synthetic fixture files and rerun untouched249d5ff.
Verification test: compare exact baseline and current source failures.
Related files/components: referrals.test.js, Friends request/claim, accounts/API checkout, referral runner.
Remaining uncertainty: setup response and eligibility/clock cause. Regression attribution is resolved by matching baseline.

Final verification: servicee5cf942 full JS suite545pass/5fail550cases at `.tmp/phase2a-service-final.log:421–449,579`. Exact same five names/assertions as untouched249d5ff baseline517pass/5fail522cases. Follow-up4kyqg remains open; BeatSaver focused39/39, AWS71/71 and local-built import7/7 pass. No claim that the broad JS suite is green; no referral behavior or assertions changed.
