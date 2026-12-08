# Nightly backfill and internal alerts — completed

Status: COMPLETE, December 7, 2026, 22:16 ET.

The release is installed and its agreed checks passed. One real background job produced a downloadable package. One real support email received an SES Delivery receipt. The successful worker then shut down normally. Existing daily downloads still work.

Owner: Backend2 `session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb`, reporting to C4 `pico/session-43415b9f-d800-4133-977e-393b093a76a8`.
Deployment Bead: `aerobeat-web-assembly-yco6f`. Source owner: bsgen6364, implementation Bead `aerobeat-web-assembly-2yuve`.
`ui_fidelity: not_applicable`: private API and worker work, with no visual change.

## What shipped

- The existing scheduled nightly job checks deployed-default readiness and admits a bounded background batch through the existing queue and worker launcher. Its existing limits remain: eight admissions, 128 inspected references and a bounded work deadline. Athlete priority-one work stays ahead of background priority-zero work.
- The existing worker template is version64 with `MIN_PRIORITY=0`. Its ten-minute idle shutdown, termination behavior, single-worker limit and six-hour safety cap remain. API timeout is240 seconds.
- Only `notify.opsNightly.email.enabled=true` was enabled. Global email and SMS remain off; the already-enabled DMCA email setting remains unchanged. The new alert has a fixed support recipient and uses the existing private SES receipt receiver.
- No new provider, database, public sender endpoint, worker service or always-on Spark worker was added. The test did not flush the old notification queue or invoke unrelated writing nightly jobs.

C4 approved deployment at20:48 ET, the observed availability repair at21:19 ET and one same-job worker replacement at21:42 ET.

## Actual checks

All UTC times below are December8,2026.

| Check | Observed result |
|---|---|
| Source and real build | Selected service notify20/recording11 checks passed; final AWS suite217/217 passed. Actual692-input Node22 API build and import smoke passed. |
| Installed dry nightly | At02:24:00.988Z: ready128, pending0, failures0, submissions0, queued0; correct December7/8 daily owners. No writes, mail or unrelated nightly jobs. The128-reference limit means this is not a claim that the entire4,334-entry catalog was reconciled. |
| One real ops email | Notification `4a9d67de-0b5c-4be1-97ea-52b875cccda6`; email1, SMS0. Actual SES Delivery02:12:52.314Z matched the accepted message. This proves recipient mail-server acceptance, not inbox placement. No second email was sent. |
| One real background generation | New public97-second BeatSaver song5651e had no default chart or exact queue entry and returned404 before submission. Exactly one submission used default seed42 and analysisnull, charged the existing nightly counter and entered at priority0. Job `4cb844bd-c318-44a2-ac8c-3113eb8e0048` leased02:55:26Z and completed02:59:27Z, attempts1. |
| Package readback | Expected chart `aaf55240adbe7ce0fffedea9c589b006a724e1a4cd6a316430d403063247fe54`. Actual stored gzip SHA `beed748768383a7fa57957f38b1466c539b5c7099dfe30f490c9be3c0d3456fb`,214785 stored bytes. Public lookup200/cachehit and package200 returned3,131,749 decoded bytes and five packages, byte-identical to stored decoded contents. |
| Normal shutdown | Successful worker `i-08f94db1d8025c2b3` had actual user data matching template64/MIN0/IDLE10. It was running03:09:03Z, shutting down03:10:04Z and terminated03:16:05.654Z. No manual stop or termination was sent to this worker. |
| Existing product | Unchanged daily guard passed before deployment, after the final API change and again after the real package completed: all eight current/next daily metadata and package reads passed. Independent anonymous four-daily reads and SHA headers passed; protected me/data/recordings401 and OPTIONS204 remained correct. |

No cache was deleted to manufacture a miss. Every latest stored catalog reference already had its default chart, so the one proof used a genuinely new public song.

## Two rollout problems and the decisions

**Missing cached song information was not evidence that a song was unavailable.** The first dry run falsely rejected eight ready daily songs because optional cached information was absent. The approved repair uses the existing provider read-only when cached availability is unknown. Explicit unavailable, NSFW, takedown and unresolved replies still deny. The repaired installed dry run passed.

**An old cache label did not identify a compatible old library.** The working API and prior worker both used converterc18 behind the retained legacy105 cache label. My attempt to enforce that literal old source hash packaged historical converterc3aa161. That library lacked two annotation exports statically required by the selected service. A real offline worker build reproduced the missing exports; no unavailable live stack trace is claimed. The first instance never claimed a job.

C4 explicitly approved restoring the exact known-good worker archiveec4e, retaining template64/MIN0 and replacing only the broken instance for the SAME queued job. Broken instance `i-0f15289011bf8627b` was verified terminated before its replacement launched. Its termination waiter initially expired; actual termination was subsequently verified. This intentional termination is not presented as normal idle shutdown. There was no second job submission, third instance, extra email or IAM/security-group expansion. The replacement completed the job and terminated normally.

We kept the working API cache identity rather than invalidate existing daily downloads or introduce a compatibility fork. Past cached packages were not deleted or audited.

## Small follow-up

`aerobeat-web-assembly-0gsxi` — **Keep API and worker converter releases compatible.** Make the normal publishing path keep the library interface and stated cache identity aligned together. A cache-version migration needs its own readiness and compute plan; do not independently downgrade a library just to match an old label. Choose a small publishing change, not a new provenance service. This does not block the installed release.

## Installed references and source

| Component | Actual reference |
|---|---|
| API | SHA `UQfNChpWRD2V9DLZufo5Sh61ZHxYOy6NFvZR8Ur1SJg=`; revision `f54ab964-1960-4bd0-b069-e1c5f351c8a3` |
| Private SES receiver | SHA `704oMzo6jaRNx84eeK6bI85C7OaKQmB9yHEuampNIGE=`; revision `3e341ccb-5fdd-4265-80a7-813a6a2fc44f` |
| Worker source archive | Restored exact known-good SHA256 `ec4e6645c9b5efdb0fb0efa0f7821ed44a0f7a0510af2c392e90598ba2bc6ba9`; actual converterc18 matches the API dependency. Legacy label105 is not claimed as its literal source hash. Rejected c3 archivec246 is not published. |
| Generator fingerprint | `ae4c76432d1613a7e10a671be4e0b86adb64601d709f2530dc08e704cb732080` |
| Converter fingerprint | `86f9637c94eaa435453a78941e0a882fa2bef1965c3816834c694491e9005ca4` |
| SES accepted and delivered message | `010001a2536cd677-87eb51ac-f2cd-4b5e-bbb8-73c478414e3e-000000` |

API source: approved opscef69262 became service9200f22 on the completed37f60a6 daily/guest lineage. Vendor nightly commits through5cfd9017 became pairede2f9e44; availability repair1b83a630 became paireda6cfeca. Unrelated7e83/main/Kai were excluded from the API intake. Cognitoaa5f21 and Stripe64852a pins remain unchanged. Final API/SES artifacts retain their actual build references; later plan-only commits do not imply a rebuild. Both source review refs are pushed.

## Evidence, acceptance ownership and landing

The sole nightly native acceptance matrix belongs to bsgen `session-6364dc40-67fe-4170-9abf-f676429d7b6c`, rows `nightly-default-readiness-installed`, `nightly-priorityzero-package-installed` and `nightly-internal-ops-alert-installed`. Backend2 supplied actual installed evidence and normal-shutdown results, not a duplicate matrix. Mail evidence retains its actual unchanged receiver/source build. Backend2's21 historical API/recording/Kai rows retain their own evidence; only the freshly revalidated daily row is current on UQfN. No new full A16, recording, Guest cold or client/VR proof is implied.

Private results and rollbacks remain under paired AWS `.tmp/nightly-release/`: `dry-nightly-corrected.json`, `ops-alert-result.json`, `priority-zero-{submission,replacement-launch,status,result}.json`, `worker-idle-observations.json`, `installed-http-result.json` and the saved ZIP/configuration snapshots. These are operational records, not committed secrets. All relevant background jobs are collected. The hourly timer is disarmed and shutdown waits are canceled.

Reusable lesson `mem_20261208T025817Z_63862cc7` is saved. Memory rebuild confirmed `semantic_backend: local-vector`,1,639 indexed records and zero pending. Deployment Beadyco6f is complete; follow-up0gsxi remains open for later triage. C4 receives the final source references and installed results. Owning operator instructions remain in `aerobeat-vendor-aws/ops/NIGHTLY-BACKFILL-RUNBOOK.md`.

## Rollback retained

Original API2YE2/c790 and SESZUm+/31f7 ZIPs, template63 and worker archiveec4e remain private. Initial nightly API LDNF/386d ZIP is also retained. Read the actual current revision before a mutation. The launcher selects `$Latest`, so restoring only the template default is insufficient: restore the old template data as the latest version too. Restore original settings/configuration only for an observed regression; never flush queues. No existing public API/auth/recording regression remains.
