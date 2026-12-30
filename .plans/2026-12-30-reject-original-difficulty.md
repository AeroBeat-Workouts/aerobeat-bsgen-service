# Reject the retired BeatSaver package selector

Decision: bb75 approved an offline patch on 36ff254 for da54-4d1. Owner: pico/session-a6479cff-da53-4f1a-9b6c-ea32ca4227c1. Next: reproduce in the package handler. Round cap: 9007199254740991.

## Diagnosis

On Dec 30 the reporter saw GET /v1/maps/beatsaver/75ba/package?originalDifficulty=Expert return 200 and the same generated package as the plain request. Map 7 also reproduced. Expect 400 invalid_request with migration guidance. After 85194f1 removed the old selector, recipeFromQuery ignores it. Only charts=beatsaver selects the stored chart; otherwise the handler calls generated lookup. A missing Expert chart does not explain this: the supported query returned the exact chart on 75ba. No failed patch attempts. Caller prevalence is unknown.

## Steps and checks

1. Add one failing handler test. Reject the key by presence on BeatSaver package GETs before either package lookup. Do not restore fallback or reject unrelated keys. Replace the stale README experiment.
2. Run the chart readiness tests and inspect the local API response for legacy, plain and supported queries with synthetic storage. Get independent review, push the diff and send it to bb75. ddfe owns review branch sync.
3. Only after separate server batch approval, verify installed legacy 400 and supported 200 with chartOrigin beatsaver and chartFallback false. No deployment in this assignment.
