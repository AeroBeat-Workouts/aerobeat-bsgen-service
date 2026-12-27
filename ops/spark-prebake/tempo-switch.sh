#!/bin/bash
# Pico: tempo-switch.sh a|c old|tempo|flow. Run as user service aero-switch-<spark>, with that Spark's watcher stopped.
# Waits for the current phase to end by itself on a known failure, then starts the next phase on the
# named converter and starts the watcher again. tempo is de6eade (sv949), flow is f97b310 (sv949 plus t40nt).
# If nothing launched, it puts the link back when it can reach the Spark, and stops for the Lead.
# After any stop, check three things before restarting anything: the service link, the newest phase folder
# and the running supervisor.
# - Nothing running: remove the newest folder only if it has no supervise.log, point the link at the converter
#   the last launched phase used, then start this script or the watcher again.
#   If the newest folder has a supervise.log but the state file names an older phase, use the next step instead.
#   If the state file has a retry (third field) and its song is no longer in stock-holds.json, first add the song
#   back, commit and push. Then restart the watcher, or delete the third field to skip the retry.
# - Launched but unwatched, running or ended: write "<phase> <pid>" (pid from its supervise.pid) to the state
#   file and "<pin> <tree>" to watch-<spark>.pins for the converter it runs on, then start the watcher.
# - Phase ended on an unknown error (this script refuses it): ask the Coordinator. To launch by hand on the other
#   converter: set the link; add the song to stock-holds.json, commit and push; copy next-suffix.py,
#   stock-holds.json, relaunch.sh and tempo-pilot.py to /tmp on the Spark; run relaunch.sh with that converter's
#   pin and tree; then do the step above.
set -euo pipefail
L=$1 TO=$2; [[ $L =~ ^[ac]$ && $TO =~ ^(old|tempo|flow)$ ]]; cd "$(dirname "$(readlink -f "$0")")"
S=$HOME/.local/state/aerobeat/watch-$L H=dgx-spark-$L
declare -A PINS=(
 [service-a74b30b-cg17]=8003871ca9021b57b52ccaf72e0deed74635513883f1c94cc477857526c6d977
 [service-a74b30b-tempo]=e04cf45812919fe70215b0758c5c7bf9ffae893469e5818ece2a6bca517e8d97
 [service-a74b30b-flow]=4db809161df699037106a7df148ae4499564e46c548c29cede9d31a1cbbb55ce)
# tempo and flow share one tree hash: they differ only in the converter their node_modules link names.
# The source check in pilot.mjs, which the pin covers, is what tells them apart.
declare -A TREES=(
 [service-a74b30b-cg17]=ca662122be3f5347bb84c5ee36e43c3255714e443062dd0088a4aa1cca1cf6fd
 [service-a74b30b-tempo]=539a7a9a2d2e23eaf7ad66ae602ca146d132f6f8bc1ca7fec7579b5e6c9d3dd4
 [service-a74b30b-flow]=539a7a9a2d2e23eaf7ad66ae602ca146d132f6f8bc1ca7fec7579b5e6c9d3dd4)
case $TO in old) TO=service-a74b30b-cg17;; *) TO=service-a74b30b-$TO;; esac
C='~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'
FROM=$(ssh $H "readlink $C/service"); FROM=${FROM#../}
if [[ -z ${PINS[$FROM]:-} || $FROM == "$TO" ]]; then echo "cannot switch from $FROM to $TO" >&2; exit 1; fi
OLD=("${PINS[$FROM]}" "${TREES[$FROM]}" $FROM) NEW=("${PINS[$TO]}" "${TREES[$TO]}" $TO)
if systemctl --user is-active --quiet aero-chain-$L; then echo "stop the watcher first" >&2; exit 1; fi
read -r O PID PICK <"$S"; [[ $O =~ ^p[0-9]+$ && $PID =~ ^[0-9]+$ ]]; N=p$(( ${O#p} + 1 ))
if [[ -n $PICK ]]; then echo "retry $PICK is pending: restart the watcher and switch at the end of the next phase" >&2; exit 1; fi
./auto-relaunch.sh $L $O $PID "${OLD[0]}" "${OLD[1]}" dry
scp -q tempo-pilot.py $H:/tmp/
ssh $H "set -e; cd $C; test ! -e $N; test \$(readlink service) = ../${OLD[2]}
test \$(cd ../${NEW[2]}; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1) = ${NEW[1]}
ln -sfn ../${NEW[2]} service; date"
./auto-relaunch.sh $L $O $PID "${NEW[0]}" "${NEW[1]}" | tee "$S.out" || true
P=$(sed -nE 's/^started supervisor ([0-9]+)$/\1/p' "$S.out")
if [[ ! $P =~ ^[0-9]+$ ]]; then
 ssh $H "cd $C; if test -e $N/supervise.log; then echo 'started, but not confirmed: link left alone'; else ln -sfn ../${OLD[2]} service; echo 'no launch: link put back'; fi; readlink service"
 echo "no confirmed launch after $O: Lead must review"; exit 1
fi
# A song lost to a dropped connection keeps its one retry, as in watch-chain.sh.
BAD=$(sed -nE 's/^.* ended on ([0-9a-f]{1,16}); next .*; Network error: .*/\1/p' "$S.out")
NEXT=; if [[ -n $BAD ]] && ! grep -qxF "$BAD" "$S.retried"; then echo "$BAD" >>"$S.retried"; NEXT=$BAD=$O:network; fi
echo "${NEW[0]} ${NEW[1]}" >"$S.pins"; echo "$N $P $NEXT" >"$S.new"; mv "$S.new" "$S"
systemctl --user reset-failed aero-chain-$L 2>/dev/null || true
systemd-run --user --unit=aero-chain-$L --working-directory="$(git rev-parse --show-toplevel)" -p Restart=on-abnormal -p RestartSec=10 \
 -p StartLimitIntervalSec=600 -p StartLimitBurst=3 -p MemoryMax=256M -p MemorySwapMax=0 bash "$PWD/watch-chain.sh" $L
echo "$L $N on ${NEW[2]}, watcher started"
