#!/bin/bash
# Pico: wait for new lines in next-batch.alert, print them and exit. The Lead runs it as a background job in its session:
# the end of the job wakes the session. Start it again after every end, and after a DSH restart, which ends it silently.
# The hourly status check must also run "alert-wait.sh now", which prints new lines without waiting.
# Lines count as read once they are printed, so an alert raised while no job was running is printed at the next start.
set -euo pipefail
D=${ALERT_DIR:-$HOME/.local/state/aerobeat} F=$D/next-batch.alert R=$D/next-batch.alert-read
exec 9>"$R.lock"; flock -n 9 || { echo "a waiting job is already running"; exit; }
while :; do
  n=$(cat "$F" 2>/dev/null | wc -l) r=$(cat "$R" 2>/dev/null || echo 0)
  (( r <= n )) || r=0  # the file was replaced
  if (( n > r )); then sed -n "$((r + 1)),${n}p" "$F"; echo "$n" >"$R"; exit; fi
  [[ ${1:-} != now ]] || { echo "no new alerts"; exit; }
  sleep 20 9>&-
done
