# 0.1.4 public music and free Flow server fix

Status: APPROVED SOURCE + TESTS, implementation starting. C4 approved Backend2's complete A–E proposal08:33. Owner6364/Bead1kg6d, discovered from5b74b. One coder owns the coupled product change; one independent QA pass verifies it. No deployment, cloud calls, real generation/model/account/billing action, browser or GPU is authorized.

## Current decision and next check

Use the CURRENT canonical service branch main, base58acc28605e21717026d7190bac927d44b20be05, as Backend2 explicitly recommends. Preserve .tmp and all foreign files. A clean disposable worktree was created at .014-guest-flow-service-6364 on ef771449 before the base recommendation arrived; NO code/worker used it and it is NOT the implementation or delivery source. Do not edit that worktree or the paired runtime.

The eventual service commit is a narrowly separable patch, NOT a replacement for the deployed service. Backend2 must apply its delta to the actual paired API closure before any build/deployment, with C4 GO. Last-observed installed source is serviceef771449/AWS48afbc/CodeSha1wSV, not canonical main. Preserve merged account-data/recordings and parked Kai source. Send Integration the base and exact patch pin early once coherent.

Next acceptance check: actual local API HTTP tests, without a token, must read released music and complete uncached public ordinary Flow selection through request/poll/package without private pick/usage writes. Then verify explicit premium recipes and private/takedown restrictions still reject correctly. Source/local-built is not installed acceptance.

## Approved behavior A–E

A. Remove membership checks from archive GET /v1/playlists and released playlist/:id, legacy /v1/playlists/mine and domain playlists.isServed. Make legacy For You null-safe: public signals plus empty personal history/library for guests, no invented athlete. Keep draft/future/released projection and DMCA removed cards.

B. Give no-token GET /v1/library a public-catalog read using existing catalog/eligibility. Never read somebody's private PickStore or music.view as an anonymous fallback. Signed-in personal history and all private upload/share ownership remain intact. No new account framework.

C. Add ONE public ordinary Flow admission path used by picks → requests → polling → package, before principal.subject, account picks or usage calls. Validate supported public refs and the existing recipe contract; use existing provider intake/takedowns, pipeline.submit and deduplicated queue/cache. No daily-song/cold subscription cap for public Flow, including free accounts and legacy no-picks admission. Public Flow runs at normal priority. Anonymous Flow must not read/write picks.has/add/count or usage.read/charge. Preserve queue, cost/resource and provider integrity/availability safeguards. Known cached catalog access alone is insufficient for uncached Search→Select.

D. Only the ACTUALLY REQUESTED mode/modifier recipe determines Premium: Boxing, modifiers and future game modes may require paid. Song/archive/provider/cache/login/tier counters cannot be the public music/ordinary Flow premium decision. Ordinary converted bundles contain both Flow+Boxing; an omitted/default recipe is NOT an implicit paid selection. Do not silently reinterpret an explicit premium request as free. Preserve the existing recipe normalizer/identity contract; no policy engine, token system or parallel renderer. Private music/audio remains owner/current-share protected; copyright takedowns, termination, under13/account deletion and safety remain exact. The previously dropped shared-song store/server BeatSaver audio and cross-athlete dedup stay OFF; public BeatSaver audio remains provider-streamed. Do not enable SHARED_SONG_AUDIO or resurrect held shared-song source. This follows durable decision mem_20261203T163544Z_df2a80c0 and is compatible with full guest public music access.

E. Update affected existing tests and README/API comments so they no longer promise song paywalls. No unrelated refactor or cleanup. Report worthwhile observed complexity as nonblocking follow-up, not another audit.

## Diagnosis already completed by Backend2

Backend2's native report40a8a86c-a63a-45df-872a-e16a8fc3bf39 was approved by C4; no additional audit is needed. Canonical handler anchors: archive913/925; legacy ForYou602 with null principal.subject hazard; library879 private picks; music838 private owned/shared; picks/requests498 rejects no identity then507–509 daily caps; settings-picks16–29 free0/paid12/no guest; picks/today932 auth/cap. Package468–473 has admin/ownpick/isServed/share OR known-public cached BeatSaver exception. Private-upload audio435 must remain protected; other delivered audio446–447 is auth+ownpick/admin. Legacy requests948 calls admitColdGeneration BEFORE cache; admission63 null reject/guest0/free3 and74–79 paid batch; YouTube126–130 provider paid/hourly gate also used at picks513. Flow free must not be monetized by provider, but preserve non-subscription safety/resource checks.

Reusable seams: workouts/for-you593 already calls get(null); for-you-service18–29 uses public hex BeatSaver catalog candidates,55 tombstones,64 available/nonNSFW. Its DTO differs from legacy mine. AWS isKnownPublicSong171–174 only validates existing cached catalog, not uncached Search. pipeline.submit in generate.js456–468 needs no principal and shares cache/queue; prepare233–241 keeps intake/takedowns; ordinary bundles598–599 contain both modes. No service song-search endpoint exists; Integration separately owns the frontend Search gate. Private music storage/rights/ownership are not a public library shortcut. Relevant domain files match paired ef source; runtime offsets differ. Findings are source inspection, not fresh live assertions.

Root cause: old song-level subscription, account-pick and cold-admission contracts run before requested gameplay recipe/cache selection. Removing only an HTTP guard, raising a quota, or deleting a null check leaves either another gate or a null dereference. No code fix has yet been tried. Verify through real local API requests and existing synthetic stores; no live provider download or paid generation. Source screenshots are N/A for this nonvisual API change.

## Execution and ownership

1. Checkpoint this plan before product edits; parent owns plan/ledger. Coder reads README/status/this plan, implements A–E coherently in canonical main, adds focused regressions to the existing test runners, runs normal relevant checks and commits/pushes ONLY scoped product/tests/docs. No .tmp, foreign plans or dependency repins. Reuse existing paired private dependencies read-only if needed; don't mutate them. Return EARLY coherent source pin plus affected API test result before final documentation.
2. Parent inspects the actual diff and forwards the separable pin/base to C4, Integration467 and Backend2. Independent QA uses existing local HTTP/API tests on that exact source, no production calls. Its fresh native tracker owns four required LOCAL-BUILT functional rows: guest-public-catalog, guest-public-library, guest-free-flow-lifecycle, premium-recipe-private-safety. Required screenshots N/A; actual test evidence required. No duplicate live matrix or extra installed gate in this source-only slice.
3. Correct demonstrated in-scope defects, rerun only affected checks, stop once agreed checks pass. Preserve original failure evidence. Full source checks do not substitute for the future approved private014 guest Search→Select→Preview installed journey.
4. Update docs/results, close source/QA Beads, push and verify the exact branch. Source handoff must warn NOT to replace the API wholesale with canonical main. Backend2 remains sole API env/ZIP deployer with C4 GO. Do not deploy from this task.

## Other work unchanged

R7 source owner rejected all four FLUX attempts; no usable PNG handoff exists. Its prepared shell stays unbound/unpublished, no old R5/R6 substitute or browser/model work. B GPU is clean08:30 before Form09:00. Original0okon NO-POLL, private014 XR acceptance, goal717 human hold and parked F1/541 remain untouched.
