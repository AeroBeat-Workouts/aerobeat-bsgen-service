# Global playlist leaderboard API

Backend2 · assembly 55fdl.1 / #1904 · in progress · goal cap Maximum safe integer

## Decision and next check

Derrick approved through Latest via bb75 at 6:13 PM ET, December 17. Assembly f550c56a describes the rules. At 6:42 PM ET a6479cff assigned service and vendor code to Backend2. Start from installed API 88e74939. Prove that two complete runs by one opted-in adult return only the higher score. No backfill or inferred selections.

1. Build adult-only consent independent of Friends sharing. Read current eligibility and current handle before publishing. Hide opt-outs and exclude both test flags and discovery seeds. Keep private activity working regardless of eligibility.
2. Validate a stable finish ID, selected mode, difficulty, provider, full song list and score sum. Reuse the existing social table for partitioned best scores and duplicate protection. No new service. Check estimated cost for 10,000 views and 1,000 finishes against $1/month.
3. Serve public top ten with shared competition ranks. Coordinate exact values and real completion with a6479cff. Test through actual API and obtain independent review. Document endpoint behavior in README.
4. Deploy only this delta after local checks. Verify before and after, roll back on regression, report revision to bb75 and a6479cff. Latest UI and game checks owned by integration. No Live client promotion.

Acceptance owner session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb: global-api and global-privacy, functional backend rows; no screenshot for API. Parent assembly owner checks visual states.
