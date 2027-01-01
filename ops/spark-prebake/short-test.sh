#!/bin/bash
# Pico: short-test.sh a|c PAUSED_PHASE PIN SERVICE_TREE PINS.verified MINUTES [GENERATOR_FOLDER [REDO]]
# One test of the approved short songs (da54-5de) on a Spark whose main phase is paused. Staged only: nothing is uploaded.
# Pause the phase first with pause-phase.sh. Resume it with pause-phase.sh when this script ends, whatever the result.
# The run uses candidate-072fded/short-test/s<N>, which the upload reader never scans, and the same GPU lock as the main phase.
# A song that the chart rules refuse is recorded with its reason, and the run goes on. Any other error ends the run.
# No song starts after MINUTES. Running the script again takes only the songs that no earlier run has processed.
# A song cut off by the time limit or a network error also counts as processed: read every reason before counting refusals.
# After a dropped connection, wait until the s<N> supervisor has ended before the resume. Touch s<N>/STOP to end it early.
# GENERATOR_FOLDER, for example bsgen-duhph: use this copy in ~/aerobeat-worker instead of bsgen, for this run only, and try
# the failed songs again, after all others. Songs held without notes count as failed.
# REDO, for example 88bd,15ee1: convert exactly these songs again, whatever earlier runs did. Old results stay in their folder.
set -euo pipefail
L=$1 O=$2 PIN=$3 TREE=$4 PINS=$5 MIN=$6 GEN=${7:-bsgen} REDO=${8:--}
[[ $L =~ ^[ac]$ && $O =~ ^p[0-9]+$ && $PIN =~ ^[0-9a-f]{64}$ && $TREE =~ ^[0-9a-f]{64}$ && $MIN =~ ^[1-9][0-9]?$ && $GEN =~ ^bsgen(-[a-z0-9]+)?$ && $REDO =~ ^(-|[0-9a-f]{1,16}(,[0-9a-f]{1,16})*)$ ]]
H=dgx-spark-$L
if systemctl --user is-active --quiet aero-chain-$L || systemctl --user is-active --quiet aero-switch-$L; then echo "stop the watcher first" >&2; exit 1; fi
read -r SO _ <"$HOME/.local/state/aerobeat/watch-$L"; [[ $SO == "$O" ]]
[[ $(sha256sum <"$PINS") == 91bd9b55* ]]
jq -ce --arg s $L 'select(.spark==$s) | {mapId,status:"active",sourceVersionHash:.version}' "$PINS" | ssh $H "umask 077; cat >/tmp/short-rows.jsonl"
ssh -o ServerAliveInterval=30 $H "bash -s $L $O $PIN $TREE $MIN $GEN $REDO" <<'R'
set -eu; umask 077; L=$1 O=$2 PIN=$3 TREE=$4 MIN=$5 GEN=$6 REDO=$7
cd ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded; M=$PWD/continuous-64
test -e $M/$O/STOP; test ! -e $M/p$(( ${O#p} + 1 )); if kill -0 $(cat $M/$O/supervise.pid) 2>/dev/null; then echo "main phase still runs" >&2; exit 1; fi
test "$(cd $M/service/; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1)" = $TREE
test "$(cd $M/$O; sha256sum *.mjs *.py launch.sh stage-batch.mjs | sha256sum | cut -d' ' -f1)" = $PIN
mkdir -p short-test; cd short-test
for x in service tools vendor musical_analysis.py; do ln -sfn "$(readlink -f $M/$x)" $x; done
N=1; while [ -e s$N ]; do N=$((N+1)); done; mkdir s$N
cp -p $M/$O/{*.mjs,*.py,launch.sh,stage-batch,gpu-claim} s$N/
python3 -B - $L $N $MIN $GEN $REDO <<'Y'
import json, sys, time
from pathlib import Path
spark, new, minutes = sys.argv[1], Path('s' + sys.argv[2]), int(sys.argv[3])
done = [r for p in Path().glob('s*/pilot-0.jsonl') for r in map(json.loads, p.read_text().splitlines())]
# A song that any run has staged stays staged, whatever the order in which the files are read.
seen = {r['mapId']: r['status'] for r in sorted(done, key=lambda r: r['status'] == 'staged')}
every = [json.loads(l) for l in Path('/tmp/short-rows.jsonl').read_text().splitlines()]
redo = set() if sys.argv[5] == '-' else set(sys.argv[5].split(','))
assert redo <= {r['mapId'] for r in every}, 'a REDO song is not in the pins of this Spark'
rows = [r for r in every if (r['mapId'] in redo if redo else r['mapId'] not in seen)]
if sys.argv[4] != 'bsgen':
    if not redo:
        rows += [r for r in every if seen.get(r['mapId']) in ('failed', 'held')][::-1]
    path = new / 'launch.sh'; text = path.read_text()
    assert text.count('BSGEN_ROOT="$W/bsgen"') == 1
    path.write_text(text.replace('BSGEN_ROOT="$W/bsgen"', f'BSGEN_ROOT="$W/{sys.argv[4]}"'))
assert 0 < len(rows) <= 50, 'nothing left'
(new / 'eligible.jsonl').write_text(''.join(json.dumps(r) + '\n' for r in rows))
(new / 'assigned.json').write_text(json.dumps({'spark': spark, 'mapIds': [r['mapId'] for r in rows]}) + '\n')
start = int(time.time())
(new / 'window.json').write_text(json.dumps({'spark': spark, 'start': start, 'intake': start + minutes * 60}) + '\n')
path = new / 'stage-batch.mjs'; text = path.read_text()
old = "      log({status:'failed',mapId:row.mapId});\n      throw error;\n"
assert text.count(old) == 1
path.write_text(text.replace(old, """      log({status:'failed',mapId:row.mapId,reason:String(error.message).replace(/bsgen run failed: .*(?=ValueError: no notes for )/,'').slice(0,400)});
      if (!/^Stage [0-9a-f]+: generation_failed: (Rulebook |Lane rulebook |chart failed sanity|Musical variants require|bsgen run failed: .*ValueError: no notes for [^:]+ in a [1-5]?\\d s song)/.test(error.message)) throw error;
      continue;
"""))
print(len(rows), 'songs in', new)
Y
cd s$N; export IQ566_STAGE_BATCH=$L CHART_BUCKET=aerobeat-charts-843645575621
bash launch.sh offline; bash launch.sh cleared "$(cat gpu-claim)"; date
sleep 3; timeout $((MIN * 60 + 1000)) tail --pid="$(cat supervise.pid)" -s 2 -f /dev/null; date
tail -n1 supervise.log
python3 -B -c "
import json,collections
r=[json.loads(l) for l in open('pilot-0.jsonl')]
print(dict(collections.Counter(x['status'] for x in r)))
for x in r:
    if x['status']!='staged': print(x['mapId'],x['status'],x.get('reason','')[:200])"
R
