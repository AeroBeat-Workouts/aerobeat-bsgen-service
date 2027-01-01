#!/bin/bash
# Pico: switch-now.sh a|c OLD_PHASE SUPERVISOR_PID [check|resume]. Run it from .e5-song-service only.
# Planned switch from the old converter (cg17) to flow (f97b310), without waiting for the phase to fail.
# The current song finishes, then the next phase starts with the unprocessed songs on flow and gets a watcher.
# "check" runs every check and changes nothing on the Spark's phases or link.
# First stop this Spark's aero-switch or aero-chain service. To start that service again ("the old service" below):
#   R=/home/derrick/.dsh/projects/aerobeat/.e5-song-service
#   C waiting to switch: systemd-run --user --unit=aero-switch-c --working-directory=$R -p MemoryMax=256M \
#     -p MemorySwapMax=0 bash $R/ops/spark-prebake/tempo-switch.sh c flow
#   Otherwise: the aero-chain command at the end of this script.
# If it stops before printing "stopping", start the old service again, unless the phase had already ended as intake-stop.
# If it stops later, look at the service link, the newest phase folder and the running supervisor:
# - Phase still running, no STOP: after a dropped connection wait 15 minutes and look again, then start the old service.
# - Phase still running with STOP: wait for it to end, then use the matching case below.
# - Phase ended by itself: remove STOP if present and start the old service with the old state file. If the last error
#   is "No unique queued job or intake closed" and STOP was set, the song is fine: release its hold later.
# - Ended as intake-stop, nothing launched: wait 2 minutes, in case a launch is still under way. If the new folder has no
#   supervise.log, remove it. Commit stock-holds.json if it changed, and bring the branch level with origin.
#   Keep STOP and run this script again with "resume".
# - New folder has a supervise.log: it launched. Follow "Launched but unwatched" in tempo-switch.sh, but keep the
#   state file's old third field.
set -euo pipefail
L=$1 O=$2 PID=$3 MODE=${4:-go}
[[ $L =~ ^[ac]$ && $O =~ ^p[0-9]+$ && $PID =~ ^[0-9]+$ && $MODE =~ ^(go|check|resume)$ ]]
H=dgx-spark-$L N=p$(( ${O#p} + 1 )) S=$HOME/.local/state/aerobeat/watch-$L; cd "$(dirname "$(readlink -f "$0")")"
C='~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'
OPIN=8003871ca9021b57b52ccaf72e0deed74635513883f1c94cc477857526c6d977 OTREE=ca662122be3f5347bb84c5ee36e43c3255714e443062dd0088a4aa1cca1cf6fd
PIN=4db809161df699037106a7df148ae4499564e46c548c29cede9d31a1cbbb55ce TREE=539a7a9a2d2e23eaf7ad66ae602ca146d132f6f8bc1ca7fec7579b5e6c9d3dd4
if [[ $MODE != check ]] && { systemctl --user is-active --quiet aero-chain-$L || systemctl --user is-active --quiet aero-switch-$L; }; then echo "stop its service first" >&2; exit 1; fi
read -r SO SP PICK <"$S"; [[ $SO == "$O" && $SP == "$PID" ]]; test ! -e "$S.pins"
exec 9>"$XDG_RUNTIME_DIR/aerobeat-relaunch.lock"; flock 9
git pull -q --ff-only; git diff --quiet 713c535 -- next-suffix.py; git diff --quiet HEAD -- .
if [[ $MODE != resume ]]; then
ssh $H "cd $C && kill -0 $PID && test \$(cat $O/supervise.pid) = $PID && test ! -e $O/STOP && test ! -e $N"
# Check everything while the phase still runs, so a wrong value never leaves the Spark idle.
ssh $H "T() { cd \$1; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1; }; cd $C; test \$(readlink service) = ../service-a74b30b-cg17 &&
 test \$(T service/) = $OTREE && test \$(T ../service-a74b30b-flow/) = $TREE && test \$(cd $O; sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum | cut -d' ' -f1) = $OPIN &&
 test \$(readlink ../service-a74b30b-flow/node_modules/@aerobeat/web-content-authoring) = ../../../../web-content-authoring-f97b310 &&
 test \$(T ../../web-content-authoring-f97b310/) = c579373d6d4bd4a7109b5193c7d7b6626a5034aa5d4f048af845311e61b7edb9"
scp -q tempo-pilot.py $H:/tmp/
ssh $H "set -e; D=\$(mktemp -d); cp $C/$O/{*.mjs,*.py,launch.sh} \$D; python3 -B /tmp/tempo-pilot.py \$D flow; cd \$D; test \$(sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum | cut -d' ' -f1) = $PIN; rm -r \$D; echo checks ok"
[[ $MODE != check ]] || exit 0
echo stopping
# A STOP in a song's first seconds makes a good song fail, so wait until one is 10 to 30 seconds in.
ssh -o ServerAliveInterval=30 $H "cd $C/$O; for i in \$(seq 900); do a=\$(( \$(date +%s) - \$(stat -c %Y pilot-0.jsonl) )); if (( a >= 10 && a <= 30 )); then kill -0 $PID && touch STOP && date; exit; fi; sleep 1; done; exit 1"
ssh -o ServerAliveInterval=30 $H "timeout 1200 tail --pid=$PID -s 2 -f /dev/null"
fi
HELD=$(ssh $H "cd $C/$O && python3 -B -" <<'Y'
import json
log=open('supervise.log').read().splitlines()
assert json.loads(log[-1]).get('event')=='done' and json.loads(log[-1])['reason']=='intake-stop', log[-1]
rows=[json.loads(l) for l in open('pilot-0.jsonl')]
held=[r['mapId'] for r in rows if r['status']=='held' and r['reason'] in ('notes_past_audio','no_notes')]
assert rows and sum(r['status']=='staged' for r in rows)+len(held)==len(rows), 'unexpected rows: Lead must review'
print(','.join(held) or '-')
Y
)
[[ $HELD =~ ^(-|[0-9a-f,]+)$ ]]; echo "$H $O stopped as planned; held: $HELD"
python3 - "$HELD" <<'Y'
import json,sys
p='stock-holds.json'; s=set(json.load(open(p))); s|=set(sys.argv[1].replace('-','').split(','))-{''}
json.dump(sorted(s),open(p,'w')); print('holds',len(s))
Y
git diff --quiet -- stock-holds.json || { git commit -qm "Hold late songs from Spark ${L^^} $O" -- stock-holds.json; git push -q; }
scp -q next-suffix.py tempo-pilot.py stock-holds.json $H:/tmp/
ssh -o ServerAliveInterval=30 $H "bash -s $L $O $N $PIN $TREE" <<'R' | tee "$S.out" || true
set -eu; umask 077; L=$1 O=$2 N=$3 PIN=$4 TREE=$5
cd ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64
[ "$(df --output=avail -BG . | tail -1 | tr -dc 0-9)" -ge 100 ]
ln -sfn ../service-a74b30b-flow service
test "$(cd service/; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1)" = $TREE
python3 -B /tmp/next-suffix.py . $O $N /tmp/stock-holds.json
python3 -B /tmp/tempo-pilot.py $N flow
cd $N; test "$(sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum | cut -d' ' -f1)" = $PIN; echo tree and pin ok; sha256sum assigned.json
export IQ566_STAGE_BATCH=$L CHART_BUCKET=aerobeat-charts-843645575621
bash launch.sh offline; bash launch.sh cleared "$(cat gpu-claim)"; date
R
P=$(sed -nE 's/^started supervisor ([0-9]+)$/\1/p' "$S.out")
[[ $P =~ ^[0-9]+$ ]] || { echo "no confirmed launch after $O: Lead must review" >&2; exit 1; }
# A pending retry is kept: it goes first in the phase after next.
echo "$PIN $TREE" >"$S.pins"; echo "$N $P $PICK" >"$S.new"; mv "$S.new" "$S"; flock -u 9
systemctl --user reset-failed aero-chain-$L 2>/dev/null || true
systemd-run --user --unit=aero-chain-$L --working-directory="$(git rev-parse --show-toplevel)" -p Restart=on-abnormal -p RestartSec=10 \
 -p StartLimitIntervalSec=600 -p StartLimitBurst=3 -p MemoryMax=256M -p MemorySwapMax=0 bash "$PWD/watch-chain.sh" $L
echo "$L $N on flow, watcher started"
