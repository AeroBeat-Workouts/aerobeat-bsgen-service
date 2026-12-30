#!/bin/bash
# Pico: requeue-launch.sh a|c OLD_PHASE SUPERVISOR_PID <id>=<phase>[:network] ...   Used by watch-chain.sh.
# Waits for the phase to end on a known failure, then launches the next one with the named songs first.
set -euo pipefail
L=$1 O=$2 PID=$3; shift 3; N=p$(( ${O#p} + 1 )); H=dgx-spark-$L
PIN=${PIN:-8003871ca9021b57b52ccaf72e0deed74635513883f1c94cc477857526c6d977}; [[ $PIN =~ ^[0-9a-f]{64}$ ]]
TREE=${TREE:-8fd1cef5cb5d4f71a75cb7a470508f64ceea926b41fde3ece513cf05438345ef}; [[ $TREE =~ ^[0-9a-f]{64}$ ]]
for p in "$@"; do [[ $p =~ ^[0-9a-f]{1,16}=p[0-9]+(:network|:generator|:timing|:cover)?$ ]]; done; (( $# ))
cd /home/derrick/.dsh/projects/aerobeat/.e5-song-service/ops/spark-prebake
OUT=$(./auto-relaunch.sh $L $O $PID $PIN $TREE dry); echo "$OUT"
BAD=$(sed -nE 's/^.* ended on ([0-9a-f]{1,16}); next .*/\1/p' <<<"$OUT"); HELD=$(sed -nE 's/^.*; held earlier: ([0-9a-f,-]+);.*/\1/p' <<<"$OUT")
[[ -n $BAD && -n $HELD ]]
IDS=$(printf '%s\n' "${@%%=*}")
for s in a c d; do
 # An unreachable Spark must stop here, not look like one without output.
 ALL=$(ssh dgx-spark-$s "cd ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded && find . -name '*.ready' -o -name '*.jsonl'"); [[ -n $ALL ]]
 n=$(sed 's#.*/##; s/\.[a-z]*$//' <<<"$ALL" | grep -xF "$IDS" || true); [[ -z $n ]] || { echo "has output on $s:" $n; exit 1; }; done
ssh $H 'set -eu; W=~/aerobeat-worker; cd $W; if pgrep -f "[n]ode pilot.mjs|scripts/[g]enerate.py" >/dev/null; then echo "generator busy" >&2; exit 1; fi
O=34d3b1750f575845b9c2ec5bfe1bf799505f7171dfa5f35a090e795bd5271521 N=5b4e363c47354daa1eda9adf9de9de01c0d0bb96ce4e8c4ec8f19f0b58d94399
h(){ sha256sum "$1" | cut -d" " -f1; }; F=bsgen/bsgen/rhythm.py
if [ "$(h $F)" != $N ]; then test "$(h $F)" = $O; test "$(h rhythm.py.5b4e363c)" = $N; cp -p $F rhythm.py.34d3b175; cp -p rhythm.py.5b4e363c $F.new; mv $F.new $F; fi
test "$(h $F)" = $N; echo "generator fix installed"; date'
exec 9>"$XDG_RUNTIME_DIR/aerobeat-relaunch.lock"; flock 9
git pull -q --ff-only; git diff --quiet 713c535 -- next-suffix.py; echo 'e934e003f90b2bf4264988bb047607260f8e7038d2d3eb70bab167b89cfe4895  requeue.py' | sha256sum -c --quiet
python3 - "$BAD" "$HELD" "$@" <<'Y'
import json,sys
bad,held,*picks=sys.argv[1:]; p='stock-holds.json'; s=set(json.load(open(p)))
ids={x.split('=')[0] for x in picks}; new={bad,*held.replace('-','').split(',')}-{''}
assert ids<=s and not ids&new; json.dump(sorted((s|new)-ids),open(p,'w')); print('added',sorted(new),'released',sorted(ids),'holds',len((s|new)-ids))
Y
git commit -qm "Spark ${L^^} $N: release $# songs for one approved re-queue" -- stock-holds.json; git push -q
scp -q next-suffix.py requeue.py stock-holds.json $H:/tmp/
flock -u 9
ssh $H "bash -s $L $O $N $PIN $TREE $*" <<'R'
set -eu; umask 077; L=$1 O=$2 N=$3 PIN=$4 TREE=$5; shift 5
cd ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64
[ "$(df --output=avail -BG . | tail -1 | tr -dc 0-9)" -ge 100 ]; test ! -e $O/STOP; test ! -e $N
test "$(cd service/; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1)" = $TREE
python3 -B /tmp/next-suffix.py . $O $N /tmp/stock-holds.json
python3 -B /tmp/requeue.py . $O $N /tmp/stock-holds.json "$@"
cd $N; test "$(sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum | cut -d' ' -f1)" = $PIN; echo tree and pin ok; sha256sum assigned.json
export IQ566_STAGE_BATCH=$L CHART_BUCKET=aerobeat-charts-843645575621
bash launch.sh offline; bash launch.sh cleared "$(cat gpu-claim)"; date
R
