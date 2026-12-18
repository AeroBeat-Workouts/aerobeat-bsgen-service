# Global playlist leaderboard API

Backend2 · assembly 55fdl.1 / #1904 · backend installed · goal cap Maximum safe integer

7:03 PM ET: API 3c88335c-22db-4e4d-af6a-1c95384df5ad installed from 88e74939 in bb75's exclusive window. Service a31ab3d and vendor 5cb041e. Independent reviewer af2d1b58-5140-45ea-905e-8c148dee43ef passed the scoped ZIP: only index changed. Parent repeated bundled tests with 32 private activities and 25 synthetic transaction attempts. Consent, withdrawal, test exclusion, tie ranks, replay rejection and release dates passed. Installed preflight and two postflight rounds passed Daily, archive, For You, Popular and paid restriction checks. Guest board passed twice; anonymous preferences GET/PUT returned 401 twice. Configuration unchanged, no rollback. Notified bb75, 467 and a6479cff. Signed eligible client completion remains with assembly; no real public score was seeded.

## Decision and next check

Derrick approved through Latest via bb75 at 6:13 PM ET, December 17. Assembly f550c56a describes the rules. At 6:42 PM ET a6479cff assigned service and vendor code to Backend2. Start from installed API 88e74939. Prove that two complete runs by one opted-in adult return only the higher score. No backfill or inferred selections.

7:01 PM ET: service 3/3 and vendor 3/3 focused tests passed. Built candidate 9ZqpQ7aj over confirmed 88e74939 returned 201 for 50, 60 and 40, only 60 on GET, then empty after withdrawal with synthetic storage. Independent built QA af2d1b58 pending. No deployment. Existing 2 GiB Lambda and on-demand social table confirmed. At 11,000 calls, one second average is about $0.37 compute. At 100 read units/view and 10 writes/finish, about $0.13 reads and $0.007 writes at US East on-demand rates, plus requests and logs. Estimate below $1, not a cap; revisit if average latency exceeds two seconds or partitions grow significantly.

6:55 PM ET checkpoint: vendor dd4b194 pushed. Three mocked Dynamo transaction tests passed, including competing scores and cross-board replays. Service and Lambda wiring in progress. The client sends durationSec in rounded seconds, a 1–128 character completionId, ordered comma-separated selections for nonuniform boards and integer resolved difficulty 1–5 for Auto. Next: exercise actual handler with local store, then build the scoped installed delta. No Global deployment yet.

1. Build adult-only consent independent of Friends sharing. Read current eligibility and current handle before publishing. Hide opt-outs and exclude both test flags and discovery seeds. Keep private activity working regardless of eligibility.
2. Validate a stable finish ID, selected mode, difficulty, provider, full song list and score sum. Reuse the existing social table for partitioned best scores and duplicate protection. No new service. Check estimated cost for 10,000 views and 1,000 finishes against $1/month.
3. Serve public top ten with shared competition ranks. Coordinate exact values and real completion with a6479cff. Test through actual API and obtain independent review. Document endpoint behavior in README.
4. Deploy only this delta after local checks. Verify before and after, roll back on regression, report revision to bb75 and a6479cff. Latest UI and game checks owned by integration. No Live client promotion.

Acceptance owner session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb: global-api and global-privacy, functional backend rows; no screenshot for API. Parent assembly owner checks visual states.
