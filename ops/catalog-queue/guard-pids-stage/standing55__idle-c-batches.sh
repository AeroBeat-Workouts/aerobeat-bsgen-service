#!/usr/bin/env bash
# bb75 Dec 28 6:54 PM ET: while Spark C is idle and >=109 GiB, run standing-uploader batches back to back,
# one at a time, normal guards, none after 1:00 AM ET. Uses the existing sv949.pause to hold between batches.
# Stop cleanly (leave pause set) if: C drops <106 GiB during a batch (places D STOP), a batch reconciles,
# the unit stops, the HOLD file appears (f979 needs C), or 1:00 AM ET passes.
set -u
cd ~/.dsh/projects/aerobeat
s5=.e5-recovery/standing55; p=$s5/sv949.pause; hold=$s5/c-hold
cut=$(date -d 'tomorrow 01:00' +%s); (( 10#$(date +%H) < 12 )) && cut=$(date -d 'today 01:00' +%s)
[[ -n ${CUT_EPOCH:-} ]] && cut=$CUT_EPOCH  # bb75 Dec 29: daytime run uses an explicit cutoff
floor=114294784; low=111149056
dstop='~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/upload-f17ce7a/gpu-1933b98/STOP'
avail(){ ssh -n -o ConnectTimeout=10 "$1" "awk '/MemAvailable/{print \$2}' /proc/meminfo"; }
guard_ok(){ local h g; for x in c:$(awk -v s=c '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids) a:$(awk -v s=a '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids) d:$(awk -v s=d '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids); do h=dgx-spark-${x%%:*}; g=${x#*:}
  ssh -n -o ConnectTimeout=10 $h "tail -1 /proc/$g/fd/1 | jq -e '.event==\"host-memory\" and .available_kib>=$floor and .delta_kib<50331648' >/dev/null && test \$(awk '/MemAvailable/{print \$2}' /proc/meminfo) -ge $floor" || return 1; done; }
log(){ echo "$(TZ=America/New_York date +%r) $*"; }
while :; do
  (( $(date +%s) < cut )) || { log "STOP-1AM-CUTOFF"; exit 0; }
  [[ -e $hold ]] && { log "HOLD file present (f979 needs C); waiting"; sleep 30; continue; }
  u=$(systemctl --user list-units --all 'aerobeat-d-standing*' --no-legend | awk '$3=="active"{print $1}' | head -1)
  if [[ -z $u ]]; then
    # bb75 GO pattern: after a window stop + reset-failed, relaunch one unit with the resume-r724 guards.
    [[ -z $(systemctl --user list-units --all 'aerobeat-d-standing*' --no-legend) ]] || { log "unit present but not active"; exit 4; }
    guard_ok || { sleep 10; continue; }
    (( $(date +%s) + 1920 < cut )) || { log "too close to 1:00 AM for another batch"; exit 0; }
    prior=$(ls -t $s5/detached-*.log | head -1 | xargs grep -h '^batch[0-9]\{10\}$' | tail -1)
    o=$(sed -n "1,16p" $s5/resume-r724.sh | sed -e "6s/a c d/c a d/" -e "9s/1798296504/${prior#batch}/" -e "11s/exit 0/exit 75/" | bash 2>&1); rc=$?
    (( rc == 0 )) || { (( rc == 75 )) && { sleep 10; continue; }; log "RELAUNCH-ERROR rc=$rc $(echo "$o" | tr '\n' ' ' | cut -c1-200)"; exit 7; }
    log "relaunched: $(echo "$o" | grep -o 'aerobeat-d-standing-[0-9]*.service' | head -1)"
    sleep 5; continue
  fi
  [[ -e $p && -e $p.parked ]] || { sleep 5; continue; }
  e=${u#aerobeat-d-standing-}; e=${e%.service}; ul=$s5/detached-$e.log
  before=$(grep -c '^batch[0-9]\{10\}$' "$ul")
  guard_ok || { sleep 10; continue; }
  # Leave at least ~32 min before 1:00 AM for a batch to archive.
  (( $(date +%s) + 1920 < cut )) || { log "too close to 1:00 AM for another batch"; exit 0; }
  rm -f "$p"; log "released $u"
  until (( $(grep -c '^batch[0-9]\{10\}$' "$ul") > before )); do sleep 2; done
  b=$(grep '^batch[0-9]\{10\}$' "$ul" | tail -1); r=gpu${b#batch}
  echo "idle-c hold after $b $(date +%s)" > "$p"; log "started $b; pause re-set"
  while :; do
    n=$(grep -c "^$r [acd] [0-9a-f]* archived" "$ul"); k=$(grep -c "^$r reconciliation" "$ul")
    (( k > 0 )) && break; [[ -e $p.parked ]] && break
    systemctl --user is-active -q "$u" || break
    # bb75 9:58 PM ET Dec 28: trip only on 2 consecutive readings below 106 GiB, about 10 s apart.
    c=$(avail dgx-spark-c); if [[ $c =~ ^[0-9]+$ ]] && (( c < low )); then
      log "C=$c < 106 GiB (1st reading); rechecking in 10 s"; sleep 10
      c2=$(avail dgx-spark-c); if [[ $c2 =~ ^[0-9]+$ ]] && (( c2 < low )); then
        ssh -n -o ConnectTimeout=10 dgx-spark-d "set -C; echo c-below-106GiB > $dstop"; log "C=$c then $c2 < 106 GiB: D STOP placed; stopping"; exit 3; fi
      log "C recovered to $c2; continuing"; fi
    sleep 15
  done
  log "BATCH-DONE $r archived=$n recon=$k"
  (( k > 0 )) && { log "reconciliation: stopping loop"; exit 5; }
  systemctl --user is-active -q "$u" || { log "unit stopped: stopping loop"; exit 6; }
  until [[ -e $p.parked ]]; do systemctl --user is-active -q "$u" || exit 6; sleep 5; done
done
