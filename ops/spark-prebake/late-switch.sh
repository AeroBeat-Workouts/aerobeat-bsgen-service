#!/bin/bash
# Pico: late-switch.sh. One-time: Spark A cuts late notes from its next phase on (Derrick, Dec 30: "cut the notes").
# Run as user service aero-switch-a from .e5-song-service, with A's watcher stopped.
# Waits for the running phase to end by itself on a known failure, links the new service folder, adds the songs in
# ~/.local/state/aerobeat/late-picks-a (if that file exists) to the state file, and starts the watcher, which launches.
# If it stops before "switched": link service back to ../service-a74b30b-cover-flow if needed, then start the watcher.
# After "switched", if nothing launched, follow the notes at the top of watch-chain.sh.
# To go back: link ../service-a74b30b-cover-flow and put the old tree in watch-a.pins, at a phase end.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"; D=$HOME/.local/state/aerobeat; S=$D/watch-a H=dgx-spark-a
C='~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'
PIN=c5f69e2ae7993351190ab8b892feebb31d551006e4413eb6aa2cb8e28b3a3f7a
OLD=5bd82d1b3c58e625d435fa84f5beed055eafcc4f1f2f1c6a0b5fe8821703837f
TREE=7eeab20e2186e87afbacc57c49ecfb7d96067592883011b2a75abfcd7473f0e9
if systemctl --user is-active --quiet aero-chain-a; then echo "stop the watcher first" >&2; exit 1; fi
read -r O PID PICK <"$S"; [[ $O =~ ^p[0-9]+$ && $PID =~ ^[0-9]+$ ]]; [[ $(<"$S.pins") == "$PIN $OLD" ]]
echo "waiting for $O $PID"
./auto-relaunch.sh a $O $PID $PIN $OLD dry
ssh $H "set -e; cd $C; test ! -e p$(( ${O#p} + 1 ))
test \$(cd ../service-a74b30b-trim-flow; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1) = $TREE
ln -sfn ../service-a74b30b-trim-flow service; date"
echo "$PIN $TREE" >"$S.pins"
if [[ -s $D/late-picks-a ]]; then echo "$O $PID ${PICK:+$PICK }$(<"$D/late-picks-a")" >"$S.new"; mv "$S.new" "$S"; mv "$D/late-picks-a" "$D/late-picks-a.used"; fi
echo switched
systemctl --user reset-failed aero-chain-a 2>/dev/null || true
systemd-run --user --unit=aero-chain-a --working-directory="$(git rev-parse --show-toplevel)" -p Restart=on-abnormal -p RestartSec=10 \
 -p StartLimitIntervalSec=600 -p StartLimitBurst=3 -p MemoryMax=256M -p MemorySwapMax=0 bash "$PWD/watch-chain.sh" a
