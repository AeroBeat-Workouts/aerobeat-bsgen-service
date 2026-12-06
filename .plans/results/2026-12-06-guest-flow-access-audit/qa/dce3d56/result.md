# Final independent guest Flow server QA: PASS

Exact source: `dce3d561af7b12771ec96ce1d617a48fe1e39f9e`.
Approved base: `58acc28605e21717026d7190bac927d44b20be05`.
Native: same four REQUIRED LOCAL-BUILT functional rows, 4/4 verified100%. No additional scope or duplicate live matrix. Screenshots N/A (nonvisual API).

## Commands and actual results

1. `git archive dce3d561af7b12771ec96ce1d617a48fe1e39f9e | tar -x -C <owned-source>`; before tests link read-only existing `.tmp/selected-baker-014-stage/service/node_modules` and canonical `test/fixtures/bsgen-two-diff.zip`.
2. In that exact source snapshot: `npm run check` => **418 passing,0 failing,exit0**, retained `check.log`.
3. Affected focused stage uses unchanged existing `scripts/run-tests.js`, current `for-you-api.test.js` and `worker-usage.test.js`, package.json and links to the SAME pinned product src/helpers/fixtures/dependencies. Add only `signed-library-history.patch` (identical case previously PASS base/FAIL108) and `cache-boundaries.patch` (same present/warm-other scenario parameterization previously used). No new runner or parallel mock app.
4. In focused stage: `node scripts/run-tests.js` => **20 passing,0 failing,exit0**, retained `focused.log`.

## Observed fixed behavior

The identical signed-history check now observes: paid library empty200 → public pick202/countfalse → personal Library200 containing `beatsaver:1`, with matching durable own PickStore entry. Existing new product HTTP case additionally proves free/paid three selections despite obsolete caps0/1, normalized uppercase ID/via metadata and no other-owner history leakage.

Both catalog-present/requestedabc and warm-nonempty-other999/requestedabc-absent, with `isKnownPublicSong=false` and fresh safe info never persisted, complete actual anonymous pick202 → free joined request202 → queued poll → synthetic worker → done poll → package200 → cache200. One compute result is reused. Paid-priority dequeue cannot take ordinary Flow. Anonymous cold/cache selections cause no history writes; authenticated joined/cached selections write only own history. No pick.has/count or usage.read/charge is permitted by the throwing seams. Guest library returns actual catalog rows only, not personal history or fabricated new catalog entries. Legacy guest/free requests work.

Existing real HTTP cases retain released archive, legacy For You, isServed, draft/future404, removed projection, Boxing POST/poll/package403 versus ordinary dual-mode200, fresh unsafe403/libraryempty, tombstone410, private music/audio and current-standing rejection. Normal suite also passes explicit Mixed/modifier/future request rules, private upload/share revocation, terminated-bearer and under13 cleanup, provider/resource/queue lease-fencing regressions.

Source correction is only4 added/1 removed handler lines: authenticate existing bearer when present and persist authenticated normalized own pick after successful public submit. Public ordinary Flow stays priority1 for all tiers/countfalse/uncapped; guests never resolve identity or touch PickStore on this branch. Shared-song audio/dedup remain OFF; no provider streaming/pipeline storage change. No observed in-scope blocker remains.

## Retained failures and limits

Original edde fixture-invalid386/417 and valid fresh-safe failure416/417 remain unchanged. Base-pass/108-fail signed-history logs remain unchanged and the SAME case now passes DCE. Earlier108 overall GO is historical, superseded by this final pin.

GO only for approved server source/local HTTP A–E. NOT installed guest Search→Select→Preview/private014, release/deployment, real provider/model generation, browser/GPU or shared-audio acceptance. Paired runtime owner must apply the scoped series, not replace its service wholesale with canonical main. No runtime/environment/policy changes were made.

All jobs collected. Only own scratch source/focused snapshots removed after retaining logs/patches. Foreign `.tmp`, coder and parent files preserved. Ledger read-only; parent closes QA Bead. Stop verification after this result.
