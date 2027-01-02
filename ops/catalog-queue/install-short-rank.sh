#!/usr/bin/env bash
# bb75 GO 7:50 + 7:54 PM ET Jan 1: one reader install, in a D park after the Spark window, before 11:20 PM ET.
#  - reader 4ffb84ec (branch feat/short-rank-first 35bfaab): short songs rank 1-47 ahead of the catalog backlog;
#    88bd 15ee1 21910 13f14 known as orders 950044-950047 on C.
#  - those 4 are copied (cp -a, manifests unchanged) from C short-test/s2/spool (never s1) into a NEW phase folder
#    C continuous-64/p0-short2 (f979: not p81 or any numbered phase). It is built under a name gpu-gap.sh does not
#    glob (.stage-p0-short2) and renamed only after the reader is installed: the old reader would KeyError on them.
#  - check: the live reader must then list exactly 21 short songs on A and 26 on C; otherwise roll back.
# Rollback: cp -p .e5-recovery/gpu-ready.before-4ffb84ec.py .e5-recovery/gpu-ready.py and rename C p0-short2 to
#   .rolledback-p0-short2 (in that order: old reader first would KeyError on p0-short2), remove the registry line.
set -euo pipefail; umask 077; cd ~/.dsh/projects/aerobeat
want=4ffb84ec5fa1655cb56e60c5b7e0693c8d16d759e6c8064c8b53669cf1239b70; S=.e5-recovery/standing55
C=~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded; ids='88bd 15ee1 21910 13f14'
h=$(TZ=America/New_York date +%H%M); (( 10#$h < 2320 )) || { echo "after 11:20 PM ET; do it tomorrow after the Daily"; exit 75; }
test -e $S/sv949.pause.parked || ! systemctl --user list-units 'aerobeat-d-standing-*' --no-legend | grep -q running || { echo "D not parked"; exit 75; }
# 1 stage the folder on C (not globbed by gpu-gap.sh)
ssh -n dgx-spark-c "set -euo pipefail; umask 077; test \"\$(tailscale ip -4)\" = 100.104.252.20; cd $C; test ! -e continuous-64/p0-short2
  rm -rf continuous-64/.stage-p0-short2; mkdir -p continuous-64/.stage-p0-short2/spool; cd continuous-64/.stage-p0-short2
  cp -p ../p0-short/gpu-claim ../p0-short/stage-batch .; test \"\$(<stage-batch)\" = c
  for i in $ids; do test -d $C/short-test/s2/spool/\$i.ready; cp -a $C/short-test/s2/spool/\$i.ready spool/
    test \"\$(head -1 spool/\$i.ready/manifest)\" = \"\$(head -1 $C/short-test/s2/spool/\$i.ready/manifest)\"
    test \"\$(sed 1d spool/\$i.ready/manifest | jq -r .pin.mapId)\" = \$i
    printf '{\"status\": \"staged\", \"mapId\": \"%s\", \"dir\": \"%s\"}\n' \$i $C/continuous-64/p0-short2/spool/\$i.ready >> pilot-0.jsonl; done
  jq -nc --arg ids '$ids' '{spark:\"c\",mapIds:(\$ids|split(\" \"))}' > assigned.json
  test \$(ls spool | wc -l) = 4; echo STAGED"
# 2 install the tested reader (reader-batch checks: D parked, no active batch, registry and live reader unchanged)
bash .e5-recovery/queue-range/reader-batch.short-rank.sh install 950044 950047 $want
# 3 publish the folder to the reader's glob
ssh -n dgx-spark-c "set -e; cd $C/continuous-64; test ! -e p0-short2; mv -T .stage-p0-short2 p0-short2; echo RENAMED"
# 4 count with the live reader, exactly as gpu-gap.sh runs it
source <(sed -n '2,9p' .e5-recovery/upload-cycle.sh)
count() { ssh dgx-spark-$1 "${guard[$1]} cd ../continuous-64; code=\$(</dev/stdin); for phase in p[0-9]*; do test -f \$phase/pilot-0.jsonl || continue; (cd \$phase; test \"\$(<gpu-claim)\" = ${claim[$1]} || exit 0; nice -n 19 taskset -c 4-9 python3 -B - $1 <<<\"\$code\"); done" < .e5-recovery/gpu-ready.py | awk '$1>=1 && $1<=47' | wc -l; }
a=$(count a) || a=ERR; c=$(count c) || c=ERR
echo "short songs seen: A $a, C $c (want 21 + 26)"
if [[ $a == 21 && $c == 26 ]]; then echo "SHORT-RANK-INSTALLED $want"; exit 0; fi
cp -p .e5-recovery/gpu-ready.before-${want:0:8}.py .e5-recovery/gpu-ready.py
ssh -n dgx-spark-c "cd $C/continuous-64; test -d p0-short2 && mv -T p0-short2 .rolledback-p0-short2 || true"
sed -i "\#/installed-950044-950047.jsonl\$#d" .e5-recovery/queue-range/reader-files.txt
echo "ROLLED-BACK (count A $a, C $c); live reader $(sha256sum .e5-recovery/gpu-ready.py | cut -c1-8)"; exit 1
