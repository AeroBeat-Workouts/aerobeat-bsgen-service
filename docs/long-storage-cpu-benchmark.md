# Long private recording storage and CPU benchmark

## Scope

This is a local source-boundary benchmark, not a cloud-cost quote, production S3 performance test or form-accuracy study. Assembly Bead: `aerobeat-web-assembly-7qhs6.4`. Parent released the frozen tuple after the actual small split-job S3 smoke passed. No paid resource, cloud account, GPU, fleet machine, new model or download is used.

The private1800.066667s,742910648-byte MP4 repeats the one explicitly approved13.8s client CV test clip. It is not a real30-minute workout. In the two-view run both declared camera views receive exactly the same approved bytes; this is **not independent two-camera evidence**. Dense100ms controller hits are synthetic stress inputs, not captured athlete hit events. They are posted through the normal HTTP controller end request. The continuous replay finalizes with pauses:[] and actual start/end metadata.

## Frozen product and harness

- Service executable source: `09a8f0300813343dbbcf40c629560925dfc253c3`, from `.backend2-adaptive-events`. Observed HEAD also includes documentation-only descendantb53af69; the runner checks src/scripts have no differences from the frozen pin.
- Vendor product/harness base: `842f91160342a1ce7149ad42b61a403eac7fc076`, containing product7c85 and the verified small harness.
- Local-test-only harness knobs: vendor commit `2efe3cfbe4b4b437de12467b87ba440f870b706a`, modifying only the explicitly released `ops/recording-worker/test-storage-cli.mjs`. Original small-smoke assertions and defaults remain in its nonbenchmark branch.
- Immutable actual image: `sha256:4a69974fcac6798031f10f6a6bcb47bdfd900d97c25a09e2d2bc71909126c791`. Empty ENTRYPOINT; default CMD is Node's private recording CLI. No rebuild or tag substitution.
- Actual model remains the official pinned lite task SHA59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a, inside the image.

## Actual flow and resource accounting

The existing vendor harness runs its real HTTP handler, recording domain, private S3 snapshot/media adapters, actual presigned binary uploads and separate container jobs. No alternate analyzer, copied harness, internal event injection or source substitutions are used.

Each case creates one session, one player and either one front camera or front+side cameras. It uploads approximately one-second-equivalent **equal-byte partitions**, not encoder keyframe boundaries. Ordered byte assembly reconstructs the original continuous container. Every view is finalized by a nonmodel `kind:finalize` container. Byte-identical playback succeeds before any model admission. Then each admitted `kind:analyze` model job runs sequentially against the assembled private video. Playback is checked again, followed by deletion, prior-URL404 checks and cleanup. Synthetic zero-billed-wall reports release the existing admission slot; this is not actual billing or proof of a real$10 cloud guard.

Local explicit settings are4GiB aggregate session bytes,8MiB per chunk,8192 chunks per view. Product defaults are not changed. For1800.067s, the planned partition count is1801; the final JSON reports actual part count/size. The same byte buffer is used for each declared view, not separate recorded cameras.

Nonmodel finalization uses1CPU/2GiB; model analysis uses2CPU/4GiB. Docker memory-swap equals its memory cap, preventing extra swap allowance. A writable private host-backed scratch mount is used for each CLI; the root stays read-only. This avoids the earlier512MiB tmpfs being too small for a742MB video. Per-job scratch is removed after exit. The outer timeout is3600000ms, yielding the shipped3595s inner model budget. Analysis sampling and thresholds are not patched.

`measure-recording-cli.py` passes manifest stdin and CLI stdout/stderr through unchanged. It records actual wall/CPU for the one-shot Node CLI plus descendants, Linux RUSAGE_CHILDREN `ru_maxrss` inKiB (maximum child high-water RSS, **not simultaneous process sum**), and actual cgroup `memory.peak` bytes. Host harness also records Docker invocation wall and total pipeline wall including upload, assembly, model, playback and deletion. Wrapper/process/container/cgroup scopes differ; they are not interchangeable.

The image is cached and the host cache is not flushed. These runs do not measure image pull, network cold start, queue delay or cloud provider billing. A long model job may finish after the5-minute staging PUT capability TTL; cleanup's scheduling hint may then correctly be absent. Only a returned hint is validated, not an invented future schedule.

## Emulator and command

The owned cached Adobe S3Mock runs on127.0.0.1:19192 mapped to its **primary9191** connector. Its settings are SERVER_SSL_ENABLED=false, SERVER_TOMCAT_THREADS_MAX=1 and SERVER_TOMCAT_THREADS_MIN_SPARE=1. The secondary9090 connector is not used. This single-worker fixture fixes the emulator's conditional-write atomicity for actual concurrent clients; it is not representative production S3 storage throughput.

Run the checked-in command from the pose-fixture root:

```sh
bash scripts/run-long-storage-benchmark.sh
```

That script contains the exact pinned Docker/emulator and harness commands, starts one owned emulator, invokes one-view then two-view cases sequentially, and stops only its emulator via a trap. Parent authorized this particular long run; do not casually rerun it as a unit test. One managed harness job owns both cases. Media, logs, DTOs and resource JSON stay ignored under `.tmp/long-storage`.

## Results

Recovery execution in progress. Initial actual finalization passed at19.554s container wall (19.302s CLI+children),1CPU/2GiB,129884KiB maximum-child RSS and854892544-byte cgroup peak. Its model CLI completed exit0 after520.929s, but a host cleanup permission error on UID10001-owned cache descendants threw before the callback returned. Admission honestly marked that callback held. No whole-coverage DTO survived the final cleanup, so that attempt does **not** establish full coverage. Its resources remain in `.tmp/long-storage`, including model maximum-child RSS517192KiB and806055936-byte cgroup peak.

Harness fix1b072a2 treats host cache cleanup as nonfatal and checkpoints real per-view DTOs before later assertions. It does not alter the model, product sources or image. Recovery uses one managed job, with the exact same profiles and synthetic load:

```sh
bash scripts/run-long-storage-benchmark.sh "$PWD/.tmp/long-storage-recovery1"
```

The failed earlier job and emulator finished before recovery began. This recovery is a necessary repeat after lost acceptance evidence, not an independent athlete sample.

Recovery captured actual one-view full logical coverage:18001/18001 target samples,3601 baseline and18001 burst (counts overlap),54002 decoded frames,0–1800.000s inferred,maximum gap0.1s. Four metrics and observations are finite; hipDrop stays null without standing reference. Model CPU loop502.806s, container506.081s; CLI505.761s,CPU644.292+19.410s,maximum-child RSS514936KiB,cgroup peak1001218048bytes. Finalize container18.870s/CLI18.629s,CPU7.716+1.769s,RSS135400KiB,cgroup867221504bytes. Combined phase container wall524.951s (not total storage-pipeline wall).

A second benchmark-only assertion was incorrect: `truncated:false` was expected even though actual raw video probe reports1800.167s while the authoritative logical input is1800.067s. The model correctly stops after the logical endpoint, reports `partial/analysis_end_limit`, and decodes a boundary-check frame at1800.133s. It inferred all18001 scheduled targets through1800.000s. This is **not** a prefix/sample/wall-cap failure or full raw-tail analysis. Fixb83e791 accepts this only with full logical endpoint coverage and correct end-limit metadata; original small-smoke assertions are unchanged.

Private actual DTO: `.tmp/long-storage-recovery1/1-view.json.view-0.partial.json`. The assertion occurred before post-model playback/revocation checks; pre-model identical playback and final deletion ran, but a completed one-view total pipeline wall was not recorded. Do not label this a complete one-view harness pass. Parent was notified. To avoid a third expensive one-view repeat, the remaining two-view complete flow runs separately with both models sequential:

```sh
bash scripts/run-long-storage-benchmark.sh "$PWD/.tmp/long-storage-two-view" 2
```

No product/source/image change was made for either harness correction. Two-view full storage-pipeline numbers remain pending actual collection.
