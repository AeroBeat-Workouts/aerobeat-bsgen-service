#!/bin/bash
# Pico: cover-switch.sh. One-time switch of Spark A to the cover step that drops a corrupt colour profile (da54-njq).
# Run as user service aero-switch-a from .e5-song-service, with A's watcher stopped.
# Waits for the running phase to end by itself on a known failure, points the service link at the new folder,
# puts 121d0 and 1a96d first in the next phase and starts the watcher, which does the launch and all its checks.
# The launch pin does not change: only the service tree does.
# If it stops before "switched": check the service link first. If it already names the new folder, link it back to
# ../service-a74b30b-flow. Then start the watcher as usual.
# After "switched", if the watcher did not launch, follow the notes at the top of watch-chain.sh.
# To go back before a launch: if the songs' release was committed, put both back in stock-holds.json, commit, push and
# remove the unlaunched new phase folder. Then link the old folder, put the old tree in watch-a.pins and remove both
# songs from the state file.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"; S=$HOME/.local/state/aerobeat/watch-a H=dgx-spark-a
C='~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'
PIN=cae8f4e60e59e614324f1625416d771c816a34d98e1f1559039d022ba80997f9
OLD=539a7a9a2d2e23eaf7ad66ae602ca146d132f6f8bc1ca7fec7579b5e6c9d3dd4
TREE=5bd82d1b3c58e625d435fa84f5beed055eafcc4f1f2f1c6a0b5fe8821703837f
if systemctl --user is-active --quiet aero-chain-a; then echo "stop the watcher first" >&2; exit 1; fi
read -r O PID PICK <"$S"; [[ $O =~ ^p[0-9]+$ && $PID =~ ^[0-9]+$ ]]; [[ $(<"$S.pins") == "$PIN $OLD" ]]
echo "waiting for $O $PID"
./auto-relaunch.sh a $O $PID $PIN $OLD dry
ssh $H "set -e; cd $C; test \$(readlink service) = ../service-a74b30b-flow; test ! -e p$(( ${O#p} + 1 ))
test \$(cd ../service-a74b30b-cover-flow; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1) = $TREE
ln -sfn ../service-a74b30b-cover-flow service; date"
echo "$PIN $TREE" >"$S.pins"; printf '%s\n' 121d0 1a96d >>"$S.retried"
echo "$O $PID ${PICK:+$PICK }121d0=p80:cover 1a96d=p52:cover" >"$S.new"; mv "$S.new" "$S"; echo switched
systemctl --user reset-failed aero-chain-a 2>/dev/null || true
systemd-run --user --unit=aero-chain-a --working-directory="$(git rev-parse --show-toplevel)" -p Restart=on-abnormal -p RestartSec=10 \
 -p StartLimitIntervalSec=600 -p StartLimitBurst=3 -p MemoryMax=256M -p MemorySwapMax=0 bash "$PWD/watch-chain.sh" a
