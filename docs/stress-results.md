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

### Full-catalogue estimate (23,561 maps, one process)

| Option | Time | Notes |
| :--- | :--- | :--- |
| One Spark, 1 process | ~12 days | Needs a DeepSeek pause; DeepSeek uses all four Sparks |
| cookie RTX 3080 | ~8.3 days | Shares cookie with other projects |
| g6.xlarge (L4) | not measured | ~$0.80/h; at cookie's speed about $160 for the catalogue |

Running several processes per Spark would change the Spark figure most. Measure that
in the next DeepSeek pause before choosing.
