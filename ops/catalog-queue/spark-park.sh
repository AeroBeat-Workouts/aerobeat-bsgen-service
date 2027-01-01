#!/usr/bin/env bash
# Spark window park (7:45-10:45 PM ET Jan 1; after-daily.todo "SPARK WINDOW"). At 7:15 PM ET: stop os-alternate and
# score-fill after their current step, then keep standing55/c-hold set so no D batch starts (D's loop checks it every
# 5-30 s; this re-sets it within 1 s if a writer lifts it on exit). Logs "READY" once no Pico writer runs and D is parked.
# It never lifts c-hold; resume is by hand after the Chip Coordinator's "done".
cd ~/.dsh/projects/aerobeat/.e5-recovery
S=standing55; SB=scores-backfill; log(){ echo "$(TZ=America/New_York date +%r) spark-park: $*" >> $S/spark-park.log; }
until (( 10#$(TZ=America/New_York date +%H%M) >= 1915 )); do sleep 20; done
touch $SB/os-alt.stop $SB/score-fill.stop; log "os-alt.stop and score-fill.stop touched"
ready=0
while :; do
  [[ -e $S/c-hold ]] || { touch $S/c-hold; log "c-hold set"; }
  if pgrep -f '^bash (os-alternate|score-fill|gap-batch|chain-b2|start-after-batch)\.sh|set[0-9]+-hook\.sh|(oscores|bscores|publish)\.py' >/dev/null; then ready=0
  elif [[ -e $S/sv949.pause.parked ]] || ! systemctl --user list-units 'aerobeat-d-standing-*' --no-legend | grep -q running; then
    (( ready++ == 0 )) && log "READY: no Pico writer running, D parked or without a unit; c-hold kept"
  fi
  sleep 1
done
