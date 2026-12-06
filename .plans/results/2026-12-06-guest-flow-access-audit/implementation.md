# Public music and ordinary Flow — implementation

## Scope and delivery boundary

Implemented the approved A–E source/test slice in canonical service `main`, based on product source `58acc28605e21717026d7190bac927d44b20be05`, after parent plan checkpoint `b519bab` was pushed. Parent owns the plan and Bead1kg6d; this child made no ledger or parent-plan mutations.

**Apply only this product delta to the paired API closure. Do not replace the API wholesale with canonical main.** Backend2 remains the sole API deployer with C4 GO. This report claims local synthetic API evidence only, not deployed or installed private014 guest UI acceptance. Screenshots: N/A, nonvisual API work.

## Changes

- Released archive/detail and domain `isServed` no longer require membership. Draft/future projection, removed copyright cards and admin-only operations remain intact. Legacy For You uses empty personal history/library for anonymous requests, without an invented account.
- Guest Library enumerates only eligible public BeatSaver catalog entries. It checks removals and public availability; it never falls back to private picks or My Music. Signed-in Library retains its own pick history.
- Public picks and legacy requests share one handler admission path before account pick/usage reads. Supported public references continue through normal provider resolution, recipe normalization, tombstones, cache and deduplicated queue. Uncached ordinary Flow is normal priority for every tier, without account daily song/cold caps. Queue leases/fencing and provider-side resource safeguards are unchanged.
- Premium is based on explicit recipe selection: Boxing/other requested modes, selected lane/knees/Mixed or full musical variants. Selected-v1 Flow/off/no-knees is free. Omitted/null selections and the default dual Flow+Boxing mode bundle are not paid selections. Explicit Premium selections are not rewritten into Flow. The same selection access check applies to GET recipe lookup/package/audio/polling.
- Public provider audio retains the existing provider delivery/expiry path. No server BeatSaver audio store, SHARED_SONG_AUDIO flag, private cross-athlete audio dedup or shared-song feature was enabled. Private uploads, owner/current-Friend sharing, account termination, under13 erasure and copyright domains were not modified.
- Updated existing regressions and README, without adding a runner or test framework. Tier/takedown tests now drive the queued worker explicitly and use valid synthetic public map IDs.

## Commands and actual results

1. `npm run check` in canonical checkout: seam/vendor/taxonomy checks passed. The initial suite exposed obsolete paywall assertions and the root's older frozen dependency contract. No cloud or real provider/model action was used.
2. `npm run check > /tmp/guest-flow-check-2.log 2>&1`: **394 passing, 21 failing** during implementation. Remaining observed failures were old playlist expectations, invalid synthetic public IDs/old inline assumptions, and selected-baker schema errors (`Unexpected or missing annotation fields`) against the root's pre-typed `.tmp/aqda6-frozen` dependencies. Corrected only affected tests and used the already-existing paired dependency closure read-only.
3. Own source stage setup:
   ```sh
   mkdir -p /tmp/guest-flow-source-6364
   git archive HEAD | tar -x -C /tmp/guest-flow-source-6364
   cp -a src test scripts README.md package.json /tmp/guest-flow-source-6364/
   ln -s /home/derrick/.dsh/projects/aerobeat/aerobeat-bsgen-service/.tmp/selected-baker-014-stage/service/node_modules /tmp/guest-flow-source-6364/node_modules
   npm run check --prefix /tmp/guest-flow-source-6364 > /tmp/guest-flow-check-3.log 2>&1
   ```
   **417 passing, 0 failing**, exit0. Seam/vendor checks passed; the isolated location explicitly skipped the sibling cross-repo taxonomy import, which passed from canonical root in commands1–2. Shared dependency links/files and foreign `.tmp` were not changed.
4. Final default-bundle/query regressions: `cp -a src test scripts README.md package.json /tmp/guest-flow-source-6364/; npm run check --prefix /tmp/guest-flow-source-6364 > /tmp/guest-flow-check-final.log 2>&1` — **417 passing, 0 failing**, exit0. This run included the default dual-mode GET query assertion. The early-tombstone guard added while this suite was running is separately checked below and in the subsequent focused rerun.
5. Cheap affected-boundary assertion after adding the explicit early tombstone check:
   ```sh
   node --input-type=module -e 'import assert from "node:assert/strict"; import {createApi} from "./src/api/handler.js"; const api=createApi({pipeline:{isTakenDown:async()=>true,submit:async()=>{throw Error("submit after tombstone")}},resolveIdentity:async()=>null,fetchSongInfo:async()=>{throw Error("metadata after tombstone")}}); const r=await api.handle({method:"POST",path:"/v1/picks",body:{mapId:"abc"}}); assert.equal(r.status,410); console.log("tombstone denies public pick before metadata/intake: PASS");'
   ```
   **PASS**, exit0. The new availability probe cannot run ahead of a copyright denial. `git diff --check` passed.
6. After re-reading parent checkpoint `ce49aae`, made the existing HTTP lifecycle fixture explicitly compose a stale/empty `catalogMaps` and `isKnownPublicSong:false`, matching the observed runtime's one-hour catalog cache. No further product change was needed. Copied current `src` and just the three affected existing suites (`worker-usage`, `for-you-api`, `picks`) plus helpers into the own source stage, retaining the full suite as `test-all`, and ran `npm test --prefix /tmp/guest-flow-source-6364 > /tmp/guest-flow-check-focused.log 2>&1`. First focused attempt: **20 passing, 2 failing** (`/tmp/guest-flow-check-focused.log`), because the narrowed stage omitted the existing `test/fixtures/bsgen-two-diff.zip` required by `test/helpers/fake-package.js`; synthetic worker completion returned false. Restored that existing fixture with `cp -a test/fixtures /tmp/guest-flow-source-6364/test/` and reran `npm test --prefix /tmp/guest-flow-source-6364 > /tmp/guest-flow-check-focused-restored.log 2>&1`. **22 passing, 0 failing**, exit0. This rerun includes the exact committed product source plus the explicit stale-catalog HTTP fixture.

## Real local HTTP coverage

Existing `test/for-you-api.test.js` now exercises guest archive/released projection, draft/future denial, removed cards, null-safe legacy For You, public Library, private history isolation and terminated bearer denial. Guest personal-store reads throw if touched.

Existing `test/worker-usage.test.js` now exercises actual loopback HTTP with the real handler/pipeline/converter/local stores and synthetic providers/compute: uncached guest pick, concurrent free request joining the same job, queued and completed polls, worker completion, package bytes, cached replay, normal queue priority, no-picks legacy admission and explicit Premium package/poll/request denials. Quota/usage reads and charges throw if touched; guest pick writes are forbidden, while authenticated history writes are asserted separately. No production audio/archive was downloaded and no real generation/model job ran.

The existing broader checks also exercise private uploads/current sharing, DMCA/tombstones/termination, under13 account erasure, queue leases/fencing, selected recipe identity and cached profile output. This is not a new installed acceptance gate, and no counterfactual was required or run.

## Parent-observed stale metadata correction

After the early source handoff, parent identified a concrete additional lifecycle state: the catalog row is present, but `isKnownPublicSong` still returns false because its ActivityStore metadata cache is empty/stale. The runtime's fresh `fetchSongInfo` does not persist metadata. The prior empty-catalog fixture did not cover this state. The early product guard wrongly rejected it before fetching safe metadata; Library likewise trusted cached false without fallback.

Corrected the existing handler: takedown remains first; fresh available/nonNSFW metadata can establish eligibility without writing metadata or account state. Fresh unavailable/NSFW results still deny. Guest Library uses the same safe fresh-metadata condition when its cached eligibility is false, never private picks or music data. No runtime/cache framework, environment change or extra acceptance row was added.

Extended the existing HTTP lifecycle case `real HTTP guest uncached pick/request/poll/package and legacy admission have no pick/usage identity access` to keep `catalogMaps` containing the public ref and `isKnownPublicSong:false` throughout uncached intake, package and Library reads. The fresh seam does not persist. The same case flips fresh metadata to unavailable and NSFW, requiring pick/package403 and no Library entry. The existing For You HTTP case also checks fresh-safe tombstones still yield pick/package410 and exclude Library entries.

Command: `cp -a src /tmp/guest-flow-source-6364/; cp test/worker-usage.test.js test/for-you-api.test.js test/picks.test.js /tmp/guest-flow-source-6364/test/; npm test --prefix /tmp/guest-flow-source-6364 > /tmp/guest-flow-check-catalog-present.log 2>&1`. **22 passing, 0 failing**, exit0. `git diff --check` passed. The earlier417-case full checks are retained as historical evidence; this correction reruns the affected existing suites.

## QA-confirmed authenticated Library history correction

QA ran its identical existing real-HTTP assertion on base58acc and1083212: both accepted the signed-in paid pick202, but only base retained the song in personal Library. Evidence is preserved in `qa/library-history/{base.log,fixed.log,signed-library-history.patch}`. The earlier test demanding empty authenticated picks was an overreach; zero PickStore I/O applies to anonymous selection, not signed-in history.

The minimal handler correction resolves an existing bearer when supplied, then calls existing `picks.add(ownSubject, normalizedSong, via)` after successful public submit, including queued/joined/cached results. No pick quota/has/count or usage read/charge is introduced. Anonymous Flow still makes no pick I/O. Ordinary Flow stays priority1 for every tier; admission and the fresh-safe catalog correction are unchanged. `counted:false` still means no admission allowance was consumed, not that signed-in history was discarded.

Existing real-HTTP For You tests now cover paid AND free pick→own Library with obsolete caps paid1/free0, multiple picks, normalized song/via and account isolation. Worker HTTP coverage asserts zero guest history writes, authenticated joined/cached history writes and forbidden quota/usage reads. Cached-pick and playlist regressions now expect preserved signed-in history. README wording was corrected accordingly.

Command: `cp -a src /tmp/guest-flow-source-6364/; cp test/worker-usage.test.js test/for-you-api.test.js test/picks.test.js test/playlists.test.js /tmp/guest-flow-source-6364/test/; npm run check --prefix /tmp/guest-flow-source-6364 > /tmp/guest-flow-check-auth-history.log 2>&1` — **50 passing, 0 failing**, exit0, using four affected existing suites plus seam/vendor checks and the same read-only paired dependencies. Cross-repo taxonomy remains skipped in the isolated stage as previously documented. `git diff --check` passed. This is the required further product correction;1083212 alone is not the final product. Parent owns the independent rerun and disposition.

## Handoff and remaining checks

Product pin pushed early: `edde4b2d62d46908a6b221b142be2388a90e2076`. Its parent is the parent's documentation checkpoint `ce49aae`; source behavior remains based on `58acc28`. This is a separable 13-file product/tests/README commit. Report checkpoint `3d34c1c` made no product change. The subsequent parent-observed stale-metadata correction above IS a required additional product delta; do not deploy the early pin alone. Apply these scoped commits, not a whole-service repin.

- Parent independent QA owns the source disposition and ledger closure.
- Future authorized paired-service integration and real guest Search→Select→Preview UI acceptance remain with Integration/Backend2/C4. No deployment, browser, cloud, account, billing, GPU, environment or default/policy write occurred here.
- Existing root dependency bindings are intentionally untouched. Reuse the read-only paired closure for this source's current selected-baker tests; do not interpret failures against the older root closure as evidence of a deployed service.
- The own `/tmp/guest-flow-source-6364` stage and `/tmp/guest-flow-check-*.log` are retained for parent QA. No foreign temporary files were removed.
