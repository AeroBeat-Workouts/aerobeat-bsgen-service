# aerobeat-bsgen-service

Turns a song request into playable AeroBeat charts, and keeps a durable cache of
everything it has generated.

## What this is

A service with two jobs:

1. **Serve cached charts.** A map generated before is returned instantly.
2. **Generate on demand.** A map never seen before is generated, gated, stored, and served.

The cache grows as a byproduct of normal use.

## The two decisions that shape everything

**Audio is transient; charts are the product.** A worker fetches audio, uses it to
generate, then discards it. The service stores charts only. This keeps the corpus at
a few gigabytes instead of ~140 GB, keeps CDN egress chart-sized rather than
master-recording-sized, and keeps the service out of audio distribution.

**Cache identity is per map, and includes the input digest.** A mapper can replace
their upload under the same map id. Keying on map id alone would serve charts built
from bytes that no longer exist. Keying on the archive digest turns that into a clean
miss; the freshness check reports `input_stale` instead of silently regenerating,
because the athlete asked for a specific map.

## Layout

```
src/domain/      identity, admission, errors — no dependencies, no I/O
src/seams/       the vendor interfaces (BlobStore, CatalogStore, QueueStore, ComputeRunner)
src/local/       local implementations: filesystem + JSON, used for tests and laptops
src/providers/   provider adapters (BeatSaver)
src/pipeline/    generation orchestration, audio extraction, acceptance gate
test/            node script tests, no framework
```

## The vendor seam

The service never imports an AWS SDK. It talks to four interfaces. An
`aerobeat-vendor-aws` package supplies AWS implementations later; `src/local/` supplies
the same contract today.

The local implementations are not a testing afterthought — they are the contract test
the AWS adapter must satisfy. `npm run check` asserts every local implementation
satisfies its interface.

Seams are shaped by product needs, not AWS's. No seam takes an ARN, a region, or a
partition key. A seam that starts to look like thin AWS types means the projection is
wrong.

## Acceptance gate

Every generated package passes AeroBeat's real intake before it is stored or served.
A structural JSON check is not sufficient: one passed archives that intake then
rejected, which cost a failed delivery.

`createAeroBeatGate()` shells into `aerobeat-web-vendor-beatsaver`'s
`scripts/e2e-inspect.mjs`. Tests inject fakes from `src/pipeline/gate.js`.

## Queue and leases

Generation takes minutes, so workers can die mid-run. Each work item carries a lease
with a fencing token. `complete` and `fail` reject a stale lease, which is what stops
two workers from both publishing a result for the same map. `heartbeat` extends a live
lease but will not resurrect a lapsed one.

## Tiers

Tiers change queue priority and daily allowance, never the code path. No signed-in
tier is excluded from cold generation. Guests read the cache but cannot trigger
generation. Playlists and batch upload are paid-only because one request can consume a
day's allowance.

## Running

```sh
npm test          # 36 cases, no network, no GPU
npm run check     # + seam and cross-repo taxonomy contract checks
```

Generation needs a GPU and a bsgen checkout; see `scripts/precompute.js`.

## Status

Pre-AWS. The product logic, seams, local implementations, and tests are in place.
AWS provisioning and the `aerobeat-vendor-aws` package come next.
