set -euo pipefail
source <(sed -n '2,9p' .e5-recovery/upload-cycle.sh)
source <(sed -n '3p' .e5-recovery/pair-outage.sh)
[[ -z $(systemctl --user list-units --all 'aerobeat-d-standing*' --no-legend) ]]
flock -n .e5-recovery/standing55/owner.lock true
for s in a c d; do
 case $s in a) g=$(awk -v s=a '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids);; c) g=$(awk -v s=c '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids);; d) g=$(awk -v s=d '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids);; esac
 cmd="${guard[$s]}"
 if [[ $s == d ]]; then cmd="$D test ! -e active; test -d batch1798296504/empty; test ! -e STOP; test ! -e gpu-1933b98/STOP; flock -n /tmp/aerobeat-sparkd-prebake-verifier.lock true; flock -n /tmp/aerobeat-cpu-upload.lock true;"; fi
 result=$(ssh -n dgx-spark-$s "$cmd $(check) echo ok-$s")
 [[ $result == ok-$s ]] || exit 0
 echo "$result"
done
epoch=$(date +%s); unit=aerobeat-d-standing-$epoch; log=$PWD/.e5-recovery/standing55/detached-$epoch.log; test ! -e "$log"
systemd-run --user --unit="$unit" -p WorkingDirectory="$PWD" -p StandardOutput="append:$log" -p StandardError="append:$log" -p MemoryMax=1G -p Nice=19 -p Restart=no /usr/bin/flock -n -F .e5-recovery/standing55/owner.lock /usr/bin/bash .e5-recovery/upload-cycle.sh
systemctl --user show "$unit.service" -p MainPID -p NRestarts -p ActiveState -p MemoryMax -p Nice -p Restart; TZ=America/New_York date
