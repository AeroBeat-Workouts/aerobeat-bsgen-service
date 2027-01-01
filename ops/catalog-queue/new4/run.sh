#!/usr/bin/env bash
# bb75 GO 9:41 PM ET Dec 30: queue 56630 56622 5661b 5664b for normal conversion (f979 digest digests-new4.jsonl).
# Same rules as queue-range.sh: after Daily-done, 5:45 AM-11:12 PM ET outside 1:30-2:45 AM, D guard OK, create-only.
set -euo pipefail; umask 077; cd ~/.dsh/projects/aerobeat
q=.e5-recovery/new4; l=$HOME/.local/state/aerobeat/catalog-list; p=$q/pins-000
printf '%s  %s\n' cb0ec0c7d2ceaf25b9d97c625bb9c6216c7d31497b80ed027017e300066fd20c "$l/digests-new4.jsonl" | sha256sum -c --quiet -
export NEW4_SUM=66c2646a3fa560bdf423a88b8cd55f12d0922d9ed6845ce4a4cf5e70a31c2e02
h=$(TZ=America/New_York date +%H%M); (( 10#$h >= 545 && 10#$h < 2312 && !(10#$h >= 130 && 10#$h < 245) )) || { echo "blocked window"; exit 75; }
test -e "$HOME/.local/state/aerobeat/daily-done/$(TZ=America/New_York date +%F)" || { echo "no Daily-done"; exit 75; }
r=$(source <(sed -n '2,9p' .e5-recovery/upload-cycle.sh); source <(sed -n '3p' .e5-recovery/pair-outage.sh); s=d; g=2463859; ssh -n -o ConnectTimeout=10 dgx-spark-d "$D $(check) echo D-OK" 2>/dev/null) || true
[[ $r == D-OK ]] || { echo "deferred: D guard"; exit 75; }
[[ ! -e $p.log && ! -e $p.verified ]] || { echo "STOP prior log"; exit 4; }
cmp -s "$p.preview" <(bash $q/extension-new4.sh preview "$p" "$p.log") || { echo "STOP preview mismatch"; exit 5; }
QUEUE_GO=xyquq5-create-only bash $q/extension-new4.sh create "$p" "$p.log"
bash $q/result-new4.sh "$p" "$p.log" "$p.verified"
echo "NEW4-DONE $(wc -l < $p.verified) verified"
# Verified file + .done in queue-range's format, so reader-batch.sh can render/install 900001-900004.
out=$HOME/.local/state/aerobeat/catalog-queue/verified; tag=catalog-verified-900001-900004; set -C
cp "$p.verified" "$out/$tag.jsonl"
python3 - "$out/$tag.done" "$(wc -l < "$p.verified")" <<'PY'
import json,sys,datetime
v=int(sys.argv[2]); assert v==4
open(sys.argv[1],'x').write(json.dumps({'first':900001,'last':900004,'verified':v,'refused':[],'finished_at':datetime.datetime.now().astimezone().isoformat(timespec='seconds')})+'\n')
PY
echo "wrote $out/$tag.jsonl and .done"
