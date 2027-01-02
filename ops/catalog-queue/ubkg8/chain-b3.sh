#!/usr/bin/env bash
# ubkg8 batch 3 (bb75 GO 7:16 PM ET Jan 1, same terms as 1-2). Waits for the ub-03 build to finish with 0 fails and
# 0 kneeStrikesAvailable:false in the stage, then stops os-alternate after its current gap and hands the next D park to
# gap-batch.sh 3 (NO_START_AFTER=2030, i.e. no publish start after 8:30 PM ET). Nothing is published if a check fails.
cd ~/.dsh/projects/aerobeat/.e5-recovery/ubkg8-rescreen
SB=../scores-backfill; log(){ echo "$(TZ=America/New_York date +%r) chain-b3: $*" >> gap.log; }
start=$(</tmp/ub03-build-start)
while pgrep -f '^bash build.sh .*ub-03-ids.json' >/dev/null; do sleep 20; done
tail -n +$((start+1)) build.jsonl | grep -q '"pass-done"' || { log "build has no pass-done; batch 3 not started"; exit 1; }
nf=$(( $(tail -n +$((start+1)) build.jsonl | grep -cE '"status": *"(failed|orphan)') + $(ssh -n dgx-spark-a 'ls ~/aerobeat-originals-stage-ubkg8-20270101.meta | grep -c "\.fail\.json$"') ))
(( nf == 0 )) || { log "build has $nf failure rows; batch 3 not started"; exit 1; }
ks=$(ssh -n dgx-spark-a 'cd ~/aerobeat-originals-stage-ubkg8-20270101 && zgrep -l "\"kneeStrikesAvailable\": *false\|\"kneeStrikesAvailable\":false" $(find . -name "*.json.gz") 2>/dev/null | wc -l')
[[ $ks == 0 ]] || { log "stage has $ks kneeStrikesAvailable:false bundles (f979 hold); batch 3 not started"; exit 1; }
log "build ok (0 fails, kneeStrikes false 0); stopping os-alternate after its gap"
(( 10#$(TZ=America/New_York date +%H%M) < 2030 )) || { log "8:30 PM ET passed; batch 3 waits for after the window"; exit 0; }
touch $SB/os-alt.stop
while pgrep -f '^bash os-alternate.sh' >/dev/null; do sleep 20; done
sl=$(grep 'STOPPED before os-' $SB/os-alt.log | tail -1); n=$(sed -E 's/.*os-([0-9]+).*/\1/' <<<"$sl"); m=$(sed -E 's/.*bs-([0-9]+).*/\1/' <<<"$sl")
last=$(grep -oE '(os|bs)-[0-9]+ \(D parked' $SB/os-alt.log | tail -1 | cut -c1-2); [[ $last == os ]] && t=bs || t=os
[[ -n $n && -n $m ]] || { log "could not parse next numbers ($sl); batch 3 not started; restart os-alternate by hand"; exit 1; }
rm -f $SB/os-alt.stop; log "os-alternate stopped at os-$n/bs-$m; gap-batch.sh 3 ub-03-ids.json $n $m $t (no start after 8:30 PM ET)"
NO_START_AFTER=2030 exec bash gap-batch.sh 3 ub-03-ids.json $n $m $t
