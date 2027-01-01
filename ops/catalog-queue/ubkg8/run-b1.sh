#!/usr/bin/env bash
# ubkg8 batch 1 now: D has no unit (window stop 2:30 PM ET), c-hold set, no other writer. Same end steps as gap-batch.sh.
cd ~/.dsh/projects/aerobeat/.e5-recovery/ubkg8-rescreen
S=../standing55; SB=../scores-backfill; mkdir -p batches
log(){ echo "$(TZ=America/New_York date +%r) $*" >> gap.log; }
log "batch-1 publish (D stopped, c-hold set)"
SCORES=GO TARGET=300 python3 publish.py 1 ub-01-ids.json > batches/batch-1.run.out 2>&1; rc=$?
log "batch-1 rc=$rc $(grep -o 'RESULT.*' batches/batch-1.run.out | cut -c1-200)"
[[ $rc -eq 0 || $rc -eq 75 ]] || { log "CHAIN-STOP (c-hold left set)"; exit $rc; }
rm -f $S/c-hold; rm -f $SB/os-alt.stop
(cd $SB && START_N=10 START_M=10 START_TURN=os setsid nohup bash os-alternate.sh >> os-alt.log 2>&1 < /dev/null &)
log "c-hold lifted; os-alternate restarted at os-10/bs-10"
