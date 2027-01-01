#!/usr/bin/env bash
# Bead qs9bc. Render, test and (optionally) install the upload reader for one queue-range batch.
# Usage: reader-batch.sh render  <first> <last>          # render + D test; prints READY-TO-INSTALL <sha256>
#        reader-batch.sh install <first> <last> <sha256>  # install that tested reader (D parked, no batch active)
# Inputs: the registry .e5-recovery/queue-range/reader-files.txt lists the verified files the live reader
#   already knows (one path per line, catalog order). The batch's verified file is
#   ~/.local/state/aerobeat/catalog-queue/verified/catalog-verified-<first>-<last>.jsonl. Its range must be in
#   .e5-song-service/ops/spark-prebake/catalog-spark.json (pull first; the automatic job commits the entry).
# Install writes the exact rendered rows to installed-<first>-<last>.jsonl (the batch's installed_rows_file),
#   appends it to the registry, and updates ~/.local/state/aerobeat/catalog-list/reader-installed.json.
# Install window: 5:45 AM to 11:20 PM ET, after today's Daily-done marker, with D parked (sv949.pause.parked).
set -euo pipefail; umask 077; cd ~/.dsh/projects/aerobeat
mode=${1:?mode}; first=${2:?first}; last=${3:?last}
[[ $first =~ ^[1-9][0-9]*$ && $last =~ ^[1-9][0-9]*$ ]] && (( first <= last ))
q=.e5-recovery/queue-range; ops=.e5-song-service/ops/spark-prebake; S=.e5-recovery/standing55
reg=$q/reader-files.txt; ver=$HOME/.local/state/aerobeat/catalog-queue/verified/catalog-verified-$first-$last.jsonl
w=$q/reader/$first-$last; mkdir -p "$w"; new=$w/gpu-ready.new.py; rows=$w/rendered-rows.jsonl
inst=$q/installed-$first-$last.jsonl
test -s "$reg"; while read -r p; do test -s "$p"; done < "$reg"
case $mode in
render)
  h=$(TZ=America/New_York date +%H%M); (( 10#$h < 130 || 10#$h >= 245 )) || { echo "quiet window 1:30-2:45 AM ET ($h)"; exit 75; }
  (cd .e5-song-service && git pull -q --rebase)
  test -s "$ver"
  # The batch range must be owned by one Spark in catalog-spark.json, or half its songs would never rank.
  jq -e --argjson a "$first" --argjson b "$last" 'any(.[]; .first <= $a and .last >= $b)' $ops/catalog-spark.json >/dev/null \
    || { echo "STOP catalog-spark.json has no range covering $first-$last"; exit 5; }
  jq -se --argjson a "$first" --argjson b "$last" 'length>0 and all(.[];.status=="verified" and .order>=$a and .order<=$b)
    and (map(.order)==(map(.order)|sort)) and (map(.mapId)|unique|length)==length' "$ver" >/dev/null || { echo "STOP bad verified file"; exit 5; }
  # Rows must be new to the reader (no song in two batches).
  jq -se --slurpfile v "$ver" '(map(.mapId)) as $old | ($v|map(.mapId)) - $old | length == ($v|length)' $(cat "$reg") >/dev/null \
    || { echo "STOP batch rows overlap rows the reader already knows"; exit 5; }
  cp "$ver" "$rows"
  mapfile -t files < "$reg"
  bash $ops/render-ready.sh "${files[@]}" "$PWD/$rows" > "$new.tmp"; mv -T "$new.tmp" "$new"
  source <(sed -n '2,9p' .e5-recovery/upload-cycle.sh); source <(sed -n '3p' .e5-recovery/pair-outage.sh); s=d; g=2463859
  { printf 'import json,sys,tempfile\nfrom pathlib import Path as P\n'
    jq -Rsr '"reader="+tojson' "$new"; jq -Rsr '"tests="+tojson' $ops/test-gpu-ready.py
    jq -Rsr '"la="+tojson' $ops/next-a.json; jq -Rsr '"lc="+tojson' $ops/next-c.json
    printf 'verified=['; for p in "${files[@]}" "$rows"; do jq -Rsr 'tojson+","' "$p"; done; printf ']\n'
    cat <<'PY'
popular=P('../../continuous-64/popular-gpu.jsonl').resolve()
with tempfile.TemporaryDirectory() as t:
    r=P(t); (r/'reader').write_text(reader); (r/'a').write_text(la); (r/'c').write_text(lc)
    vs=[]
    for i,v in enumerate(verified): (r/f'v{i}').write_text(v); vs.append(str(r/f'v{i}'))
    sys.argv=['test',str(r/'reader'),str(popular),str(r/'a'),str(r/'c'),*vs]
    exec(tests,{'__name__':'__main__'})
print('TESTS-PASS')
PY
  } > "$w/finish-test.py"
  ssh dgx-spark-d "$D $(check) cd gpu-1933b98; systemd-run --user --scope -p MemoryMax=384M nice -n 19 taskset -c 4-9 python3 -B -" < "$w/finish-test.py" > "$w/finish-test.log" 2>&1 || true
  grep -qx TESTS-PASS "$w/finish-test.log" || { echo "STOP D test failed: $(tail -3 "$w/finish-test.log" | tr '\n' ' ' | cut -c1-300)"; exit 6; }
  echo "READY-TO-INSTALL $(sha256sum "$new" | cut -d' ' -f1)";;
install)
  want=${4:?sha256}
  h=$(TZ=America/New_York date +%H%M); (( 10#$h < 2320 && 10#$h >= 545 )) || { echo "outside install hours ($h)"; exit 75; }
  test -e "$HOME/.local/state/aerobeat/daily-done/$(TZ=America/New_York date +%F)" || { echo "no Daily-done marker for today"; exit 75; }
  test -e $S/sv949.pause.parked || { echo "D not parked"; exit 75; }
  grep -qx TESTS-PASS "$w/finish-test.log"; test "$(sha256sum "$new" | cut -d' ' -f1)" = "$want"
  ssh -n -o ConnectTimeout=10 dgx-spark-d 'test ! -e ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/upload-f17ce7a/active' || { echo "D batch active"; exit 75; }
  old=$(sha256sum .e5-recovery/gpu-ready.py | cut -d' ' -f1)
  test -e .e5-recovery/gpu-ready.before-${want:0:8}.py || cp -p .e5-recovery/gpu-ready.py .e5-recovery/gpu-ready.before-${want:0:8}.py
  cp "$new" .e5-recovery/gpu-ready.py.tmp && mv -T .e5-recovery/gpu-ready.py.tmp .e5-recovery/gpu-ready.py
  test "$(sha256sum .e5-recovery/gpu-ready.py | cut -d' ' -f1)" = "$want"
  cp "$rows" "$inst.tmp" && mv -T "$inst.tmp" "$inst"
  grep -qxF "$PWD/$inst" "$reg" || echo "$PWD/$inst" >> "$reg"
  python3 - "$want" "$first" "$last" "$PWD/$inst" "$reg" "$ops/catalog-spark.json" <<'PY'
import json,hashlib,os,sys,datetime
want,a,b,inst,reg,spark=sys.argv[1:7]; a,b=int(a),int(b)
files=[l.strip() for l in open(reg) if l.strip()]
rows=[json.loads(l) for f in files for l in open(f)]
ids=sorted({r['mapId'] for r in rows}); data=open(inst,'rb').read(); ext=[json.loads(l) for l in data.splitlines()]
sp=json.load(open(spark)); owner=next(r['spark'] for r in sp if r['first']<=a and r['last']>=b)
d={'reader_sha256':want,'installed_at':datetime.datetime.now().astimezone().isoformat(timespec='seconds'),
   'ranges':[[min(r['order'] for r in rows),max(r['order'] for r in rows)]],'spark_ranges':[[r['first'],r['last'],r['spark']] for r in sp],
   'batch':[a,b],'batch_spark':owner,'accepts_batch':[a,max(r['order'] for r in ext)],
   'installed_rows_file':inst,'installed_rows':len(ext),'installed_rows_sha256':hashlib.sha256(data).hexdigest(),
   'mapIds_sha256':hashlib.sha256('\n'.join(ids).encode()).hexdigest(),'count':len(ids)}
p=os.path.expanduser('~/.local/state/aerobeat/catalog-list/reader-installed.json')
open(p+'.tmp','w').write(json.dumps(d,indent=1)+'\n'); os.replace(p+'.tmp',p); print(json.dumps(d))
PY
  echo "INSTALLED $want (was ${old:0:8})";;
*) echo "mode must be render or install"; exit 2;;
esac
