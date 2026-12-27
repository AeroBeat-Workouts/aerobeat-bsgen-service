#!/bin/bash
# Pico: extend-phase.sh a|c OLD_PHASE SUPERVISOR_PID PIN SERVICE_TREE LIST.json
# One planned stop to add LIST.json to the end of the current list. The current song finishes,
# then the new phase starts with the unprocessed songs, followed by the new ones. The converter does not change.
# Commit the list first, named <anything>-a.json or <anything>-c.json for its Spark. Run well before the current list ends:
# an empty list cannot be extended. PIN and TREE are in watch-<spark>.pins, or watch-chain.sh if that file does not exist.
# Stop this Spark's watcher first. After the launch, write "<new phase> <new pid> <old third field, unchanged>" to the
# state file and start the watcher as in tempo-switch.sh. Any other ending: no launch. Then look before acting:
# - Phase still running, no STOP: after a dropped connection wait 15 minutes and look again. Restart the watcher.
# - Phase ended by itself: remove STOP if present, restart the watcher with the old state, extend the next phase.
# - Ended as intake-stop, nothing launched: keep STOP, remove the new folder only if it has no supervise.log, and run
#   a copy of this script in this folder without the lines from "kill -0 $PID && test" to "tail --pid".
# - New folder has a supervise.log: it launched. Write the state file with the pid from its supervise.pid.
set -euo pipefail
L=$1 O=$2 PID=$3 PIN=$4 TREE=$5 LIST=$6
[[ $L =~ ^[ac]$ && $O =~ ^p[0-9]+$ && $PID =~ ^[0-9]+$ && $PIN =~ ^[0-9a-f]{64}$ && $TREE =~ ^[0-9a-f]{64}$ && $LIST =~ ^[a-z0-9-]+-$L\.json$ ]]
H=dgx-spark-$L N=p$(( ${O#p} + 1 )); cd "$(dirname "$(readlink -f "$0")")"
C='~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'
if systemctl --user is-active --quiet aero-watch-$L-$O || systemctl --user is-active --quiet aero-chain-$L || systemctl --user is-active --quiet aero-switch-$L; then echo "stop the watcher first" >&2; exit 1; fi
exec 9>"$XDG_RUNTIME_DIR/aerobeat-relaunch.lock"; flock 9
git pull -q --ff-only; git diff --quiet f01afca -- next-suffix.py; git diff --quiet HEAD -- .; git ls-files --error-unmatch $LIST >/dev/null
scp -q next-suffix.py append-list.py stock-holds.json $LIST $H:/tmp/
ssh $H "cd $C && kill -0 $PID && test \$(cat $O/supervise.pid) = $PID && test ! -e $O/STOP && test ! -e $N"
# Check everything while the phase still runs, so a wrong value or list never leaves the Spark idle.
ssh $H "cd $C && test \$(cd service/; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1) = $TREE &&
 test \$(cd $O; sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum | cut -d' ' -f1) = $PIN && nice -n19 python3 -B /tmp/append-list.py . check /tmp/stock-holds.json /tmp/$LIST"
# A STOP in a song's first seconds makes a good song fail, so wait until one is 10 to 30 seconds in.
ssh $H "cd $C/$O; for i in \$(seq 900); do a=\$(( \$(date +%s) - \$(stat -c %Y pilot-0.jsonl) )); if (( a >= 10 && a <= 30 )); then kill -0 $PID && touch STOP && date; exit; fi; sleep 1; done; exit 1"
ssh -o ServerAliveInterval=30 $H "timeout 1200 tail --pid=$PID -s 2 -f /dev/null"
HELD=$(ssh $H "cd $C/$O && python3 -B -" <<'Y'
import json
log=open('supervise.log').read().splitlines()
assert json.loads(log[-1]).get('event')=='done' and json.loads(log[-1])['reason']=='intake-stop', log[-1]
rows=[json.loads(l) for l in open('pilot-0.jsonl')]
held=[r['mapId'] for r in rows if r['status']=='held' and r['reason']=='notes_past_audio']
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
scp -q stock-holds.json $H:/tmp/
flock -u 9
ssh $H "bash -s $L $O $N $PIN $TREE $LIST" <<'R'
set -eu; umask 077; L=$1 O=$2 N=$3 PIN=$4 TREE=$5 LIST=$6
cd ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64
[ "$(df --output=avail -BG . | tail -1 | tr -dc 0-9)" -ge 100 ]
test "$(cd service/; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1)" = $TREE
python3 -B /tmp/next-suffix.py . $O $N /tmp/stock-holds.json
python3 -B /tmp/append-list.py . $N /tmp/stock-holds.json /tmp/$LIST
cd $N; test "$(sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum | cut -d' ' -f1)" = $PIN; echo tree and pin ok; sha256sum assigned.json
export IQ566_STAGE_BATCH=$L CHART_BUCKET=aerobeat-charts-843645575621
bash launch.sh offline; bash launch.sh cleared "$(cat gpu-claim)"; date
R
