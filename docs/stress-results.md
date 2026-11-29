# Stress run results

Volume verification of the generation pipeline against the local BeatSaver corpus
mirror. Run on cookie (RTX 3080, 10 GB) with the real AeroBeat intake gate.

## Run: 60 maps from the top of the corpus by score

| Metric | Value |
| :--- | :--- |
| Maps attempted | 60 |
| Passed | **60 (100%)** |
| Failed | 0 |
| Wall clock | 30.4 min |
| Mean per map | 30.4 s |
| Median | 28.5 s |
| Fastest | 11.9 s |
| Slowest | 66.1 s |

Every map produced a package that AeroBeat's own `inspectBeatSaverArchive` accepted.
Full five-difficulty ladder, default recipe, seed 42.

## What this establishes

The pipeline holds at volume: 60 real archives fetched, decoded, generated, gated,
and stored, with no failures and no manual intervention. Per-map time stays in the
30-second range, which is what the cost model assumed.

## What it does not establish

- **Only popular maps.** Maps were selected by catalog score, so the set is the
  top of the distribution. Obscure maps with unusual structure are where failures
  would show up, and they are untested here.
- **No concurrency.** One generation at a time, matching the one-process-per-GPU
  rule. Queue contention and tier priority under real load need the AWS environment.
- **One song duration band.** Long tracks (5+ minutes) are the most likely place for
  a timeout, and the popular set may not skew that way.

## An earlier run that did not complete

A 200-map run reached 166 maps before being cut short by a session restart, and a
second attempt appeared to wedge on one map for forty minutes. The wedge was not a
generator hang: an ssh parent was killed, its bsgen child outlived it briefly, and the
queue row sat `leased` with `attempts: 1` and no error — the same shape a real hang
would leave. Re-running that map directly finished in 30 seconds.

Recorded in `aws-seam.md` because the failure mode is invisible from the outside and
the queue behaviour was correct.

## Run: same 60 maps on a DGX Spark (spark-a, GB10), 2026-11-29

| Metric | cookie (RTX 3080) | spark-a (GB10) |
| :--- | :--- | :--- |
| Passed | 60/60 | 60/60 |
| Mean per map | 30.4 s | 44.8 s |
| Median | 28.5 s | 43.0 s |
| Slowest | 66.1 s | 103.2 s |

Per map, the Spark took 1.49× as long as cookie (median; range 1.09–2.03×). One bsgen process
used about 2.2 GiB of the Spark's 121 GiB unified memory and kept the GPU around 28%
busy, so a single process leaves most of the machine idle. Running several at once is
the obvious next test, but it hasn't been measured yet.

Setup notes for aarch64: the torch 2.13.0+cu130 aarch64 wheel sees sm_121 natively in
a plain venv. bsgen's `_rules.abi3.so` ships as x86-64 only and must be rebuilt
(`scripts/build_native.py`, 9 s with rustup). The Spark's internet downloads ran at
60–150 KB/s, so wheels were downloaded on cookie and copied over Tailscale.

## Concurrency sweep on DGX Sparks, 2026-11-29

The first 24 maps of the same set, split across N processes. Every run: 24/24 playable.

| Setup | Wall clock | Maps per hour | vs 1 process | Peak memory |
| :--- | :--- | :--- | :--- | :--- |
| 1 Spark, 1 process | 1182 s | 73 | 1.0× | ~2 GB |
| 1 Spark, 2 processes | 811 s | 107 | 1.46× | 23 GB |
| 1 Spark, 4 processes | 686 s | 126 | 1.72× | 32 GB |
| 1 Spark, 8 processes | 656 s | 132 | 1.80× | 55 GB |
| 2 Sparks, 4 processes each | 435 s | 199 | 2.72× | — |

At 4 processes the GPU was 96% busy, so beyond that the Spark is GPU-bound. 8 is
only ~5% faster than 4 and uses far more memory. Use 4 per Spark. A second Spark
scales almost linearly (1.58× over one Spark at 4).

### Full-catalogue estimate (23,561 maps)

| Option | Time | Notes |
| :--- | :--- | :--- |
| 1 Spark, 4 processes | ~7.8 days | Needs DeepSeek down for that long |
| 2 Sparks, 4 each | ~4.9 days | Same; DeepSeek uses all four Sparks |
| 4 Sparks, 4 each | ~2.5 days (est.) | Assumes linear scaling holds |
| cookie RTX 3080, 1 process | ~8.3 days | Shares cookie with other projects |
| g6.xlarge (L4) | not measured | ~$0.80/h |

The catalogue does not need to be generated up front: stable is backfilled by
popularity, and most requests concentrate on the top maps. The top 2,000 by score
take about 16 hours on one Spark at 4 processes.
