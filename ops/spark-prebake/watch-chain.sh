#!/bin/bash
# Pico: watch-chain.sh a|c. Watches phase after phase on one Spark, so each new phase has a
# watcher from launch. Runs the reviewed watcher once per phase and stops if it does not launch.
# A song lost to a dropped connection goes first in the phase after next, once.
# watch-<spark>.retried lists every song that has used its retry; it never gets another.
# State file: "<phase> <supervisor pid> [<id>=<phase>:network]". A restart resumes from it.
# With the watcher stopped, the Lead may add several approved songs there, separated by spaces. They go first in the next phase.
# If that launch is refused after their release is committed, and only if the new phase folder has no supervise.log:
# put the songs back in stock-holds.json, commit and push, remove that folder, then restart the watcher.
# If the phase did launch, do not put them back; follow the "Launched but unwatched" step in tempo-switch.sh.
# Never clear the list here without putting the songs back: they would be neither held nor queued.
# Nothing here remembers a rerun, so retire a list once it has been used.
set -euo pipefail
L=$1; [[ $L =~ ^[ac]$ ]]; cd "$(dirname "$(readlink -f "$0")")"
S=${STATE_DIR:-$HOME/.local/state/aerobeat}/watch-$L
PIN=8003871ca9021b57b52ccaf72e0deed74635513883f1c94cc477857526c6d977
TREE=ca662122be3f5347bb84c5ee36e43c3255714e443062dd0088a4aa1cca1cf6fd
# tempo-switch.sh records this Spark's launch hashes after a converter switch.
if [[ -f $S.pins ]]; then read -r PIN TREE <"$S.pins"; fi; [[ $PIN =~ ^[0-9a-f]{64}$ && $TREE =~ ^[0-9a-f]{64}$ ]]; export PIN TREE
while :; do
 [[ -f $S.retried ]]; read -r O PID PICK <"$S"; [[ $O =~ ^p[0-9]+$ && $PID =~ ^[0-9]+$ && $PICK =~ ^([0-9a-f]{1,16}=p[0-9]+(:(network|generator|timing|cover))?( |$))*$ ]]
 echo "watching $L $O $PID ${PICK:-no retry}"
 if [[ -n $PICK ]]; then ./requeue-launch.sh $L $O $PID $PICK; else ./auto-relaunch.sh $L $O $PID $PIN $TREE; fi | tee "$S.out" || true
 # Trust only a printed launch. A failed check after the launch must not leave the new phase unwatched.
 NEW=$(sed -nE 's/^started supervisor ([0-9]+)$/\1/p' "$S.out"); [[ $NEW =~ ^[0-9]+$ ]] || { echo "no launch after $O: Lead must review"; exit 1; }
 BAD=$(sed -nE 's/^.* ended on ([0-9a-f]{1,16}); next .*; Network error: .*/\1/p' "$S.out")
 NEXT=; if [[ -n $BAD ]] && ! grep -qxF "$BAD" "$S.retried"; then echo "$BAD" >>"$S.retried"; NEXT=$BAD=$O:network; fi
 echo "p$(( ${O#p} + 1 )) $NEW $NEXT" >"$S.new"; mv "$S.new" "$S"
done
