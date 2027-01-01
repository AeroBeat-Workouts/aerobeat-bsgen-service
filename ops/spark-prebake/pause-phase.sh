#!/bin/bash
# Pico: pause-phase.sh a|c OLD_PHASE SUPERVISOR_PID PIN SERVICE_TREE check|pause|resume
# Planned pause between songs, then a resume with the songs the old phase never started. No songs are added.
# check changes nothing. pause: stop this Spark's watcher first; the current song finishes and nothing launches.
# resume: launches the next phase, writes the state file (third field kept) and starts the watcher.
# If pause fails before STOP exists, restart the watcher; after a dropped connection wait 15 minutes and look again first.
# If it fails with STOP set, let the phase end, then run resume: it repeats the clean-end check.
# If the phase did not end as intake-stop, the Lead must review.
# If resume fails: wait 2 minutes. A new folder without supervise.log can then be removed and resume run again. With supervise.log it
# launched: write the state file with the pid from its supervise.pid and start the watcher.
set -euo pipefail
L=$1 O=$2 PID=$3 PIN=$4 TREE=$5 MODE=$6
[[ $L =~ ^[ac]$ && $O =~ ^p[0-9]+$ && $PID =~ ^[0-9]+$ && $PIN =~ ^[0-9a-f]{64}$ && $TREE =~ ^[0-9a-f]{64}$ && $MODE =~ ^(check|pause|resume)$ ]]
H=dgx-spark-$L N=p$(( ${O#p} + 1 )) S=$HOME/.local/state/aerobeat/watch-$L; cd "$(dirname "$(readlink -f "$0")")"
C='~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'
if [[ $MODE != check ]] && { systemctl --user is-active --quiet aero-chain-$L || systemctl --user is-active --quiet aero-switch-$L; }; then echo "stop the watcher first" >&2; exit 1; fi
read -r SO SP PICK <"$S"; [[ $SO == "$O" && $SP == "$PID" ]]
exec 9>"$XDG_RUNTIME_DIR/aerobeat-relaunch.lock"; flock 9
git pull -q --ff-only; git diff --quiet 713c535 -- next-suffix.py; git diff --quiet HEAD -- .
# Same converter and launch-file checks before the pause and before the resume.
ssh $H "cd $C && test ! -e $N && test \$(cd service/; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1) = $TREE &&
 test \$(cd $O; sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum | cut -d' ' -f1) = $PIN"
if [[ $MODE != resume ]]; then
 ssh $H "cd $C && kill -0 $PID && test \$(cat $O/supervise.pid) = $PID && test ! -e $O/STOP"
 [[ $MODE == pause ]] || { echo checks ok; exit 0; }
 # A STOP in a song's first seconds makes a good song fail, so wait until one is 10 to 30 seconds in.
 ssh -o ServerAliveInterval=30 $H "cd $C/$O; for i in \$(seq 900); do a=\$(( \$(date +%s) - \$(stat -c %Y pilot-0.jsonl) )); if (( a >= 10 && a <= 30 )); then kill -0 $PID && touch STOP && date; exit; fi; sleep 1; done; exit 1"
 ssh -o ServerAliveInterval=30 $H "timeout 1200 tail --pid=$PID -s 2 -f /dev/null"
fi
HELD=$(ssh $H "cd $C/$O && test -e STOP && ! kill -0 $PID 2>/dev/null && python3 -B -" <<'Y'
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
if [[ $MODE == pause ]]; then ssh $H "date; grep MemAvailable /proc/meminfo"; echo "$L paused"; exit 0; fi
python3 - "$HELD" <<'Y'
import json,sys
p='stock-holds.json'; s=set(json.load(open(p))); s|=set(sys.argv[1].replace('-','').split(','))-{''}
json.dump(sorted(s),open(p,'w')); print('holds',len(s))
Y
git diff --quiet -- stock-holds.json || git commit -qm "Hold late songs from Spark ${L^^} $O" -- stock-holds.json
git push -q || { { git pull -q --rebase || { git rebase --abort; false; }; } && git push -q; } || echo "PUSH HOLDS BY HAND NOW" >&2
scp -q next-suffix.py stock-holds.json $H:/tmp/
ssh -o ServerAliveInterval=30 $H "bash -s $L $O $N $PIN $TREE" <<'R' | tee "$S.out" || true
set -eu; umask 077; L=$1 O=$2 N=$3 PIN=$4 TREE=$5
cd ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64
[ "$(df --output=avail -BG . | tail -1 | tr -dc 0-9)" -ge 100 ]
test "$(cd service/; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1)" = $TREE
python3 -B /tmp/next-suffix.py . $O $N /tmp/stock-holds.json
cd $N; test "$(sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum | cut -d' ' -f1)" = $PIN; echo tree and pin ok; sha256sum assigned.json
export IQ566_STAGE_BATCH=$L CHART_BUCKET=aerobeat-charts-843645575621
bash launch.sh offline; bash launch.sh cleared "$(cat gpu-claim)"; date
R
P=$(sed -nE 's/^started supervisor ([0-9]+)$/\1/p' "$S.out")
[[ $P =~ ^[0-9]+$ ]] || { echo "no confirmed launch after $O: Lead must review" >&2; exit 1; }
echo "$N $P $PICK" >"$S.new"; mv "$S.new" "$S"; flock -u 9
systemctl --user reset-failed aero-chain-$L 2>/dev/null || true
systemd-run --user --unit=aero-chain-$L --working-directory="$(git rev-parse --show-toplevel)" -p Restart=on-abnormal -p RestartSec=10 \
 -p StartLimitIntervalSec=600 -p StartLimitBurst=3 -p MemoryMax=256M -p MemorySwapMax=0 bash "$PWD/watch-chain.sh" $L
echo "$L $N resumed, watcher started"
