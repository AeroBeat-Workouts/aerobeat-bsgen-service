#!/usr/bin/env bash
# ubkg8 batch 2 (bb75 GO 3:38 PM ET Jan 1) after set 19 goes live: once os-alternate logs "set 19 live", stop it after
# that gap, then hand the next D park to gap-batch.sh 2 with the next os/bs numbers. Gives up (no publish) at 6:55 PM ET.
cd ~/.dsh/projects/aerobeat/.e5-recovery/ubkg8-rescreen
SB=../scores-backfill; log(){ echo "$(TZ=America/New_York date +%r) chain-b2: $*" >> gap.log; }
start=$(wc -l < $SB/os-alt.log)
until tail -n +$((start+1)) $SB/os-alt.log | grep -q 'set 19 live:'; do
  sleep 20; (( 10#$(TZ=America/New_York date +%H%M) >= 1855 )) && { log "6:55 PM ET, set 19 not live yet; batch 2 not started"; exit 0; }
done
touch $SB/os-alt.stop; log "set 19 live; os-alt.stop touched"
while pgrep -f '^bash os-alternate.sh' >/dev/null; do sleep 20; done
sl=$(grep 'STOPPED before os-' $SB/os-alt.log | tail -1); n=$(sed -E 's/.*os-([0-9]+).*/\1/' <<<"$sl"); m=$(sed -E 's/.*bs-([0-9]+).*/\1/' <<<"$sl")
last=$(tail -n +$((start+1)) $SB/os-alt.log | grep -oE '(os|bs)-[0-9]+ \(D parked' | tail -1 | cut -c1-2)
[[ $last == os ]] && t=bs || t=os
[[ -n $n && -n $m ]] || { log "could not parse next numbers ($sl); batch 2 not started"; exit 1; }
(( 10#$(TZ=America/New_York date +%H%M) >= 1855 )) && { log "6:55 PM ET; batch 2 not started; restart os-alternate $n $m $t by hand"; exit 0; }
rm -f $SB/os-alt.stop; log "os-alternate stopped at os-$n/bs-$m; gap-batch.sh 2 ub-02-ids.json $n $m $t"
NO_START_AFTER=1855 exec bash gap-batch.sh 2 ub-02-ids.json $n $m $t
