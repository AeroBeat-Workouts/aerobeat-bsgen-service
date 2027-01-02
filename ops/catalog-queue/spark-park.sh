#!/usr/bin/env bash
# Spark window park (7:45-10:45 PM ET Jan 1; after-daily.todo "SPARK WINDOW"). At 7:15 PM ET: stop os-alternate and
# score-fill after their current step, then keep standing55/c-hold set so no D batch starts (D's loop checks it every
# 5-30 s; this re-sets it within 1 s if a writer lifts it on exit). Logs "READY" once no Pico writer runs and D is parked.
# It never lifts c-hold; resume is by hand after the Chip Coordinator's "done".
cd ~/.dsh/projects/aerobeat/.e5-recovery
S=standing55; SB=scores-backfill; log(){ echo "$(TZ=America/New_York date +%r) spark-park: $*" >> $S/spark-park.log; }
# v2 6:46 PM ET: c-hold becomes a directory now, so os-alternate's "rm -f c-hold" on exit cannot lift it (no D batch
# starts after batch1798847083). Resume by hand with "rmdir standing55/c-hold" before continuous.sh.
# v3 7:15 PM ET: window moved to 9:15-10:45 PM ET (notice 9:00). At 8:38 PM ET hold D (a ~29 min batch started then ends
# by 9:10 PM ET) and stop the score writers; a running score batch finishes first.
until (( 10#$(TZ=America/New_York date +%H%M) >= 2038 )); do sleep 20; done
[[ -d $S/c-hold ]] || { rm -f $S/c-hold; mkdir $S/c-hold; log "c-hold is now a directory (held until rmdir)"; }
touch $SB/os-alt.stop $SB/score-fill.stop; log "os-alt.stop and score-fill.stop touched"
ready=0
while :; do
  [[ -d $S/c-hold ]] || { rm -f $S/c-hold; mkdir $S/c-hold; log "c-hold re-made as a directory"; }
  if pgrep -f '^bash (os-alternate|score-fill|gap-batch|chain-b2|start-after-batch)\.sh|set[0-9]+-hook\.sh|(oscores|bscores|publish)\.py' >/dev/null; then ready=0
  elif [[ -e $S/sv949.pause.parked ]] || ! systemctl --user list-units 'aerobeat-d-standing-*' --no-legend | grep -q running; then
    (( ready++ == 0 )) && log "READY: no Pico writer running, D parked or without a unit; c-hold kept"
  fi
  sleep 5
done
