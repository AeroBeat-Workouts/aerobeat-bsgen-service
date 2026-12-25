#!/bin/bash
# Pico: auto-relaunch.sh a|c OLD_PHASE SUPERVISOR_PID PIN SERVICE_TREE [dry]
# Waits for one phase to end, holds its failed song, launches the next phase, then exits.
# It relaunches at most once and only for known single-song failures. Anything else
# exits non-zero without launching, so the Lead decides.
# Sparks A and C only (fcb). Each watcher applies the stop rules to its own machine.
# Stops when three phases in a row each staged fewer than 5 songs. launch.sh and
# relaunch.sh check free disk, memory and code pins. Relaunches go in auto-relaunch.log.
set -euo pipefail
L=$1 O=$2 PID=$3 PIN=$4 TREE=$5 DRY=${6:-}
[[ $L =~ ^[ac]$ && $O =~ ^p[0-9]+$ && $PID =~ ^[0-9]+$ && $PIN =~ ^[0-9a-f]{64}$ && $TREE =~ ^[0-9a-f]{64}$ ]]
H=dgx-spark-$L N=p$(( ${O#p} + 1 )); cd "$(dirname "$(readlink -f "$0")")"
C='~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'
ssh -o ServerAliveInterval=30 $H "tail --pid=$PID -s 5 -f /dev/null"
BAD=$(ssh $H "cd $C/$O && test ! -e STOP && python3 -B - ${MIN_STAGED:-5}" <<'Y'
import json,re,sys
from datetime import datetime
from pathlib import Path
log=open('supervise.log').read().splitlines()
assert '"event": "done"' in log[-1] and json.loads(log[-1])['reason']=='worker-failure', log[-1]
rows=[json.loads(l) for l in open('pilot-0.jsonl')]
# Held rows are normal under hold-and-continue: the phase carried on by itself.
held=[r['mapId'] for r in rows if r['status']=='held' and r['reason']=='notes_past_audio' and re.fullmatch('[0-9a-f]{1,16}',r['mapId'])]
assert rows[-1]['status']=='failed' and sum(r['status']=='staged' for r in rows)+len(held)==len(rows)-1, 'unexpected rows: Lead must review'
m=rows[-1]['mapId']; nojob='AssertionError [ERR_ASSERTION]: No unique queued job or intake closed'
err=[l for l in log if l.startswith('Error: Stage ') or l==nojob]
assert re.fullmatch('[0-9a-f]{1,16}',m) and len(err)==1, err
known=[r'Rulebook Mixed needs 1 eligible real section anchor before the final 30 seconds; found 0',
       r'Lane rulebook cannot fit an outward/return route around higher-priority windows and genuine moments: candidates=\d+ accepted=\d+$',
       r'Musical variants require valid unchanged authored package hashes: package\[[0-4]\]: (flow|prototype)_content_hash_mismatch, hash mismatch']
# Hold-and-continue code must hold late songs itself, so there a late song ending the phase is a defect.
if 'timingOnly' in Path('gpu-split.mjs').read_text(): known=known[:2]
else:
 assert not held, 'held rows without hold-and-continue code'
 known.append(r'chart failed sanity: \w+/\w+: notes end at [\d.]+s, audio ends at [\d.]+s;')
# The same message covers closed intake, so it counts as a single-song failure only while intake was open.
# Usually the song was updated on BeatSaver after it was queued.
if err[0]==nojob:
 end=datetime.fromisoformat(json.loads(log[-1])['et']).timestamp()
 assert end<json.load(open('window.json'))['intake']-60, 'intake closed: '+err[0]
else: assert any(re.match(f'Error: Stage {m}: generation_failed: '+k,err[0]) for k in known), 'unknown failure: '+err[0]
n=int(Path.cwd().name[1:])
staged=[sum('"staged"' in l for l in open(f'../p{k}/pilot-0.jsonl')) for k in (n,n-1,n-2)]
assert max(staged)>=int(sys.argv[1]), f'three short phases in a row: {staged}'
print(m,','.join(held) or '-',err[0][:240])
Y
)
read -r BAD HELD CAUSE <<<"$BAD"; [[ $BAD =~ ^[0-9a-f]{1,16}$ ]]
echo "$H $O ended on $BAD; next $N; held earlier: $HELD; $CAUSE"
[[ -z $DRY ]] || exit 0
exec 9>"$XDG_RUNTIME_DIR/aerobeat-relaunch.lock"; flock 9
git pull -q --ff-only; git diff --quiet f01afca -- next-suffix.py
python3 - "$BAD" "$HELD" <<'Y'
import json,sys
p='stock-holds.json'; s=set(json.load(open(p))); s|={sys.argv[1],*sys.argv[2].replace('-','').split(',')}-{''}
json.dump(sorted(s),open(p,'w')); print('holds',len(s))
Y
git commit -qm "Hold $BAD after Spark ${L^^} $O" -- stock-holds.json; git push -q
scp -q next-suffix.py stock-holds.json relaunch.sh $H:/tmp/
flock -u 9
ssh $H "bash /tmp/relaunch.sh $L $O $N $BAD $PIN $TREE"
echo "$(TZ=America/New_York date '+%F %-I:%M:%S %p ET') $H $O -> $N held $BAD (held earlier: $HELD): $CAUSE" >>auto-relaunch.log
git add auto-relaunch.log; git commit -qm "Log automatic Spark ${L^^} relaunch $N" -- auto-relaunch.log; git push -q
ssh $H "sleep 100; cd $C; readlink service; ps -eo pid,ppid,pgid,sid,etime,args | grep -E 'Bu supervise.py|pilot.mjs' | grep -v grep | cut -c1-100; cat $N/pilot-0.jsonl | cut -c1-60; stat -c %y $N/pilot-0.jsonl"
