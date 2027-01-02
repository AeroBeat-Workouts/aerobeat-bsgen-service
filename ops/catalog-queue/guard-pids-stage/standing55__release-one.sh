#!/usr/bin/env bash
# Release the parked standing uploader for exactly one batch during a planned C pause (bb75 Dec 28:
# ~8 PM, 10 PM, 12 AM ET; none after 1:00 AM ET). Waits for A/C/D guards, removes sv949.pause,
# re-sets it once the new batch line appears, and reports when that batch archives or stops.
set -u
cd ~/.dsh/projects/aerobeat
p=.e5-recovery/standing55/sv949.pause
cut=$(date -d 'tomorrow 01:00' +%s); (( $(date +%H) < 12 )) && cut=$(date -d 'today 01:00' +%s)
u=$(systemctl --user list-units --all 'aerobeat-d-standing*' --no-legend | awk '$3=="active"{print $1}' | head -1)
[[ -n $u && -e $p && -e $p.parked ]] || { echo "NOT-PARKED unit=$u"; exit 4; }
e=${u#aerobeat-d-standing-}; e=${e%.service}; log=.e5-recovery/standing55/detached-$e.log
before=$(grep -c '^batch[0-9]\{10\}$' "$log")
for i in $(seq 1 180); do
  (( $(date +%s) < cut )) || { echo "STOP-1AM-CUTOFF"; exit 0; }
  ok=1; for s in c a d; do
    case $s in a) h=dgx-spark-a; g=$(awk -v s=a '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids);; c) h=dgx-spark-c; g=$(awk -v s=c '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids);; d) h=dgx-spark-d; g=$(awk -v s=d '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids);; esac
    ssh -n -o ConnectTimeout=10 $h "tail -1 /proc/$g/fd/1 | jq -e '.event==\"host-memory\" and .available_kib>=114294784 and .delta_kib<50331648' >/dev/null && test \$(awk '/MemAvailable/{print \$2}' /proc/meminfo) -ge 114294784" || { ok=0; break; }
  done
  if (( ok )); then rm -f "$p"; echo "$(TZ=America/New_York date +%r) guards ok; released $u"; break; fi
  sleep 10
done
[[ -e $p ]] && { echo "STILL-DEFERRED"; exit 75; }
until (( $(grep -c '^batch[0-9]\{10\}$' "$log") > before )); do sleep 2; done
b=$(grep '^batch[0-9]\{10\}$' "$log" | tail -1); r=gpu${b#batch}
echo "one-batch-hold after $b $(date +%s)" > "$p"
echo "$(TZ=America/New_York date +%r) started $b; pause re-set"
while :; do
  n=$(grep -c "^$r [acd] [0-9a-f]* archived" "$log"); k=$(grep -c "^$r reconciliation" "$log")
  (( n >= 37 || k > 0 )) && break; [[ -e $p.parked ]] && break
  systemctl --user is-active -q "$u" || break; sleep 15
done
echo "$(TZ=America/New_York date +%r) BATCH-DONE $r archived=$n recon=$k unit=$(systemctl --user show "$u" -p ActiveState --value)"
