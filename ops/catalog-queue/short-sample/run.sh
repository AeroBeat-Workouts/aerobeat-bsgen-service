#!/usr/bin/env bash
# bb75 OK 10:55 PM ET Dec 31: queue the 50-song short sample (short-sample-50.json, digest SHA 62db6db1), staged only.
# Same rules as queue-range.sh: after Daily-done, 5:45 AM-11:12 PM ET outside 1:30-2:45 AM, D guard OK, create-only.
set -euo pipefail; umask 077; cd ~/.dsh/projects/aerobeat
q=.e5-recovery/short-sample; l=$HOME/.local/state/aerobeat/catalog-list; p=$q/pins-000
printf '%s  %s\n' 62db6db12465ed047ba901e2d41e5485d01b367e1aecfac1c205943763334c3c "$l/digests-short-sample.jsonl" | sha256sum -c --quiet -
export SHORT_SUMS="bbfc7511a14596b80da18236d03270b587a99e71f257dfab49dd09889506c33e 90bbeebf133108f73f2dacf07aaf9b2934e9ab0d73111863229140d4bb93d4d1"
h=$(TZ=America/New_York date +%H%M); (( 10#$h >= 545 && 10#$h < 2312 && !(10#$h >= 130 && 10#$h < 245) )) || { echo "blocked window"; exit 75; }
test -e "$HOME/.local/state/aerobeat/daily-done/$(TZ=America/New_York date +%F)" || { echo "no Daily-done"; exit 75; }
r=$(source <(sed -n '2,9p' .e5-recovery/upload-cycle.sh); source <(sed -n '3p' .e5-recovery/pair-outage.sh); s=d; g=2463859; ssh -n -o ConnectTimeout=10 dgx-spark-d "$D $(check) echo D-OK" 2>/dev/null) || true
[[ $r == D-OK ]] || { echo "deferred: D guard"; exit 75; }
[[ ! -e $p.log && ! -e $p.verified ]] || { echo "STOP prior log"; exit 4; }
cmp -s "$p.preview" <(bash $q/extension-short.sh preview "$p" "$p.log") || { echo "STOP preview mismatch"; exit 5; }
QUEUE_GO=xyquq5-create-only bash $q/extension-short.sh create "$p" "$p.log"
bash $q/result-short.sh "$p" "$p.log" "$p.verified"
echo "SHORT-SAMPLE-DONE $(wc -l < $p.verified) verified"
