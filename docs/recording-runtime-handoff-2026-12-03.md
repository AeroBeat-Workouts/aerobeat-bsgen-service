# Recording runtime handoff — measured local build

## Decision

The backend source assignment is complete. The native tracker in Lead2 session e5a42381 records9/9 verified across its required evidence levels. These new recording results are **local-built**, not deployed recording or AWS invoice acceptance. Runtime6364 owns deployment, actual billing, global-one scheduling, no-idle lifecycle and the approved60-minute cloud cost run. Coordinator43415 released the restart hold at23:52 ET.

## Frozen tuple

- Service product: `09a8f0300813343dbbcf40c629560925dfc253c3`; integrated as `7901724` in review/backend2-integrated. Parent actual check458/458 plus11/11 passed, including real HTTP/person CPU. Later parent commits change documentation only.
- Exact client API snapshot: `82decef60ccf94cc70e039d58191f2ba3c4d28f1`, detached at `/home/derrick/.dsh/projects/aerobeat/.backend2-client-api-82decef`. AEA owns browser pairing, not this Lead.
- Vendor CLI/Docker product: `7c85f646dfa298517eae0e7ac0cb8ecbd234fde9`. Original final small harness/docs: `842f91160342a1ce7149ad42b61a403eac7fc076`. Current benchmark-only harness: `b83e791e7617deafdb6a2e14d9873802306233ec`, pushed review/backend2-vendor-integrated; normal135 and focused12 CLI cases passed before test-only benchmark changes.
- Image tag: `aerobeat-recording-worker:integrated-cli`; exact ID `sha256:4a69974fcac6798031f10f6a6bcb47bdfd900d97c25a09e2d2bc71909126c791`. Linux/amd64, UID10001, no ENTRYPOINT, CMD `node /app/aerobeat-vendor-aws/src/recording-worker.js`. Actual default stdin and Batch Command override passed. No rebuild is needed for benchmark harness edits.
- Metric `modest2d-v2`; pose model SHA256 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`.

## Actual thirty-minute results

Each declared view reuses the same approved repeated clip:742910648 bytes, logical1800.067s. Dense100ms controller events are synthetic stress, not physical scoring or independent-camera/form-accuracy evidence.

| Case/phase | Container wall s | Child CPU user+system s | Maximum child RSS KiB | Actual cgroup peak bytes |
|---|---:|---:|---:|---:|
| One view finalize,1CPU/2GiB |18.870|7.716+1.769|135400|867221504|
| One view analyze,2CPU/4GiB |506.081|644.292+19.410|514936|1001218048|
| Two views front finalize,1CPU/2GiB |12.875|5.728+1.625|131744|864538624|
| Two views side finalize,1CPU/2GiB |57.866|12.739+2.084|137772|865320960|
| Two views front analyze,2CPU/4GiB |530.741|661.571+19.780|515000|1210802176|
| Two views side analyze,2CPU/4GiB |495.211|632.150+19.378|515956|1255477248|

RSS is Linux RUSAGE_CHILDREN maximum child high-water, **not** simultaneous process sum. Cgroup peak separately includes accounted cache and the wrapper. CLI resource walls exclude Docker startup; container walls include it. No host cache flush or AWS cold-start claim.

- Complete two-view pipeline:1227.976s (20m27.976s),3602 presigned PUT chunks; finalization sum70.741s, sequential model sum1025.952s; phase sum1096.693s. Cleanup container4.817s. Remaining pipeline time includes ingest/playback/orchestration, not model billing.
- Per view1801 equal-byte partitions, maximum412499 bytes, approximately one-second-equivalent partitions, not time-aligned media segments. Aggregate1485821296 bytes.
- All three qualified model DTOs:18001 unique samples,3601 baseline and18001 burst contributions with overlap,54002 decoded,0–1800.000s, maximum gap0.1s,4 finite observations. No sample/wall/prefix resource cap.
- Actual raw probe1800.167s exceeds logical1800.067s by100ms. Correct result is `partial/analysis_end_limit`, truncated=true, decoderEOF=false; last decoded boundary1800.133s. Full logical target grid is covered. Never relabel it raw EOF.
- Complete two-view flow passed pre/post-model byte-identical playback, deletion/revoked GET404 and cleanup. Cleanup hint correctly absent after signed-PUT expiry.
- One-view model and phase resources are genuine; its final post-model playback assertion was not reached because a new benchmark-only raw-EOF assertion was wrong. Pre-model playback and final deletion ran. Do not claim a complete one-view pipeline elapsed value. Complete two-view flow covers the normal post-model path; no third one-view inference was commissioned.
- First discarded one-view attempt completed its model but host cache cleanup lost DTO collection. Fix1b072a2 records owned scratch EACCES without converting success into false Submit failure; actual recovery captured DTO and verified this path. Bug wzi1e is closed. Fixb83e791 accepts only full logical-end coverage, not resource truncation. Product/image and original small assertions stayed unchanged.

## Evidence and driver

- Full paired JSON: `/home/derrick/.dsh/projects/aerobeat/.backend2-pose-fixture/.tmp/long-storage-two-view/2-view.json`; phase measurements are embedded and also under2-view-scratch/measurements. Parent read the actual JSON after restart.
- One-view DTO: `/home/derrick/.dsh/projects/aerobeat/.backend2-pose-fixture/.tmp/long-storage-recovery1/1-view.json.view-0.partial.json`; measurement job0/job1 JSON under1-view-scratch/measurements.
- Existing driver: `/home/derrick/.dsh/projects/aerobeat/.backend2-vendor-integrated/ops/recording-worker/test-storage-cli.mjs`; wrapper/runner in `.backend2-pose-fixture/scripts`. This is a LOCAL Docker driver, not an AWS billing harness. Reuse its real API/chunk/DTO checks, but replace trusted provider submission/wait/billing integration for the cloud run. **Never reuse synthetic0/1000s settlements as provider billing.** The benchmark-only driver is released to6364; no worker remains editing it.
- Actual paused-yet-playable TCP HTTP bodies: `/home/derrick/.dsh/projects/aerobeat/.backend2-integration/.tmp/monthly-paused-http-proof.json`, adjacent reproducer reuses the existing HTTP fixture. Real admission module with explicitly synthetic trusted budget exhaustion; combined player/front create/start exact warning, ledger unchanged by preview, finalize200, monthly refusal/model Submit0, recording GET200, byte-identical playback200. No model/AWS. Generated media removed; saved loopback URL is dead.
- S3Mock must use PRIMARY9191, SSLfalse, Tomcat max/min-spare workers1. This fixture serialization is disclosed and is NOT production throughput proof. Earlier secondary9090 atomicity claim was retracted. Separate actual AWS conditional primitive proof8409d13 passed10 concurrent races with200/409/412 and10 owned-object cleanup checks; not deployed monthly-budget proof.

## Capacity, timeouts and billing

Settings.all() returns a FLAT map: `recordings.maxSessionBytes=4294967296`, `recordings.maxChunkBytes=8388608`, `recordings.maxChunks=8192`, `recordings.maxDurationMs=3600000`. Bytes are aggregate; chunks are per view. Command.limits fields are unprefixed. Container4g does not set byte allowance. Actual paired JSON confirms these caps.

Measured local maxima: finalize57.866s, model530.741s for30min. Actual analyze operator timeout3600000ms yielded Python3595s wall budget,36001 sample cap and1000000 decoded cap. These are configured bounds, not measured60min completion. Keep analyze3600s for the first60min cloud measurement; finalize600s is a conservative proposal, not a proven AWS ceiling.

At Runtime's trusted28 microUSD/billed-second rate, an **example**4800s billed-wall reservation is134400 microUSD ($0.1344) per model, or$0.2688 for two sequential models. It allows3600s run plus1200s startup/stopping allowance. This is NOT a measured or automatically enforced AWS bound: Batch RUNNING timeout alone does not bound STARTING/image pull. Runtime must enforce a compatible end-to-end deadline including termination margin, or choose a larger supported bound before Submit. Only trusted provider billed-wall reports settle; never Python CPU/loop time. Finalization/storage/playback are outside the model-only$10 allowance.

## Strict stdin and sixty-minute stress reuse

```json
{"schemaVersion":1,"kind":"finalize","athleteId":"ID","sessionId":"ID","deviceId":"ID"}
{"schemaVersion":1,"kind":"analyze","athleteId":"ID","sessionId":"ID","deviceId":"ID"}
{"schemaVersion":1,"kind":"cleanup","athleteId":"ID"}
```

No URLs, paths, hits, pauses, clock, cutoff, resources, price or timeout fields. Missing kind defaults finalize; cleanup rejects session/device. IDs bounded256 characters, input64KiB, unknown fields rejected. BUCKET required; region/state prefix trusted configuration. Analyze-only `AEROBEAT_RECORDING_ANALYSIS_TIMEOUT_MS` is a canonical positive integer1..2147483647. Finalize/cleanup ignore invalid model/analysis timeout settings. Output only processed/cleaned boolean and optional positive safe nextCleanupAtMs; generic stderr/exit1 on failure.

Reuse the retained approved input `.backend2-pose-fixture/.tmp/repeated-fixture-30min.mp4`; loop/stream-copy it locally to a nominal3600s stress clip, then probe actual duration/bytes. No new media download or publication. Reusing it for two views is stress only. Approximately1.486GB/view and2.972GB aggregate fit4GiB, but use ACTUAL bytes. The existing local driver derives logical duration from ffprobe: a muxed nominal3600s file may exceed3600000ms slightly. The cloud driver must clamp controller logical end/hit events to3600000 while preserving honest raw manifest/probe duration, which may extend at most15s. Do not trim raw playback or raise product limits. Root's normal client stop remains59:30. This trusted operator stress setup is not a new client override.
