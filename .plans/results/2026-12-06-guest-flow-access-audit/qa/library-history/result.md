# Confirmed signed-in pick history regression (resolved)

Resolved on `dce3d561af7b12771ec96ce1d617a48fe1e39f9e`: IDENTICAL observed-history case now passes actual HTTP, alongside normal418/418 and focused20/20. See `../dce3d56/result.md`. The original base-pass/108-fail evidence below is preserved.

Scope: existing `guest-public-library` required row, approved B personal-history preservation. No new row or framework. Product source compared: approved base `58acc28605e21717026d7190bac927d44b20be05` versus `1083212804ff2dbfa734035391db5de414d49ad0`.

## Actual observation

Same existing `for-you-api.test.js` loopback HTTP harness, real local PickStore and synthetic provider/pipeline fixture on both pins. No preexisting picks. Added exactly the same signed-in history case to both:

1. Paid athlete GET `/v1/library`:200 empty songs.
2. POST `/v1/picks` `{provider:"beatsaver",mapId:"1"}`:202 on both pins.
3. GET `/v1/library`: base returns picked `beatsaver:1` and durable PickStore agrees. Fix1083212 returns empty songs and durable store is empty.

The regression case passes on base and fails on1083212. This is the preexisting pick→library contract, not a proposed new save feature. Source base handler516 writes picks.add; new early public branch returns before this write, while authenticated GET library still reads only picks.list. Existing new product test asserting all signed-in stores empty masked this loss.

## Commands/results

Create separate owned source snapshots with `git archive <pin> | tar -x -C <stage>`. Read-only link approved existing selected-baker014 node_modules. For each focused stage, use unchanged existing `scripts/run-tests.js` and identical current `test/for-you-api.test.js` plus `signed-library-history.patch`, linked to respective pinned source. Run `node scripts/run-tests.js`.

- `fixed.log`:9 passing,1 failing, exit1. Only new signed-in history case fails.
- `base.log`:8 passing,2 failing, exit1. Two current guest-contract assertions fail as expected before guest-access implementation. The IDENTICAL signed-in history case passes. Do not label this a green whole baseline suite.

No parallel app, product edits, test runner changes, shared dependency writes, cloud or browser actions. All jobs collected; scratch source stages removed, raw logs/patch retained.

## Decision

1083212 overall source A–E GO is withdrawn: native3/4 verified75%, library row failed. Other named full417 and guest cache18 results remain historical actual passes, not evidence for this missing case. Parent notified; await fix pin. Preserve authenticated history while retaining anonymous zero pick/usage identity IO, normal public Flow priority, no subscription caps and private boundaries. No extra audit or refactor gate.
