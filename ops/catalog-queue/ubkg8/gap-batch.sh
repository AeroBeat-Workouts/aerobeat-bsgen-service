#!/usr/bin/env bash
# ubkg8 publish batch (bb75 GO 11:47 AM ET Jan 1) in its own D-parked gap, one writer:
# wait for os-alternate to stop, then take the next gap (c-hold, park), publish, lift c-hold, restart os-alternate.
# argv: batch number, ids file, os-alternate START_N START_M START_TURN. On failure c-hold stays set and os-alternate stays stopped.
cd ~/.dsh/projects/aerobeat/.e5-recovery/ubkg8-rescreen
S=../standing55; SB=../scores-backfill; bn=$1; ids=$2
log(){ echo "$(TZ=America/New_York date +%r) $*" >> gap.log; }
while pgrep -f '^bash os-alternate.sh' >/dev/null; do sleep 20; done
log "os-alternate stopped; waiting for a normal batch"
until [[ -e $S/sv949.pause && ! -e $S/sv949.pause.parked ]]; do sleep 20; done
touch $S/c-hold; log "c-hold set; waiting for park"
until [[ -e $S/sv949.pause.parked ]]; do sleep 20; done
h=$(TZ=America/New_York date +%H%M); (( 10#$h >= ${NO_START_AFTER:-2320} )) && { rm -f $S/c-hold; log "cutoff ${NO_START_AFTER:-2320}; nothing published; restart os-alternate $3 $4 $5 by hand"; exit 0; }
log "batch-$bn publish (D parked)"
SCORES=GO TARGET=300 python3 publish.py $bn $ids > batches/batch-$bn.run.out 2>&1; rc=$?
log "batch-$bn rc=$rc $(grep -o 'RESULT.*' batches/batch-$bn.run.out | cut -c1-200)"
[[ $rc -eq 0 || $rc -eq 75 ]] || { log "CHAIN-STOP (c-hold left set)"; exit $rc; }
rm -f $S/c-hold
rm -f $SB/os-alt.stop
(cd $SB && START_N=$3 START_M=$4 START_TURN=$5 setsid nohup bash os-alternate.sh >> os-alt.log 2>&1 < /dev/null &)
log "os-alternate restarted at os-$3/bs-$4 ($5)"
