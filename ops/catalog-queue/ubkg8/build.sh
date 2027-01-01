#!/usr/bin/env bash
# ubkg8 publish build (bb75 GO 11:47 AM ET Jan 1): converter obp-415faeb, rules backend3-ubkg8.mjs, pins from the ubkg8 re-screen. Based on: 2ggmz backfill build on Spark A = af9-aa3 build.sh with: prelude a-prelude.py (A archive, 90 GiB floor);
# pins = clean charts (first==[] and hold==[]) of screen.jsonl for ids in $1; converter obp-415faeb; A scope 384M, core 4.
# Stage ~/aerobeat-originals-stage-backfill-20261230 on A. SET2_CHECK re-screens each chart and asserts the same hold/corrections.
set -euo pipefail; umask 077
cd ~/.dsh/projects/aerobeat; z=.e5-recovery/z5u1d; o=.e5-recovery/originals-publish; W=$o/backfill-20261230; R=.e5-recovery/ubkg8-rescreen
exec 8>$R/build.lock; flock -n 8 || exit 75
s1=$({ sed '/BARE_9_15/,$d' $o/build.mjs; sed -n '9,15p' $z/bare.mjs; git -C .e5-song-service show c96786b:src/pipeline/convert.js | sed -n '106,130p'; sed '1,/SERVICE_106_130/d' $o/build.mjs; })
s2=$(node --input-type=module -e '
const [s1,mod]=process.argv.slice(1);
const subs=[["import {prepare","import {originalDifficultyMetadata,prepare"],[/const version=.*;/,"const fields=originalDifficultyMetadata(b,d);"],["difficulty:level,","...fields,"],[/beatMapFormatMajor:major,.*noteJumpMovementSpeed:b._noteJumpMovementSpeed,/,"notePalette:null,"],["assert.equal(d.difficulty,level)","assert.equal(d.difficulty,fields.difficulty)"],["// SET2_CHECK","{const st=strict(decode(db),pkg,fields.difficulty,i,b,m,d);assert.deepEqual([...st.hold].sort(),[...c.hold].sort(),\x27hold\x27);assert.deepEqual(st.corrections,c.corrections,\x27corrections\x27);}"]];
let s=s1;for(const [a,b] of subs){const n=typeof a==="string"?s.split(a).length-1:(s.match(new RegExp(a,"g"))||[]).length;if(n!==1)throw new Error("substitution count "+n+" for "+a);s=s.replace(a,b);}
process.stdout.write(mod+"\n"+s);' "$s1" "$(<$R/backend3-ubkg8.mjs)")
pins=$(jq -sc --slurpfile ids "$1" '($ids[0]|map({(.[0]):1})|add) as $w|[.[]|select($w[.id] and .status=="candidate" and ((.first==[] and .hold==[]) or (env.D2ALLOW=="1" and ((.first+.hold)-["timingReview","tempoReview"])==[])))]|group_by(.id)|map([.[0].id,.[0].hash,map({level,packageHash,infoHash,chartHash,hold,corrections,set:"s2"})])' $R/screen.jsonl)
echo "songs $(jq length <<<"$pins") charts $(jq 'map(.[2]|length)|add' <<<"$pins")" >&2
X=/home/derrick/aerobeat-prebake/xyquq5-ac7b558
{ cat $W/a-prelude.py
  printf '%s\n' "scripts={'s2':($(jq -Rs . <<<"$s2"),'$X/obp-415faeb')}" "script=None" "stop_on_fail=True" "pins=$pins" "stage_name='aerobeat-originals-stage-ubkg8-20270101'"
  cat $o/driver.py; } \
 | ssh dgx-spark-a "set -e; umask 077; test \"\$(tailscale ip -4)\" = 100.100.104.55; test -f $X/obp-415faeb/node_modules/@aerobeat/web-content-authoring/src/converter.js; ${ORIG_ROOT:+export ORIG_ROOT=$ORIG_ROOT;} ulimit -c 0; systemd-run --user --scope -q -p MemoryMax=384M nice -n 19 taskset -c 4 ionice -c3 env CUDA_VISIBLE_DEVICES= AWS_EC2_METADATA_DISABLED=true python3 -B -" >>$R/build.jsonl
