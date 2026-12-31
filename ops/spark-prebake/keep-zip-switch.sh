#!/bin/bash
# Pico: keep-zip-switch.sh. One-time: Spark A keeps each song's source ZIP from its next phase on (da54-5h2).
# Run as user service aero-switch-a from .e5-song-service, with A's watcher stopped.
# Waits for the running phase to end by itself on a known failure, patches it, records the new pin and starts the watcher,
# which launches the next phase with all its checks. The service tree does not change.
# If it stops before patching (unknown failure), ask the Coordinator. If it stops after the patch but before "switched",
# run it again; do not start the watcher first.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"; S=$HOME/.local/state/aerobeat/watch-a H=dgx-spark-a
C='~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'
OLD=cae8f4e60e59e614324f1625416d771c816a34d98e1f1559039d022ba80997f9
NEW=c5f69e2ae7993351190ab8b892feebb31d551006e4413eb6aa2cb8e28b3a3f7a
TREE=5bd82d1b3c58e625d435fa84f5beed055eafcc4f1f2f1c6a0b5fe8821703837f
if systemctl --user is-active --quiet aero-chain-a; then echo "stop the watcher first" >&2; exit 1; fi
read -r O PID PICK <"$S"; [[ $O =~ ^p[0-9]+$ && $PID =~ ^[0-9]+$ ]]; [[ $(<"$S.pins") == "$OLD $TREE" ]]
echo "waiting for $O $PID"
./auto-relaunch.sh a $O $PID $OLD $TREE dry
scp -q keep-zip.py $H:/tmp/
ssh $H "set -e; cd $C; test ! -e p$(( ${O#p} + 1 )); python3 -B /tmp/keep-zip.py $O; cd $O
test \$(sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum | cut -d' ' -f1) = $NEW"
echo "$NEW $TREE" >"$S.pins"; echo switched
systemctl --user reset-failed aero-chain-a 2>/dev/null || true
systemd-run --user --unit=aero-chain-a --working-directory="$(git rev-parse --show-toplevel)" -p Restart=on-abnormal -p RestartSec=10 \
 -p StartLimitIntervalSec=600 -p StartLimitBurst=3 -p MemoryMax=256M -p MemorySwapMax=0 bash "$PWD/watch-chain.sh" a
