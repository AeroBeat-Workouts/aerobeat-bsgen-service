#!/usr/bin/env bash
# ubkg8 offline re-screen of the tempo-held originals (bb75 scope 7:13 AM ET Jan 1): converter 7c72e12 on A, read-only,
# no AWS writes. Chunks of 200; rc 75 = A deferred (guard), retry in 60 s. Stop file: rescreen.stop.
cd ~/.dsh/projects/aerobeat; R=.e5-recovery/ubkg8-rescreen
run(){ local list=$1 root=$2 n; n=$(jq length $R/$list)
  for start in $(seq 0 200 $((n-1))); do
    jq -c ".[$start:$start+200]" $R/$list > $R/chunk.json
    f=0; for t in $(seq 1 60); do (if [[ -n $root ]]; then export ORIG_ROOT=$root; fi; bash $R/screen.sh $R/chunk.json 2>>$R/screen-err.log); rc=$?; [[ $rc -eq 0 ]] && break
      [[ $rc -ne 75 ]] && { f=$((f+1)); echo "$(date +%r) $list $start rc=$rc retry $f"; [[ $f -ge 3 ]] && break; }; sleep 60; done
    echo "$(date +%r) $list $start rc=$rc screen=$(wc -l <$R/screen.jsonl)"
    [[ $rc -eq 0 ]] || { echo LOOP-STOP; exit $rc; }
    [[ -e $R/rescreen.stop ]] && { echo STOPPED; exit 0; }
  done; }
[[ ${SKIP_ARCHIVE:-} == 1 ]] || run held-archive.json ""
run held-gathered.json /home/derrick/aerobeat-originals-gathered-20261230
echo LOOP-DONE
