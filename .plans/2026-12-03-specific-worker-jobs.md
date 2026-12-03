# Explicit worker job selection

Status: parent review passed09:08; approved retained Spark run completed09:12 ET. Capacity returned to parent for claim release. No restart authorized.

## Actual run
Only vendor src/worker.js +src/index.js and service src/pipeline/generate.js were synced after parent approval. No install, credentials, model/profile or authoring changes. One timeout PID/PGID/SID1061113, worker1061114; hard TERM09:29:40 ET/KILL09:29:45 ET. Worker self-exited on drain09:12, so no timeout remains. GPU peak observed3985MiB plus176MiB GRD. Final09:12:16 check: no owned group processes, no worker/generate.py, GPU onlyGRD3236363/176MiB.

All three jobs DONE, attempts1, confirmed through API request status and catalog cache-hit lookups (boxing+flow,stable1.5.3):
- 4b4 / bb4a4052-cf15-4a6d-b076-6dc28092e2d2: chart816afa1655628387b53f5fad0146d74617d2bf9862030234cb74f00609e66875, packageSHAe42d0efc9040e0833260ce0841b94d26b3d0eb73747412295e512c84b959784c.
- 80b / 6ac209b0-8526-411a-919e-29ec7bf5cf61: chart075902b5a3b1bf9eef782054c867eeae4d030966329552163efb419cf2ff1fde, packageSHAad7cbe91801594fff470f7b1ad1e23e2a7b4f41fecf0f5a5d424a2404364eccc.
- 2eece / d2c2661e-87f5-4036-8889-c8826967fb31: chartecdfaded3052ba818b684634cf818d88cc3311078184a47c5f4bf6f928af76e9, packageSHA9d71e85d6fbe5c0114c0ebe4357af24fc801231d5563d80204c304dcb71bcd30.

Remote log: `/home/derrick/aerobeat-worker/specific-jobs-20261203.log`. Worker used exactly the three JOB_IDS/MIN_PRIORITY0 and existing narrow profile. Retained converter source c18e8ddb608e differs from requested pin105a65b55f8c; existing worker used requested identity and logged drift. Parent informed; source unchanged. Anonymous packageGET403 is expected entitlement protection; parent owns authenticated read-only package fetch, no admin token transferred. Parent owns claim153a7787740a4928af1adf25a1667d16 release and canonical integration.

Results (09:07 ET): service `npm run check` passed seams +251/251; vendor `npm test`32/32, including five mocked-client adapter cases (AWS emulator half unavailable). Pipeline forwarding covers omitted, empty and populated lists. Existing ignored synthetic fixture was copied into fresh service worktree; initial missing-fixture failures were resolved without code changes. Vendor commit bb12d4f pushed to review/specific-worker-jobs. Default ordering/fencing unchanged; restricted workers exit immediately on drain. These are CPU/source checks, not installed generation acceptance. Screenshot N/A (nonvisual queue selection).

Review worktrees are sibling directories under `/home/derrick/.dsh/projects/aerobeat/.specific-worker-jobs/`. They reuse existing node_modules via untracked symlinks and retain the ignored test ZIP. Canonical/main trees untouched. Parent reviewed both commits before remote sync. Actual run and cleanup results are recorded above; authenticated package fetch remains with parent.
Owner: bounded GPU worker. Bead: aerobeat-web-assembly-o4ik (assembly ledger).

## Why
Spark Center grants one worker only for three named jobs until 09:30 ET. Existing priority-only claims can lease unrelated public work. Add an optional job-ID allowlist to the existing worker, pipeline and queue adapter; no new runner, store, API or global flag.

## Tasks
1. Pass worker JOB_IDS (comma separated) through processNext to queue.claim. Omitted preserves existing selection. Explicit empty allows no work.
2. Filter candidates before conditional leases, preserving priority ordering and fencing.
3. Add focused forwarding and mock-adapter tests; run full service check and vendor tests.
4. Document JOB_IDS, commit/push review/specific-worker-jobs in isolated service39d501b/vendor7eeda8b worktrees. Parent review required before remote sync/run.

Deadline: source ready by09:10 ET or return capacity. No GPU processes during source work. Installed generation remains unverified by these CPU tests.
