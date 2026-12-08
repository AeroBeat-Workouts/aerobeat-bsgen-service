# Deploy bounded nightly backfill and internal alerts

Status: ACTIVE, December 7, 21:56 ET. API, dry readiness and the single delivered email pass. The same real low-priority job is running on its authorized replacement; normal worker shutdown and final landing remain.

Owner: Backend2 `session-e5a42381-4b4d-4ec5-acb8-1ba73ec55cdb`, reporting to C4 `pico/session-43415b9f-d800-4133-977e-393b093a76a8`.
Deployment Bead: `aerobeat-web-assembly-yco6f`. Source owner: bsgen6364, implementation Bead `2yuve`.
`ui_fidelity: not_applicable`: this is private API and worker work, not a visual change.

## Approved outcome

C4 approved deployment at20:48, then the observed availability repair at21:19. Use the existing scheduled nightly job, API, private SES receipt receiver and EC2 worker. Keep the worker's ten-minute idle shutdown and priority-one athlete ordering. Allow priority-zero background work, with the existing bounded nightly controller and a240-second Lambda timeout.

Enable only `notify.opsNightly.email.enabled=true`, with its fixed support recipient. Global email and SMS stay off. Existing DMCA email was already on and must remain unchanged. Never deliver the old notification queue as a test. No new provider, public sender endpoint, database, worker service, Spark worker or broad writing nightly test is authorized.

## Progress and actual results

1. **DONE — rollback and preflight.** Downloaded and hash-verified the actual previous API and SES ZIPs. Saved launch template63, its user data and the previous worker-code archive privately. No worker or queued/leased job was active before this proof.
2. **DONE — selected source and builds.** Service9200f22 contains only approved ops commitcef69262 on the completed37f60a6 daily/guest lineage. Vendor nightly prerequisites through5cfd9017 became pairede2f9e44. The observed availability repair1b83a630 became paireda6cfeca. Excluded7e83, unrelated main and Kai. Existing Cognitoaa5f21/Stripe64852a pins remain. Initial notify20/recording11 checks pass. Final AWS suite217/217 and actual692-input Node22 API build/import smoke pass. Same paired service is bundled into the private SES receiver.
3. **DONE — installed runtime.** API and SES code, launch template64, minimum priority0, API timeout240 and the three matching worker identity settings are installed. Other Lambda configuration is unchanged. The initial c3 worker archive was incompatible; the exact known-good ec4e archive is restored under C4's explicit replacement approval (details below). The existing API role already permits the atomic DynamoDB counter and existing EC2 launcher; no IAM expansion was needed.
4. **DONE — actual dry nightly.** The first dry invocation exposed a real composition bug: optional cached song information was absent, so all eight ready daily songs were falsely marked unavailable. Fresh existing provider lookup confirmed availability. The approved repair checks the existing provider read-only when cached availability is unknown; explicit unavailable/NSFW/takedown/unknown replies still deny. Actual repaired Lambda invocation at02:24:00.988Z returned ready128, pending0, failureCount0, submitted0 and queued0, with correct December7/8 daily owners. The bounded catalog sweep intentionally remains incomplete; this is not a claim that all4,334 catalog entries were scanned or reconciled. Dry mode did not run unrelated nightly jobs or send mail.
5. **DONE — one real ops email.** Enabled only the ops flag through the existing admin settings PUT with a reason, and compared all other API settings unchanged. Selected only the new notification's actual email row through the existing store/provider. Emailed1, SMS0; no old queue flush. Private SES Delivery matched the accepted message ID. This proves recipient mail-server acceptance, not inbox placement. **Do not resend this proof.**
6. **DONE — one real priority-zero default package.** Every latest stored catalog reference already had its default chart, so no cache was deleted to fake a miss. Read-only selection found a genuine new public97-second BeatSaver song5651e, available/non-NSFW, no takedown, no default record or exact queue key, and actual lookup/package404. Submitted default seed42/analysisnull exactly once at02:26:27Z, charged the existing nightly admission counter and used the existing launcher. Job `4cb844bd-c318-44a2-ac8c-3113eb8e0048` remains the ONLY submission. First worker `i-0f15289011bf8627b` reached systemd startup but could not link the bad library; it claimed nothing and is now terminated. C4 approved one replacement, `i-08f94db1d8025c2b3`, on the restored known-good archive. The original25-minute observer expired during this repair; its read-only continuationbash326 passed. Actual queued→leased02:55:26Z→done02:59:27Z, attempts1. Default seed42 and analysisnull are unchanged. Exact expected chartaaf55240 and stored gzip SHAbeed7487 match; public lookup200/cachehit and package200/3,131,749 decoded bytes/five packages are byte-identical to stored decoded contents. Observerbash322 now watches only the replacement's normal idle shutdown. No third instance or second submission is needed.
7. **DONE checks / PENDING landing.** Unchanged daily guard passed before each deployment and after the final deployment: all eight current/next daily metadata and package reads passed. Separate anonymous four-daily reads passed with matching SHA headers; me/data/recordings401 and OPTIONS204 remain correct. Await the package result and normal idle termination, then close/push the deployment Bead, push source/docs, write reusable memory, rebuild its local vectors and report C4.

## Installed references

| Component | Actual reference |
|---|---|
| Final API | SHA `UQfNChpWRD2V9DLZufo5Sh61ZHxYOy6NFvZR8Ur1SJg=`; revision `f54ab964-1960-4bd0-b069-e1c5f351c8a3` |
| Private SES receiver | SHA `704oMzo6jaRNx84eeK6bI85C7OaKQmB9yHEuampNIGE=`; revision `3e341ccb-5fdd-4265-80a7-813a6a2fc44f` |
| Generator fingerprint | `ae4c76432d1613a7e10a671be4e0b86adb64601d709f2530dc08e704cb732080` |
| Converter fingerprint | `86f9637c94eaa435453a78941e0a882fa2bef1965c3816834c694491e9005ca4` |
| Worker converter source | Restored known-good converterc18, matching the actual API dependency; existing cache label105 is retained, not claimed as its literal source hash |
| Worker archive | Restored exact known-good SHA256 `ec4e6645c9b5efdb0fb0efa0f7821ed44a0f7a0510af2c392e90598ba2bc6ba9` under C4's21:42 GO; bad c3 archivec246 is no longer published |
| Authorized replacement | Original `i-0f15289011bf8627b` is verified terminated. Replacement `i-08f94db1d8025c2b3` launched02:50:58Z for the same original queue job, template64/MIN0. No second submission. |
| One email notification | `4a9d67de-0b5c-4be1-97ea-52b875cccda6` |
| Accepted and delivered SES message | `010001a2536cd677-87eb51ac-f2cd-4b5e-bbb8-73c478414e3e-000000`; Delivery `2026-12-08T02:12:52.314Z` |

## Evidence and ownership

The sole nightly native acceptance matrix belongs to bsgen `session-6364dc40-67fe-4170-9abf-f676429d7b6c`: `nightly-default-readiness-installed`, `nightly-priorityzero-package-installed`, `nightly-internal-ops-alert-installed`. Backend2 supplies actual evidence, not a duplicate matrix. Mail evidence retains its actual receiver/source build; later API-only fixes are not a reason to send a second email. Backend2's21 historical API/recording/Kai rows retain their own evidence; only the freshly revalidated daily row is current on UQfN.

Private raw results and rollback files are under paired AWS `.tmp/nightly-release/`: `dry-nightly-corrected.json`, `ops-alert-result.json`, `priority-zero-{submission,launch,status,result}.json`, `worker-idle-observations.json`, `installed-http-result.json` and saved function/configuration/ZIP snapshots. Some result files are pending until the running jobs finish. Never commit or print secret-bearing snapshots. Owning operator instructions remain in `aerobeat-vendor-aws/ops/NIGHTLY-BACKFILL-RUNBOOK.md`.

## Decision and follow-up

The existing API and known-good worker both use converterc18 behind the retained legacy cache label105. My attempt to make that label literally match an old source hash chose historical converterc3aa161. That was a mistake: this old library lacks two musical-annotation exports statically required by the selected service, so the staged worker cannot link, even for default requests. A real offline worker build reproduced both missing exports before queue claim; no live stack trace is claimed. The first instance never claimed a job. At21:42 C4 explicitly approved restoring the exact known-good archiveec4e, retaining template64/MIN0 and replacing only the broken instance for the SAME queued job. No resubmission or second email. Broken instance termination began02:43:55Z; its180-second AWS waiter expired while it was still shutting down. Continue this authorized replacement, not the bad c3 package. The API/dry repair remains live. Past cached packages were not deleted or audited.

Non-blocking follow-up `aerobeat-web-assembly-0gsxi`: make the normal worker publishing command preserve its intended converter source/version together. This prevents a later routine publish from reintroducing the observed mismatch. Choose a small publishing fix, not a new provenance service. Assess old package contents only if a real playback defect appears.

## Rollback

Original API2YE2/c790 and SESZUm+/31f7 ZIPs, template63 and worker-code SHAec4e6645 remain private. Initial nightly API LDNF/386d ZIP is also retained. Read the actual current revision before any mutation. The launcher selects `$Latest`, so restoring only the template default is insufficient: restore the old template data as the latest version as well. Restore the previous source object and original settings/configuration only as required by an observed regression; never flush queues. No existing public API/auth/recording regression was observed.
