# Library discovery — Popular and For You

In progress · Backend2 · assembly 9q5j7 · Maximum safe integer

Decision: Coordinator approved the shared API target and assigned Backend2 the narrow deployment and 24 marked free test athletes. First check the public archive order in local HTTP tests. Do not deploy the checkout wholesale. Keep existing charts, paid stats, queues, workers and all release holds intact. UI and playback belong to 92 and 467.

1. Baseline (done): Dec 3 For You design and service f82fe4d. Dec 15 1:31 PM ET Spark B guest GET returned ready, 902 seconds, four songs. Cached popularity counted activity on five playlists, not completed workouts. No public ranked list.
2. Add GET /v1/playlists/popular for guest and authenticated users: {window:'30d',playlists:[public archive shape]}, completed workouts descending then newest. Preserve GET /v1/workouts/for-you. Exclude marked test events from paid, creator and real community metrics. Test ranking, ties, access, removal and exclusions.
3. Prepare idempotent seed and separate removal command in vendor ops for AB-Test-Discovery-01 through 24. Free only, no messaging, paid calls or generation. Keep authentication subject binding and mark synthetic activity. Never run removal as part of seeding.
4. Verify deployed source, baseline health, deploy only reviewed API delta with current configuration and rollback on regression. Check public and signed-in results before and after seeding; no other deployment. Obtain independent artifact review, update docs and Beads, commit and push.

Acceptance: session e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb rows discovery-popular, discovery-free, discovery-stats. HTTP and record evidence; screenshots N/A. References: .plans/2026-12-03-for-you-workouts.md, src/api/handler.js, src/domain/activity.js and vendor AWS activity store. Source checkpoints service 5ef7ca4 and vendor 1ffd966.
