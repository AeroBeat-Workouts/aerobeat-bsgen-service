# Library discovery — Popular and For You

In progress · Backend2 · assembly 9q5j7 · Maximum safe integer

**Hold deployment and seed.** At 1:51 PM ET the Coordinator confirmed Derrick approved the features and test accounts, but not yet the shared public Lambda change. Backend2 owns execution only after explicit release clearance. Next: recheck the installed revision, apply only the reviewed code delta and verify health before any seed. Keep existing charts, paid stats, queues, workers and release holds intact. UI and playback belong to 92 and 467; both received the contract.

Local result: service 85cb665 and README 239978d, vendor 2cd00a3 and signed checks 93dbc79 pushed. The same Free session checks both For You and Popular. Compare its returned playlist IDs with the guest order after seeding. All three installed acceptance rows remain pending. Ranking coder 8d1106e7-efed-44fb-a9ff-0e065d06545f and fixture coder ad3bea35-6448-4df3-aaef-d21fcd391f62 verified running then collected. Backend2 integrated the stats filter and ran both focused suites: 6/6 pass including removal from the archive, ties, guest/free access, fixture isolation and idempotence. No installed proof yet for these changes.

Candidate and rollback: Pico `/tmp/discovery-20gsew0r/candidate.zip` and `original.zip`, installed revision `48c8b230-232f-4e21-9aa3-80e4fc5b5a77`. Candidate syntax and ZIP integrity passed. Only the API handler changed. Before deployment Spark B returned daily 200, archive 200 (14), guest For You 200 ready (909 seconds), guest paid stats 403 and Popular 404. Restore the original code only against the matching candidate revision if health regresses; never overwrite another deployment.

1. Baseline (done): Dec 3 For You design and service f82fe4d. Dec 15 1:31 PM ET Spark B guest GET returned ready, 902 seconds, four songs. Cached popularity counted activity on five playlists, not completed workouts. No public ranked list.
2. Add GET /v1/playlists/popular for guest and authenticated users: {window:'30d',playlists:[public archive shape]}, completed workouts descending then newest. Preserve GET /v1/workouts/for-you. Exclude marked test events from paid, creator and real community metrics. Test ranking, ties, access, removal and exclusions.
3. Prepare idempotent seed and separate removal command in vendor ops for AB-Test-Discovery-01 through 24. Free only, no messaging, paid calls or generation. Keep authentication subject binding and mark synthetic activity. Never run removal as part of seeding.
4. Verify deployed source, baseline health, deploy only reviewed API delta with current configuration and rollback on regression. Check public and signed-in results before and after seeding; no other deployment. Obtain independent artifact review, update docs and Beads, commit and push.

Acceptance: session e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb rows discovery-popular, discovery-free, discovery-stats. HTTP and record evidence; screenshots N/A. References: .plans/2026-12-03-for-you-workouts.md, src/api/handler.js, src/domain/activity.js and vendor AWS activity store. Source checkpoints service 5ef7ca4 and vendor 1ffd966.
