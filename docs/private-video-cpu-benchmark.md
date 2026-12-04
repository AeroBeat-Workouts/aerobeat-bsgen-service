# Private recording CPU benchmark

## Scope and ownership

Backend Lead2 requested this source-only check for runtime owner6364 before any paid launch. Assembly Bead: `aerobeat-web-assembly-7qhs6.2`, under7qhs6. The existing recording processor plan is `.backend2-integration/.plans/2026-12-03-recording-processor.md`. This does not block API source handoff or authorize AWS, paid compute, GPU, footage publication or training.

Use only the explicitly approved project CV clip described in `workout-video-analysis.md`. The13.8-second silent local copy contains all original video frames with audio removed. The long file repeats those same bytes/movements; it is **not a30-minute athlete recording**, does not establish representative real-workout accuracy, and has artificial loop seams.

## Method

The immutable image is `sha256:617fc5e1f82d98c41a4fdf306e641e7ca8e8af48d45f6fdef73ce0a5c955094f`, requested as service9f0eb57 by the parent. At measurement time the mutable `aerobeat-recording-worker:integrated-cli` tag had already changed to another image, so commands use the immutable ID. Docker reports401249641 image bytes; this is not a fresh download or compressed transfer measurement.

Two successful benchmark containers run sequentially. Each has a2-CPU quota,4GiB memory cap with swap disabled,128MiB temporary filesystem, no network, read-only root and read-only media/script mounts. Environment limits OMP/OpenBLAS to2 threads as in the image. The CPU quota bounds total CPU consumption; native MediaPipe can create more than two threads. Caller UID is used to read private mounts. A failed preliminary invocation could not read the script as image UID10001 and exited before model startup.

Each container starts one Python process. It invokes the **shipped Python analyzer function** with unchanged defaults: first the13.8s baseline, then the repeated30min input. Runtime libraries remain loaded between these calls but each call creates its own model and decoder. This is not Node startup, the storage CLI, S3 download/upload, assembly or API end-to-end timing. Previous work separately exercises that boundary.

“Cold” means first fresh container/process in this pair; “warm” means the subsequent fresh container/process with normal host cache reuse. No host cache was flushed. Neither label claims a cold machine, cold image pull or serverless cold start. Baseline-to-long timings differ in library-cache state and input length and must not be compared as identical jobs.

The script records actual per-call monotonic wall time and user/system CPU time. Linux `ru_maxrss` is the process's cumulative high-water RSS inKiB, not a per-call incremental peak. `memory.peak` is the cgroup's cumulative bytes at read time, including accounted cache/native memory; it is not solely Python heap/RSS. Container total wall time is measured separately by shell seconds.

## Exact reproduction

From this worktree, with the existing approved `.tmp/approved-fixture-silent.mp4`:

```sh
set -euo pipefail
ffmpeg -nostdin -v error -stream_loop -1 -i .tmp/approved-fixture-silent.mp4 \
  -t 1800 -map 0:v:0 -c:v copy -an -map_metadata -1 .tmp/repeated-fixture-30min.mp4
ffprobe -v error -show_entries format=duration,size:stream=codec_type,nb_frames \
  -of json .tmp/repeated-fixture-30min.mp4 > .tmp/benchmark-input.json
IMAGE=sha256:617fc5e1f82d98c41a4fdf306e641e7ca8e8af48d45f6fdef73ce0a5c955094f
for label in cold warm; do
  start=$SECONDS
  docker run --rm --network none --user "$(id -u):$(id -g)" \
    --cpus=2 --memory=4g --memory-swap=4g --pids-limit=256 \
    --read-only --tmpfs /tmp:rw,size=128m \
    --mount "type=bind,src=$PWD/.tmp,dst=/proof,readonly" \
    --mount "type=bind,src=$PWD/scripts/benchmark-private-video.py,dst=/benchmark.py,readonly" \
    --entrypoint /opt/venv/bin/python "$IMAGE" /benchmark.py \
    /proof/approved-fixture-silent.mp4 /proof/repeated-fixture-30min.mp4 "$label" \
    > ".tmp/benchmark-$label.json" 2> ".tmp/benchmark-$label.log"
  printf '%s container wall seconds: %s\n' "$label" "$((SECONDS-start))"
done
```

Private media and numerical DTOs stay in ignored `.tmp`; no footage, model, credential or numerical DTO is committed. Stream-copy produced1800.066667s,54002 video frames,742910648 bytes. Small excess beyond1800s is packet/GOP boundary behavior, not extra athlete footage. Total scratch remains below2GiB.

## Results

Both successful containers completed; no services remain. Each result has four actual observations and finite armBalance, relativeHandActivity, guard and lean metrics. HipDrop remains null without a confirmed standing baseline. Schema1, `modest2d-v1`, MediaPipe0.10.32/OpenCV4.12.0 and the pinned59929e1d… task match the earlier positive proof.

| Actual measurement | First container (“cold”) | Second container (“warm”) |
| --- | ---: | ---: |
| Baseline wall seconds, including first library/model initialization | 3.828 | 3.308 |
| Baseline cumulative peak RSS, KiB | 273992 | 271916 |
| Repeated input wall seconds, model newly initialized, libraries already loaded | 68.798 | 68.464 |
| Repeated input user+system CPU seconds | 93.486 | 92.773 |
| Process cumulative peak RSS after repeated input, KiB | 353876 | 371188 |
| Cgroup `memory.peak`, bytes read inside container | 300986368 | 315924480 |
| Python process wall seconds, both analyses | 72.626 | 71.773 |
| Container wall seconds, shell integer resolution | 73 | 72 |

Baseline coverage was69 samples/414 decoded frames over0–13.6s, no truncation. Both long analyses stopped at the **1800-sample limit**, not the90s wall limit:10795 decoded frames, observed timestamps0–359.8s, `truncated:true`, `stopReason:sample_limit`, `status:partial`. This observes only about20% of the repeated30min file. Four finite aggregates do not imply full-workout coverage. Motion pairs covered1669/1800 samples with confidence0.9544; no multiple-person samples were excluded. Artificial loop seams and duplicated motion limit interpretation.

The measured prefix rate is about5.23–5.26 source-seconds per wall second. Pure linear extrapolation to1800s would be roughly342–344s **if** sample/wall caps were changed and this repeated scene remained representative. That is not an actual full30-minute run, an API result ETA or a cloud-cost quote. Existing CLI exposes no cap override, and product defaults were not changed or bypassed. Runtime owner must first choose a full-workout sampling policy and account for storage/assembly, process startup, real motion/codec variability and queueing. The current shipped analyzer cannot promise whole30-minute feedback.

Actual private artifacts: `.tmp/benchmark-cold.json`, `.tmp/benchmark-warm.json`, matching stderr logs and `.tmp/benchmark-input.json`. DTOs include actual joint visibility, aggregate confidence and observation intervals. Linux RSS and cgroup peaks are different accounting measures, not interchangeable. No optional extended run was needed to establish the cap gap. Two successful benchmark processes consumed under200 user+system CPU seconds in total; the permission-failed preflight did no inference. Scratch video is about709MiB plus the original5.5MiB silent copy and small JSON/logs, below2GiB. There were no model/package downloads, network calls, paid resources or persistent services.
