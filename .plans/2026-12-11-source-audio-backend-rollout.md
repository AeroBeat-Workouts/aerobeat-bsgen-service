# Deploy the source-audio backend

**Status: backend deployed and verified; ready for paired playback QA.** C4 assigned this pre-authorized rollout December11 at06:10ET. Backend2 installed it at06:28:29ET and sent the exact ready tuple to467 and C4. Browser/headset playback and the separately authorized cold-generation journey remain467's work, not a backend acceptance claim.

## What changed

BeatSaver packages now provide verified original-source instructions instead of hosted audio. Existing ready charts keep their accepted native/chart/producer identities and recover original edits and aligned analysis from the immutable raw manifest. Paying uploads and YouTube keep their existing paths. Old stored media was not deleted.

The existing paired builder and worker source overlay were reused. Compatible worker source was published before the revision-guarded Lambda code update. All environment, IAM, AMI and launch-template settings stayed unchanged. There were no old workers or active leases to drain, so no instance or lease was interrupted. Backend2 submitted no model, Spark or bulk work.

## Owners and completion

Owner: Backend2 session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb. Coordinator: pico/session-43415b9f-d800-4133-977e-393b093a76a8. Paired client/real playback owner:467 session-4672642e-3b18-4eaa-b364-1df9269fb221. Main Bead m3i4e remains open for broader watchdog/bulk work; read-only worker helper3tj1y is closed and pushed.

Completed milestones:1 approved checkpoint873209f/current rollback;2 actual clean-source build and code-only deployment;3 compatible worker source and zero-old-worker verification;4 actual live source/native/guard checks;5 native results and addressed installed-ready handoff. Final documentation/Git settlement is recorded with this update. Timer53 is disarmed at wrap-up; all parent jobs are collected. No healthy worker or sibling E2E is cancelled.

## Source rollout tuple at06:28ET (Lambda later superseded)

The separately approved P1 worker-launch fix installed Lambda65c83e52 at08:25:31ET.
Service product0410278, worker3ced4533, environment/IAM/template64 and source-audio
behavior remain unchanged. Its controlled six-POST map1 cohort produced one job,
one GPU and DONE/attempt1. The owning AWS plan
`../.paired-014-recordings-aws/.plans/2026-12-11-worker-launch-race.md` records that
follow-on rollout and exact GPU cleanup. It did not resubmit93 or run467's UI lane.

The current Lambda is now1370c90b9ade, installed09:40:27ET by the separately
approved Daily readiness/terminal-priority fixes (AWS e63b8b1). Configuration,
published worker3ced4533/template64 and this source-audio behavior remain unchanged.
Actual installed nightly dry checks pass both calendar days without new jobs;
see the AWS `.plans/2026-12-11-daily-readiness.md` and
`.plans/2026-12-11-terminal-priority.md`. Spark's owner took the exact one-line
priority adapter overlay into its separate source bundle, not a worker publication.
Today's currentrc1 client still fails first63ea at PCM validation; packageGET200
is not browser-playback acceptance. Root/SDK owners handle that separate client fix.

- API: https://api.aerobeat-workouts.com. Lambda CodeSha256 `QagInN0A5mWEbc74o/W+kVD0dnQa4g9pwPo57+nGwZk=`, revision `0163e2f3-bc32-4a9f-8366-72e147fe70a7`, Active/Successful.
- ZIP SHA256 `41a8089cdd00e665846dcef8a3f5be9150f476741ae20f69c0fa39efe9c6c199`,50,130,456 bytes. Module `4e8c8dcce541be485cb583608678fe53ca7cbe4004fdde2882df643bd581f629` is byte-identical to the approved local module.707 inputs; source delivery included, obsolete publisher excluded.
- Approved product source is service0410278/AWS707531d. Actual build used service873209f (only this rollout plan added; src/package.json diff empty), AWS707531d and unchanged frozen Cognito/Stripe/selected dependencies. Documentation successors do not change deployed product bytes.
- Existing worker source `worker-code/src.tgz` actual full readback SHA256 `3ced4533f3a3a27058c25662801e57b1dc4170d6f9249d70b1d1ba4393952268`,689,604 bytes. Template `lt-026dcb5187015f94e` default64 unchanged. Generator overlay, analyzer261aef3 and frozen authoring91bedbc/contracts5b6e536/contente4f42d7 retained.

## Actual verification

- Existing clean-source Nodev22.22.3 paired build/import:7/7 existing checks pass. Protected/preflight/offline checks are local-built, not installed journeys.
- Existing worker full-link655 inputs, source-graph68, pool9/9 and shell syntax pass. Actual runtime/model/venv/GPU execution was not performed or newly attested. New worker code clamps the legacy bootstrap's MIN_PRIORITY=0 to EC2>=1.
- Actual consistent paginated queue inventory4454 rows:0queued/leased. No nonterminated AeroBeat workers. Parent reread at publication and after deployment: still0workers/active jobs. Drain count0, no terminations.
- Actual API existing ordinary b769 and5E, plus paid selected6b55 Flow90/kneesON: source packets200; real Published40/archive64/audio64/full Info entry recovery; every original raw manifest field except enriched source preserved, including selected musicalAnalysis. Actual5E original edits are0.5seconds/+3.2dB, not old delivery zero edits.
- Whole non-manifest bundle content unchanged;15 native packages independently validate. Raw keys/bytes unchanged. New gzip bytes match the true new catalog SHA; old converted objects still exist. Repeated full package/key/SHA remain stable.
- Both audio forms for all3 packets:6x422 `audio_unavailable`, no URL/redirect. Guest selected403, invalid selector400, protected account export and private recordings401. Authenticated upload/YouTube business behavior was not newly run live; prior101 source checks on identical product code cover it.
- Uppercase5E and lowercase5e metadata200/cachehit agree on chart `0fd0bfeb58b37c6c4bf427a85abdf5bb0b24254c6959d240b649c5fbb871d7e0`, new package SHA `f156322dbb62b6bf2cb2125ac4ea3f4bcf32696bce514948954d10e988811869`. Original request `dc07efbf-17e2-457f-acb6-f0d238f07811` is200/done/attempt1 with the same key/SHA. No new request was submitted.

Native acceptance is owned by this session: `source-audio-rollout-built`, `source-audio-rollout-installed`, `source-audio-worker-compatible`, `source-audio-live-guards`, all PASS (one local-built/three installed). Full historical ledger current4/43, ever42/43; all39 prior required rows preserved/stale, not re-attested as current. Screenshot N/A nonvisual API. Existing full source suite remains549pass/5inherited referral failures4kyqg; it was not rerun for documentation-only deployment work.

## Results and rollback

Paired AWS `.tmp/phase2b-rollout-0610/` retains actual `build.log`, `deployed.json`, `installed-source-proof.json`, `manifest-preservation.json`, `ready-5e.json` and worker artifact/readback. `installed-source.mjs` is the adapted existing real-API check; run with the AWS paired loader and existing aerobeat profile. Setup-only failures (wrong initial builder cwd, unresolvable scratch fflate and nonexistent historical5E filename) were corrected before publication; final combined baseline/deploy/live check exited0. No product fix was needed.

Actual pre-deploy Lambda ZIP is private `lambda-rollback.zip`, SHA256 `9215be7ee59ea25584c4d99cad486566e4208d78e2aac724bfa624b242252f5f` (old CodeSha256 khW+fuWe). Actual previous worker source is `.tmp/phase2b-worker-readiness/current-worker-src.tgz`, SHA256 `b90857d84b8896c892b2a02f29effe65018efd1e43f36e4625b63a943099fd84`. Full configuration/template snapshots stay private0600; no token or signed URL is stored in shared output. To roll back, reread current revision/worker activity, then use the existing code-only/worker-pointer procedure and actual retained bytes. Never run broad ops/deploy.sh or interrupt467's authorized cold job.

## Follow-up and next owner

467 received installed-ready message733c4ca2; C4 received abcc2fb1. Cached Expert Flow tuple is ready without enqueue.467's latest C4 scope is one genuine normal-route EC2 cold job with GET-only same-Location polling/cancel/re-entry after120seconds, not a Spark model run. Backend2 does not submit or resubmit it. Natural failure stays open; no mandatory intake gate is weakened. Real source render/native playback/browser/Quest performance remain separate evidence.

Existing inherited referrals4kyqg and rare future cover-formatl5jtu remain nonblocking. New P3c4fn4 records an inherited packaging omission: the old temporary paired packager omitted the existing intake subprocess script and relied on its presence in the AMI. This deployment explicitly includes the identical22-line script (SHAadfd8a31); nothing is broken in the published archive. Safely retain that existing script folder in the same packaging process at the next worker release; no new gate, AMI or launcher is needed. C4 decides whether to make the temporary packager durable.

The historical Spark wrapper still copies canonical siblings and needs separate selected-source/analyzer/window integration. No bulk, watchdog execution, metadata backfill, storage cleanup, IAM or credential change is authorized by this rollout.

## Follow-on cold-job inspection and spare removal —07:26–07:38ET

C4 separately requested read-only inspection of467's single authorized cold93 request `32bc5afb-2b6b-4bf5-85e7-2bb5289a1123`. The consistent queue scan found exactly one persisted job across4455 rows. It advanced from queued/attempt0 to leased/attempt1, then DONE/attempt1 by07:33ET. The exact API returned chart `42fd3039629529e47fb2511b56bbfc49c7556f7ac62f449bc365eec76955861f` and source package SHA `9ffa509e040bc33febc1d58a925faf772918e18fd1c2d295e3a3d192b2792cc1`.467 received the DONE notice while its browser lease was still available. Backend2 did not submit or resubmit this job.

Five distinct Lambda invocations really entered the worker launcher around07:23; two launched GPU instances. One deduped database job is not proof of one HTTP POST. Server access logging is off, so the first server-only inspection could not establish the HTTP route/body count. At07:41ET467 supplied definitive existing browser data: SIX POST `/v1/picks`, all202, providerBeatSaver/map93/selectorNULL/viaPlaylist, same job/chart/Location. This was a real client duplicate, not an observer-counting bug. 467 reported the data from `.tmp/integration-e2e/public-20261211-122148/beatsaver-search-workout.json` relative to its owning worktree; Backend2 did not independently open that client artifact.467 owns client fixce0ec859 (86/86 source checks), which is not new installed UI acceptance. Its original browser context closed on the assertion and the lease expired; genuine pending/cancel/re-entry/source playback remains unrun.

No SQS source is configured; nightly was not due; GET polling and Batch events do not call this launcher. Existing submission joins still call onQueued, and checking the running count before launch is not atomic. P1 `aerobeat-web-assembly-1x5rp` records this demonstrated excess-worker/cost race for C4's next approved fix, separate from467's client duplicate fix. No backend fix or new logging mechanism was deployed during inspection.

At07:32ET C4 relayed Derrick's explicit instruction: "Kill the spare." Before the07:35 termination request, job93 was DONE, the whole queue had zero active jobs, both instances passed status checks and both boots finished at07:26:07. The cleared lease does not retain worker identity; read-only SSH journal access timed out. With no active lease and a boot tie, Backend2 used C4's explicit g6 tie-break: keep `i-055b263dc4f7cd02c` (g6.xlarge), terminate ONLY `i-039f4a3f663778fcb` (g5.xlarge). Initial API readback showed g5 shutting-down and g6 running. Waiter bash-249 subsequently confirmed g5 TERMINATED at07:40ET. The same readback then showed g6 shutting-down with reason "User initiated"; Backend2 never stopped that instance and does not attribute that later action to idle shutdown without evidence. The exact job remained DONE after the action. No queue, database, deployed code/configuration, credentials or further job submissions changed. C4 received findings7ca45ffc and action reporte89c1d92;467 received the same relevant results. Existing idle shutdown on the retained g6 was not changed.
