#!/bin/bash
# Pico: auto-relaunch.sh a|c OLD_PHASE SUPERVISOR_PID PIN SERVICE_TREE [dry]
# Waits for one phase to end, holds its failed song, launches the next phase, then exits.
# It relaunches at most once, for known single-song failures, or for one network error if
# a connectivity probe passes and fewer than 2 phases started here in the past hour. Anything else
# exits non-zero without launching, so the Lead decides. So does a second BeatSaver timeout within an hour.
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
import json,re,subprocess,sys,tempfile,time,urllib.request
from datetime import datetime
from pathlib import Path
log=open('supervise.log').read().splitlines()
assert '"event": "done"' in log[-1] and json.loads(log[-1])['reason']=='worker-failure', log[-1]
rows=[json.loads(l) for l in open('pilot-0.jsonl')]
# Held rows are normal under hold-and-continue: the phase carried on by itself.
held=[r['mapId'] for r in rows if r['status']=='held' and r['reason'] in ('notes_past_audio','no_notes') and re.fullmatch('[0-9a-f]{1,16}',r['mapId'])]
assert rows[-1]['status']=='failed' and sum(r['status']=='staged' for r in rows)+len(held)==len(rows)-1, 'unexpected rows: Lead must review'
m=rows[-1]['mapId']; nojob='AssertionError [ERR_ASSERTION]: No unique queued job or intake closed'
err=[l for l in log if l.startswith('Error: Stage ') or l==nojob]
# A dropped connection, failed lookup or BeatSaver timeout is not a song fault. It must be the only error in the log.
beat='Error: The operation was aborted due to timeout'
net=[l for l in log if l in ('Error [TimeoutError]: socket hang up',beat) or l.startswith('Error: getaddrinfo EAI_AGAIN ')]
net=len(net)==1 and net==[l for l in log if re.match(r'\w*Error\b.*: ',l)]
if net:
 err=['Network error: '+l for l in log if re.match(r'\w*Error\b.*: ',l)]
 starts=[json.loads(l)['et'] for f in Path('..').glob('p*/supervise.log') for l in f.open() if l.startswith('{"event": "start"')]
 recent=sum(datetime.fromisoformat(t).timestamp()>time.time()-3600 for t in starts)
 assert recent<2, f'network error after {recent} launches in the past hour'
 if beat in log:
  ends=[json.loads(t[-1])['et'] for t in (f.read_text().splitlines() for f in Path('..').glob('p*/supervise.log')) if beat in t and '"event": "done"' in t[-1]]
  late=sum(datetime.fromisoformat(t).timestamp()>time.time()-3600 for t in ends)
  assert late<2, f'{late} BeatSaver timeouts in the past hour: hold the song and tell the Coordinator'
assert re.fullmatch('[0-9a-f]{1,16}',m) and len(err)==1, err
known=[r'Rulebook Mixed needs 1 eligible real section anchor (?:before the final 30 seconds|after knee priority); found 0',
       r'Lane rulebook cannot fit an outward/return route around higher-priority windows and genuine moments: candidates=\d+ accepted=\d+$',
       r'Musical variants require valid unchanged authored package hashes: package\[[0-4]\]: (flow|prototype)_content_hash_mismatch, hash mismatch']
# Hold-and-continue code must hold late songs itself, so there a late song ending the phase is a defect.
if 'timingOnly' in Path('gpu-split.mjs').read_text(): known=known[:2]
else:
 assert not held, 'held rows without hold-and-continue code'
 known.append(r'chart failed sanity: \w+/\w+: notes end at [\d.]+s, audio ends at [\d.]+s;')
# A short song can have a difficulty without notes, and the generator refuses it with this text. In a song of a
# minute or more that points to a generator fault, so it stays unknown.
known.append(r'bsgen run failed: .*ValueError: no notes for [^:]+ in a [1-5]?\d s song')
# The log cuts a cover failure off before its cause, so open the song's cover again. Hold the song only if the
# image library cannot identify that file. A readable cover, a new song version or any other error is unknown.
cover=re.match(rf'Error: Stage {m}: generation_failed: Command failed: (/\S+/python) (/\S+/src/pipeline/bake-cover\.py) ',err[0])
if cover and not net:
 def fetch(url): return urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'curl/8'}),timeout=60).read()
 live=[v for v in json.loads(fetch(f'https://api.beatsaver.com/maps/id/{m}'))['versions'] if v['state']=='Published']
 row=[r for r in map(json.loads,open('eligible.jsonl')) if r['mapId']==m]
 assert len(live)==len(row)==1 and row[0].get('sourceVersionHash') in (None,live[0]['hash']), 'cover check: song changed'
 with tempfile.NamedTemporaryFile(suffix='.zip') as z:
  z.write(fetch(live[0]['downloadURL'])); z.flush()
  run=subprocess.run(['nice','-n19',cover[1],'-B','-c',"import runpy,sys; runpy.run_path(sys.argv[1])['artwork'](sys.argv[2])",cover[2],z.name],capture_output=True,text=True,timeout=60)
 last=(run.stderr.strip().splitlines() or [''])[-1]
 assert run.returncode==1 and last.startswith('PIL.UnidentifiedImageError: cannot identify image file'), 'cover check: '+(last or 'cover is readable')
 err=[f'Error: Stage {m}: generation_failed: unreadable cover image']; known=['unreadable cover image$']
# The same message covers closed intake, so it counts as a single-song failure only while intake was open.
# Usually the song was updated on BeatSaver after it was queued.
if err[0]==nojob:
 end=datetime.fromisoformat(json.loads(log[-1])['et']).timestamp()
 assert end<json.load(open('window.json'))['intake']-60, 'intake closed: '+err[0]
elif not net: assert any(re.match(f'Error: Stage {m}: generation_failed: '+k,err[0]) for k in known), 'unknown failure: '+err[0]
n=int(Path.cwd().name[1:])
staged=[sum('"staged"' in l for l in open(f'../p{k}/pilot-0.jsonl')) for k in (n,n-1,n-2)]
assert max(staged)>=int(sys.argv[1]), f'three short phases in a row: {staged}'
print(m,','.join(held) or '-',re.sub(r'bsgen run failed: .*(?=ValueError: no notes for )','',err[0])[:240])
Y
)
read -r BAD HELD CAUSE <<<"$BAD"; [[ $BAD =~ ^[0-9a-f]{1,16}$ ]]
echo "$H $O ended on $BAD; next $N; held earlier: $HELD; $CAUSE"
if [[ $CAUSE == 'Network error: '* ]]; then
 ssh $H 'for i in 1 2 3 4 5 6; do for u in https://dynamodb.us-east-1.amazonaws.com https://api.beatsaver.com/maps/id/1c2fd; do
  curl -sf -o /dev/null -m 15 $u || { echo "probe $i failed: $u"; exit 1; }; done; sleep 2; done; echo "network probe ok"'
fi
[[ -z $DRY ]] || exit 0
exec 9>"$XDG_RUNTIME_DIR/aerobeat-relaunch.lock"; flock 9
git pull -q --ff-only; git diff --quiet 713c535 -- next-suffix.py
python3 - "$BAD" "$HELD" <<'Y'
import json,sys
p='stock-holds.json'; s=set(json.load(open(p))); s|={sys.argv[1],*sys.argv[2].replace('-','').split(',')}-{''}
json.dump(sorted(s),open(p,'w')); print('holds',len(s))
Y
# Nothing to commit when a refused launch is run again: its hold is already recorded.
git diff --quiet -- stock-holds.json || git commit -qm "Hold $BAD after Spark ${L^^} $O" -- stock-holds.json; git push -q
scp -q next-suffix.py stock-holds.json relaunch.sh $H:/tmp/
flock -u 9
ssh $H "bash /tmp/relaunch.sh $L $O $N $BAD $PIN $TREE"
echo "$(TZ=America/New_York date '+%F %-I:%M:%S %p ET') $H $O -> $N held $BAD (held earlier: $HELD): $CAUSE" >>auto-relaunch.log
git add auto-relaunch.log; git commit -qm "Log automatic Spark ${L^^} relaunch $N" -- auto-relaunch.log; git push -q
ssh $H "sleep 100; cd $C; readlink service; ps -eo pid,ppid,pgid,sid,etime,args | grep -E 'Bu supervise.py|pilot.mjs' | grep -v grep | cut -c1-100; cat $N/pilot-0.jsonl | cut -c1-60; stat -c %y $N/pilot-0.jsonl"
