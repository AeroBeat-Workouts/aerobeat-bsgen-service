# usage: relaunch.sh a|c OLD NEW FAILED_ID PIN SERVICE_TREE   (same steps as every stock relaunch)
set -eu; umask 077; L=$1 O=$2 N=$3 BAD=$4 PIN=$5 TREE=$6
cd ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64
[ "$(df --output=avail -BG . | tail -1 | tr -dc 0-9)" -ge 100 ]
test ! -e $O/STOP
T=$(cd service/; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1); echo service $(readlink service) $T; test $T = $TREE
grep '"event": "done"' $O/supervise.log | grep -q '"reason": "worker-failure"'
python3 -B /tmp/next-suffix.py . $O $N /tmp/stock-holds.json
# The converter check in pilot.mjs must match the linked service tree. Changes only the first phase after a switch.
if [ -e /tmp/tempo-pilot.py ]; then case $(readlink service) in *-tempo) python3 -B /tmp/tempo-pilot.py $N tempo;; *-flow) python3 -B /tmp/tempo-pilot.py $N flow;; *) python3 -B /tmp/tempo-pilot.py $N old;; esac; fi
cd $N
python3 -B - $O $BAD <<'Y'
import json,sys
o=json.load(open(f'../{sys.argv[1]}/assigned.json'))['mapIds']; n=json.load(open('assigned.json'))['mapIds']
j=[json.loads(l)['mapId'] for l in open(f'../{sys.argv[1]}/pilot-0.jsonl') if l.strip()]
h=set(json.load(open('/tmp/stock-holds.json')))
assert sys.argv[2] in h and sys.argv[2] not in n and [x for x in o[len(j):] if x not in h]==n
print('ids ok',len(o),len(j),len(n))
Y
sha256sum assigned.json
C=$(sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum | cut -d' ' -f1); echo pin $C; test $C = $PIN
export IQ566_STAGE_BATCH=$L CHART_BUCKET=aerobeat-charts-843645575621
bash launch.sh offline; bash launch.sh cleared "$(cat gpu-claim)"
