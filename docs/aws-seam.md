# The AWS seam

This document is for whoever builds `aerobeat-vendor-aws`. It states what the seam
requires, why each piece exists, and the failure modes the implementation must handle.
Nothing here provisions anything.

## The rule

The service imports no AWS SDK. It talks only to five interfaces in `src/seams/`. An
AWS adapter supplies them. The local implementations in `src/local/` are the same
contract, executable, and `npm run check` asserts both satisfy it.

Two things follow:

- The AWS adapter is testable against the local contract before any AWS account exists.
- A seam that starts to look like thin AWS types means the projection is wrong. No seam
  takes an ARN, a region, or a partition key.

## The five seams

| Seam | Product need | AWS shape that fits | Watch out for |
| --- | --- | --- | --- |
| `BlobStore` | Content-addressed package storage | S3 + CloudFront | Conditional writes; a package key must be immutable once written |
| `CatalogStore` | Durable index of generated charts | DynamoDB | Key design below; eventual reads must not turn a miss into a duplicate run |
| `QueueStore` | Durable leased work queue | SQS + DynamoDB lease table | SQS alone cannot fence; see below |
| `ComputeRunner` | Run bsgen on a GPU | Batch on GPU instances, or an ECS service | Capacity classification, not retry-forever |
| `Provider` | Fetch metadata and audio | Plain HTTP, no AWS | Audio is transient |

## Cache identity drives the key design

```
BsIntermediateKey = (provider, mapId, generatorFingerprint, inputDigest)
ChartKey          = (BsIntermediateKey, converterFingerprint)
```

In DynamoDB the natural shape is a single table with `ChartKey` as the partition key,
plus a GSI on `(provider, mapId)` for listing every version of one map, and a GSI on
`intermediateKey` for finding converter variants of one generation run.

`inputDigest` being in the key is what makes a mapper's re-upload a clean miss instead
of a silent stale serve. It also means the archive digest must be computed before the
cache lookup — that is deliberate, and it is why `Provider.resolve` returns the digest.

## The queue is the hard part

A naive SQS implementation loses the fence. SQS gives you at-least-once delivery and a
visibility timeout, but it cannot tell you whether the message you are holding is still
*yours*. Generation takes minutes, so a worker that stalls past its visibility timeout
can resume and publish while another worker is mid-run on the same map.

The requirement: `complete()` and `fail()` must reject a stale lease. The local
implementation does this by comparing a random `leaseId` recorded on the item. On AWS,
keep the lease record in DynamoDB with a conditional write:

```
UpdateItem(Key = { id },
  ConditionExpression = "leaseId = :mine",
  UpdateExpression = "SET state = :done, leaseId = NULL")
```

SQS carries the work id; DynamoDB holds the authority. The message is a pointer, not the
lock.

**Heartbeat.** Long runs must extend their lease. A worker that does not heartbeat should
lose the item and have it reclaimed — which is the right behaviour, because a silently
stuck worker is worse than a slow one.

## Cost shape follows from transience

The service stores a charts-only zip (about 27–60 KB per map) plus the audio manifest;
the song is dropped after the gate passes. So:

- S3 holds charts only. A 23,561-map corpus is about 1.5 GB per version tier.
- CDN egress is chart-sized. The client fetches audio from the provider itself.
- Audio may sit in S3 for at most 24 hours: retry headroom for crashed jobs, and the
  YouTube server-side fallback where the service sends audio once. Use a 1-day
  lifecycle rule. A rule measured in days means the design has drifted.

## Decisions taken (Derrick, 2026-11-29)

- **Region:** us-east-1. **Instance:** g6.xlarge (L4, 24 GB). New accounts start with
  a 0 vCPU quota for "Running On-Demand G and VT instances"; request 8 vCPUs.
- **Versions:** legacy, stable, preview. Backfill stable only. Implemented.
- **Audio retention:** 24 hours maximum.
- **Takedown:** admin API plus tombstone. Implemented; the AWS adapter adds a CDN
  invalidation to `BlobStore.delete`.
- **Backfill compute:** the DGX Sparks are a second option to the rented GPU, during
  agreed pauses of the Spark Center DeepSeek recipe. Benchmark both before choosing.

## Deferred generation is the primary abuse defence

A bot cannot run up the GPU bill easily, because generation is queued and drained at a
fixed rate. It can only make the queue longer. That is why `compute_unavailable` exists
as a distinct retryable code rather than being flattened into a 500.

Quotas bound per-account cold generation. Guests read cache only. Playlists and batch
uploads are paid-tier because one request can consume a day's allowance.

## The acceptance gate must run here too

Every generated package passes `inspectBeatSaverArchive` before it is stored. This is
not optional and not a shape check: a hand-rolled schema check passed archives that
intake then rejected, and that cost a failed delivery.

On AWS the gate runs in the worker, before the S3 write. Never store first and validate
later — a cached bad package is a permanent failure, because the cache will keep
serving it.

## Capacity: one process per GPU

Measured on an RTX 3080 with 10 GB: five concurrent generations caused
`torch.OutOfMemoryError` and two had to rerun sequentially. A full five-difficulty
ladder takes 25–90 seconds.

So: one generation per GPU. Scale by adding GPUs, not by increasing concurrency on one.
The runner already classifies CUDA OOM as `compute_unavailable` rather than
`generation_failed`, because retrying against the same full card forever is not a fix.

**Do not fall back to CPU in production.** CPU runs make one attempt instead of three
and land further from the requested star value. The athlete cannot tell a degraded
chart from a bad model, so `compute_unavailable` is the honest answer.

## A local operational trap worth recording

When a worker's parent process dies, its subprocess survives long enough to look
healthy in the process table while nothing supervises it. The result is a queue row
stuck in `leased` with `attempts: 1` and no error anywhere — indistinguishable at a
glance from a generator hanging on a difficult map.

Observed once during a 60-map stress run. An ssh parent was killed, the bsgen child
kept running briefly, and the item stayed leased. Re-running the same map directly
finished in about 30 seconds, which is how the stall was identified as a
process-tree accident rather than a real hang.

Two things to take from it:

- Launch long runs under `setsid` so they are genuinely detached from whatever
  session started them. `nohup` alone is not enough when the process group is killed.
- The queue behaviour observed was correct: a vanished worker leaves the item leased
  rather than silently completed, and the attempt count records the try. That is the
  requirement for the AWS adapter too — a crashed worker must not look like a
  successful run.

## What to verify first, before provisioning

1. `npm run check` against an AWS implementation substituted for the local one.
   The seam contract tests must pass unchanged.
2. The fencing test: two workers claiming one item, first stalls, second completes,
   first tries to complete and is rejected.
3. A real generation into S3, then a clean read back through the API, with the digest
   matching.
4. One full ladder at five stars, timing it, to confirm the cost model.

None of this needs a production environment. A small staging stack is enough, and
finding the fencing bug there is much cheaper than finding it in production.
- **YouTube runs on the server (Derrick, 2026-11-29).** Athletes use a plain browser,
  not a Tauri/Electron wrapper, so the page cannot pull YouTube audio itself. A
  server-side `aerobeat-vendor-youtube` (yt-dlp) fetches the audio, generation runs as
  usual, and the service sends the song once with the charts, keeping it at most 24 h.
  A wrapped desktop app with on-device extraction for paid athletes was considered and
  rejected as a worse experience for one source. YouTube and playlists stay paid-tier.
- **YouTube backfill audio lives on the home network (2026-11-29).** spark-d `~/aerobeat-audio`, later a home NAS. Campus and likely AWS addresses hit the bot check; home broadband does not. Live paid requests from AWS may need a home-network relay; test once the key exists.
