# Reject the retired BeatSaver package selector

Complete: da54-4d1 shipped in the separately approved Dec 30 server batch at 6:36 PM ET. Owner: pico/session-a6479cff-da53-4f1a-9b6c-ea32ca4227c1. Tracker keys: `da54-legacy`, `da54-supported`.

## Installed results

The batch used b922526 including patch aa4031a. On map 75ba with readOnly=1, originalDifficulty=Expert returned 400 invalid_request. The supported charts=beatsaver&difficulty=4 returned 200 with chartOrigin=beatsaver and chartFallback=false. All 248 scheduled songs still served metadata.

Independent reviewer 4a949fd1-917c-4339-887a-2e270013f083 matched the packaged handler and ZIP digest to the installed record and checked the response assertions in enm30/smoke30.mjs against deployment.log. No behavior changes needed. The source revision comes from batch preparation, not the deployment log.

## Local results

The new test failed before the fix (200 instead of 400). Both package tests passed after it: `node --preserve-symlinks --test --test-name-pattern='BeatSaver packages|Stored mapper charts' test/chart-readiness.test.js`. The file passed 5/6; the unrelated extra ktx128 cover field failed before and after. The local Lambda HTTP adapter with synthetic storage returned 400 invalid_request and no-store for named and empty legacy values, and 200 for plain. Used the byte-identical packaged adapter because the AWS checkout lacked the Secrets Manager SDK.

Fresh QA 440b804f-3862-4aa1-bc9a-5d34de63cc27 (verified running, now finished) reviewed the live-base diff and README and independently exercised the local handler. Both package tests passed, including mixed selectors rejected and Expert returned with beatsaver/false. No actionable feedback.

Execution: Round cap: 9007199254740991.

## Diagnosis

On Dec 30 the reporter saw GET /v1/maps/beatsaver/75ba/package?originalDifficulty=Expert return 200 and the same generated package as the plain request. Map 7 also reproduced. Expect 400 invalid_request with migration guidance. After 85194f1 removed the old selector, recipeFromQuery ignores it. Only charts=beatsaver selects the stored chart; otherwise the handler calls generated lookup. A missing Expert chart does not explain this: the supported query returned the exact chart on 75ba. No failed patch attempts. Caller prevalence is unknown.

## Steps and checks

1. Add one failing handler test. Reject the key by presence on BeatSaver package GETs before either package lookup. Do not restore fallback or reject unrelated keys. Replace the stale README experiment.
2. Run the chart readiness tests and inspect the local API response for legacy, plain and supported queries with synthetic storage. Get independent review, push the diff and send it to bb75. ddfe owns review branch sync.
3. Only after separate server batch approval, verify installed legacy 400 and supported 200 with chartOrigin beatsaver and chartFallback false. No deployment in this assignment.
