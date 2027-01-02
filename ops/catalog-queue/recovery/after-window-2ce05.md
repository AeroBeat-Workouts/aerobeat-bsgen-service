bb75 GO 8:54 PM ET Jan 1 (after Chip "done" and D MemAvailable >= 100 GiB; hard stop 11:20 PM ET):
1. once-2ce05.mjs dry (RESET_DRY=1) under both D locks, no D unit. Reset only if attempts 1, lease expired, catalog 0/19, s3matched 0; else stop + tell bb75.
   Live: RESET_ONCE=2ce05. Expect "2ce05 queued, attempts zero, journal preserved and retired".
2. bash .e5-recovery/reset-lease/archive-gpu1798853772.sh (after step 1; needs D MemAvailable >= 100 GiB; expects exactly 45; same commands as gpu-gap.sh archive step).
   Then move each verified A spool to archive, exactly as gpu-gap.sh lines 38-41 do (spool/<m>.ready -> archive/<m>.ready, manifest digest check).
3. Claims: re-claim A/C/D 111 GiB gpu; kill spark-park; rmdir standing55/c-hold; bash standing55/continuous.sh; rm os-alt.stop score-fill.stop; score-fill; start-after-batch.sh 12 11 bs.
4. First D park: bash .e5-recovery/queue-range/install-short-rank.sh (21+26 or it rolls back).
Lesson (bb75): treat every D batch as GPU/memory-dependent; park D before a Spark notice.
