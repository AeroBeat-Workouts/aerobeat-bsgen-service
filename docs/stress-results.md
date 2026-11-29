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
