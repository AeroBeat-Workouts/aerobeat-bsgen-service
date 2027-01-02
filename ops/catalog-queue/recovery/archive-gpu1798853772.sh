#!/usr/bin/env bash
# bb75 GO 8:54 PM ET Jan 1, step 2: archive the 45 db-verified songs of gpu1798853772 after 2ce05's journal is retired
# (once-2ce05.mjs live). Same commands as gpu-gap.sh's archive step (gpu-archive.py, then the A/C/D spool move).
# No D unit may run; both D locks are held by the python step.
set -euo pipefail; cd ~/.dsh/projects/aerobeat
source <(sed -n '2,9p' .e5-recovery/upload-cycle.sh)
run=gpu1798853772; prior=batch1798853772
systemctl --user list-units 'aerobeat-d-standing-*' --no-legend | grep -q running && { echo "D unit running"; exit 75; }
ssh -n dgx-spark-d "$D test ! -e gpu-1933b98/gpu-journal/2ce05.jsonl" || { echo "2ce05 journal still present: run once-2ce05 first"; exit 5; }
marker=empty
eval "$(sed -n 13p .e5-recovery/gpu-gap.sh)"   # same lock string as gpu-gap.sh (phase marker, locks, MemAvailable >= 100 GiB, code fingerprint)
verified=$(ssh dgx-spark-d "$D $lock nice -n 19 taskset -c 4-9 python3 -B - $run" <.e5-recovery/gpu-archive.py)
n=$(grep -c . <<<"$verified"); echo "verified $n"; (( n == 45 )) || { echo "expected 45"; exit 6; }
while read -r s m digest; do
 [[ $s =~ ^[acd]$ && $m =~ ^[0-9a-f]{1,16}$ && $digest =~ ^[0-9a-f]{64}$ ]]
 ssh -n dgx-spark-$s "${guard[$s]} cd ../continuous-64/p[0-9]*/spool/$m.ready; cd ../..; test \"\$(<gpu-claim)\" = ${claim[$s]}; mkdir -p archive; test ! -e archive/$m.ready; test \"\$(head -1 spool/$m.ready/manifest)\" = $digest; mv -T spool/$m.ready archive/$m.ready"
 echo "$run $s $m archived" | tee -a .e5-recovery/standing55/idle-c-batches.log
done <<<"$verified"
echo "ARCHIVED $n"
