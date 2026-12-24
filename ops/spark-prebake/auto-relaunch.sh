#!/bin/bash
# Pico: auto-relaunch.sh a|c OLD_PHASE SUPERVISOR_PID PIN [dry]
# Waits for one phase to end, holds its failed song, launches the next phase, then exits.
# It relaunches at most once and only for known single-song failures. Anything else
# exits non-zero without launching, so the Lead decides.
set -euo pipefail
L=$1 O=$2 PID=$3 PIN=$4 DRY=${5:-}
[[ $L =~ ^[ac]$ && $O =~ ^p[0-9]+$ && $PID =~ ^[0-9]+$ && $PIN =~ ^[0-9a-f]{64}$ ]]
H=dgx-spark-$L N=p$(( ${O#p} + 1 )); cd "$(dirname "$(readlink -f "$0")")"
C='~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'
ssh -o ServerAliveInterval=30 $H "tail --pid=$PID -s 5 -f /dev/null"
BAD=$(ssh $H "cd $C/$O && test ! -e STOP && python3 -B - $L" <<'Y'
import json,re,sys
log=open('supervise.log').read().splitlines()
assert '"event": "done"' in log[-1] and json.loads(log[-1])['reason']=='worker-failure', log[-1]
rows=[json.loads(l) for l in open('pilot-0.jsonl')]
assert rows[-1]['status']=='failed' and all(r['status']=='staged' for r in rows[:-1]), 'held or unexpected rows: Lead must review'
m=rows[-1]['mapId']; err=[l for l in log if l.startswith('Error: Stage ')]
assert re.fullmatch('[0-9a-f]{1,16}',m) and len(err)==1, err
known=[r'Rulebook Mixed needs 1 eligible real section anchor before the final 30 seconds; found 0',
       r'Musical variants require valid unchanged authored package hashes: package\[[0-4]\]: (flow|prototype)_content_hash_mismatch, hash mismatch']
# Canary code on C must hold these itself, so there it is a defect, not a routine hold.
if sys.argv[1]=='a': known.append(r'chart failed sanity: \w+/\w+: notes end at [\d.]+s, audio ends at [\d.]+s;')
assert any(re.match(f'Error: Stage {m}: generation_failed: '+k,err[0]) for k in known), 'unknown failure: '+err[0]
print(err[0],file=sys.stderr); print(m)
Y
)
echo "$H $O ended on $BAD; next $N"
[[ -z $DRY ]] || exit 0
exec 9>"$XDG_RUNTIME_DIR/aerobeat-relaunch.lock"; flock 9
git pull -q --ff-only; git diff --quiet f01afca -- next-suffix.py
python3 - "$BAD" <<'Y'
import json,sys
p='stock-holds.json'; s=set(json.load(open(p))); s.add(sys.argv[1])
json.dump(sorted(s),open(p,'w')); print('holds',len(s))
Y
git commit -qm "Hold $BAD after Spark ${L^^} $O" -- stock-holds.json; git push -q
scp -q next-suffix.py stock-holds.json relaunch.sh $H:/tmp/
flock -u 9
ssh $H "bash /tmp/relaunch.sh $L $O $N $BAD $PIN; date; sleep 100; cd $C; readlink service; ps -eo pid,ppid,pgid,sid,etime,args | grep -E 'Bu supervise.py|pilot.mjs' | grep -v grep | cut -c1-100; cat $N/pilot-0.jsonl | cut -c1-60; stat -c %y $N/pilot-0.jsonl"
