Guard PID file (staged 10:26 PM ET Jan 1; install AFTER the Daily, after the new guards start, and BEFORE any D relaunch).
1. Write ~/.local/state/aerobeat/guard-pids with 3 lines "a <pid>", "c <pid>", "d <pid>", using the pids printed by guard-start.sh start.
2. Only with no f979 queue-range run active (the job runs the repo copy; bash reads scripts as it goes):
   copy the staged files over the live ones (names use __ for /), keeping a .pre-guardpids copy of each;
   also copy queue-range.sh and reader-batch.sh to .e5-song-service/ops/catalog-queue/ and reader-batch.short-rank.sh to .short-rank/ops/catalog-queue/; commit.
3. Check: guard_ok from idle-c-batches.sh returns 0 on all three hosts; no script still contains 4080770/1992558/2463859.
A missing or empty guard-pids file leaves g empty; /proc//fd/1 fails, so every check fails closed.
