# Independent guest Flow server QA: initial PASS, superseded

**Later observed signed-in history regression invalidates the overall GO below.** Same library row now fails; native1083212 is3/4 verified. See `../library-history/result.md` and its actual before/after HTTP logs. Original417/417 and18/18 runs remain unchanged; their tests did not assert new authenticated pick persistence.

Tested product source: `1083212804ff2dbfa734035391db5de414d49ad0`.
Approved A–E base: `58acc28605e21717026d7190bac927d44b20be05`.
Native acceptance: four required LOCAL-BUILT functional rows, 4/4 verified (100%). This result is not a duplicate live matrix. Screenshots N/A: nonvisual API.

## Executed commands and evidence

1. Export exact pin with `git archive 1083212804ff2dbfa734035391db5de414d49ad0 | tar -x -C <owned-source>`. Link existing read-only `.tmp/selected-baker-014-stage/service/node_modules` and canonical `test/fixtures/bsgen-two-diff.zip` into the snapshot. No install, download, shared dependency change or product edit.
2. From that snapshot: `npm run check`. **417 passing, 0 failing; exit0**, retained in `check.log`. Includes real loopback HTTP API, local stores, synthetic provider/compute fixtures, seam checks and existing safety regressions.
3. Focus only affected HTTP suites by copying the existing unchanged `scripts/run-tests.js`, package.json, `test/worker-usage.test.js` and `test/for-you-api.test.js` into an owned focused stage. Link its src/helpers/fixtures/dependencies to the same pinned source. Apply `cache-boundaries.patch` to its worker test only. No alternate application or runner is introduced.
4. From focused stage: `node scripts/run-tests.js`. **18 passing, 0 failing; exit0**, retained in `cache-boundaries.log`.

## Actual HTTP scope

The lifecycle fixture runs twice. Both keep `isKnownPublicSong=false` and return fresh `{available:true,nsfw:false}` without persisting it:

- Catalog contains requested `abc`.
- Nonempty warm catalog contains only old `999`, not requested `abc`.

Both independently complete anonymous cold pick202, free shared request202, queued poll, synthetic worker, done poll, package200, cached pick200 and one reused compute result. Paid-priority dequeue does not take ordinary Flow. Throwing pick/usage identity seams are never called. Legacy guest/free requests remain accepted. Guest library contains only actual catalog rows (`abc` or `999`), never a fabricated row for the uncatalogued song.

Both reject fresh unavailable/NSFW pick and package with403 and return an empty public library. Existing HTTP tests also assert tombstone410, draft/future404, released archive/legacy For You, guest public library with private state inaccessible, signed-in private library, private music/audio ownership, explicit Boxing POST/package/poll403 and default dual-mode bundle200. Existing full checks cover Mixed/modifiers, private upload/share revocation, terminated bearer access, under13 account removal and queue leases/fencing. Source diff preserves shared-song OFF and provider streaming/storage behavior; these source assertions are not installed evidence.

## Original failure and disposition

Original edde4b2 setup-invalid386/417 (missing ignored fixture) and valid416/417 (fresh-safe catalog omission/pick403) logs and patch remain unchanged beside this result. Fix1083212 resolves the demonstrated defect. Duplicated eligibility decisions were flagged with a simpler shared decision alternative; no standalone refactor is required for acceptance and no unresolved likely in-scope defect remains.

GO for approved source/local HTTP A–E only. NOT release/deployment approval, installed guest Search→Select→Preview, private014 UI, real provider download/model generation, audio distribution or GPU evidence. Backend2 must apply the scoped source delta to its paired runtime closure rather than replace it wholesale with canonical main.

All jobs collected. Only owned scratch source/focused snapshots removed after logs/patch were retained; foreign `.tmp`, coder/parent files and ledger untouched. No new peers/children or runtime/environment actions.
