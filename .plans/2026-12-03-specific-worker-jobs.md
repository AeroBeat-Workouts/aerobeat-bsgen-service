# Explicit worker job selection

Status: source complete, awaiting parent review; no deployment or GPU launch authorized.

Results (09:07 ET): service `npm run check` passed seams +251/251; vendor `npm test`32/32, including five mocked-client adapter cases (AWS emulator half unavailable). Pipeline forwarding covers omitted, empty and populated lists. Existing ignored synthetic fixture was copied into fresh service worktree; initial missing-fixture failures were resolved without code changes. Vendor commit bb12d4f pushed to review/specific-worker-jobs. Default ordering/fencing unchanged; restricted workers exit immediately on drain. These are CPU/source checks, not installed generation acceptance. Screenshot N/A (nonvisual queue selection).

Review worktrees are sibling directories under `/home/derrick/.dsh/projects/aerobeat/.specific-worker-jobs/`. They reuse existing node_modules via untracked symlinks and retain the ignored test ZIP. Canonical/main trees untouched. Parent must review service and vendor commits before any remote sync. Next genuine boundary check is one retained Spark worker with ONLY the three approved JOB_IDS, deadline09:30 ET, followed by API package verification and GRD-only cleanup.
Owner: bounded GPU worker. Bead: aerobeat-web-assembly-o4ik (assembly ledger).

## Why
Spark Center grants one worker only for three named jobs until 09:30 ET. Existing priority-only claims can lease unrelated public work. Add an optional job-ID allowlist to the existing worker, pipeline and queue adapter; no new runner, store, API or global flag.

## Tasks
1. Pass worker JOB_IDS (comma separated) through processNext to queue.claim. Omitted preserves existing selection. Explicit empty allows no work.
2. Filter candidates before conditional leases, preserving priority ordering and fencing.
3. Add focused forwarding and mock-adapter tests; run full service check and vendor tests.
4. Document JOB_IDS, commit/push review/specific-worker-jobs in isolated service39d501b/vendor7eeda8b worktrees. Parent review required before remote sync/run.

Deadline: source ready by09:10 ET or return capacity. No GPU processes during source work. Installed generation remains unverified by these CPU tests.
