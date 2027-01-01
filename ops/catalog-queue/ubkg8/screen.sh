#!/usr/bin/env bash
# ubkg8 re-screen (converter 415faeb, rules backend3-ubkg8.mjs), offline read-only. Based on 2ggmz candidate screen (af9-aa3 screen-d.sh logic, converter 199f3098) on Spark A for scan.jsonl charts
# with no flags, limited to ids in $1 (JSON [[id,hash],...]). Appends screen.jsonl. A floor 90 GiB via a-prelude.py.
set -euo pipefail; umask 077
cd ~/.dsh/projects/aerobeat; z=.e5-recovery/z5u1d; W=.e5-recovery/originals-publish/backfill-20261230; R=.e5-recovery/ubkg8-rescreen
touch $R/screen.jsonl
pins=$(jq -c --slurpfile s $W/scan.jsonl --slurpfile done $R/screen.jsonl '(map({(.[0]):1})|add) as $want|($done|map({([.id,.hash,.level]|join(":")):1})|add//{}) as $seen|[$s[]|select(.status=="screened" and $want[.id] and ((.charts|map(.[0])|unique|length)==(.charts|length)))|. as $r|.charts[]|select(.[2]==[])|[$r.id,$r.hash,.[0]]|select($seen[join(":")]==null)]' "$1")
jq -r --slurpfile s $W/scan.jsonl '(map({(.[0]):1})|add) as $want|$s[]|select(.status=="screened" and $want[.id] and ((.charts|map(.[0])|unique|length)!=(.charts|length)))|"skip-duplicate-level \(.id) \(.hash)"' "$1" >&2
echo "charts $(jq length <<<"$pins")" >&2; [[ $pins == '[]' ]] && exit 0
svc=$(git -C .e5-song-service show c96786b:src/pipeline/convert.js | sed -n '106,130p')
git -C aerobeat-web-content-authoring show 415faeb:src/index.js | grep -q originalDifficultyMetadata
s2=$(node --input-type=module -e '
const [bare,mod,service]=process.argv.slice(1);
let s=bare.replace("import {prepare","import {originalDifficultyMetadata,prepare").replace(/const version=.*;/,"const fields=originalDifficultyMetadata(b,d);").replace("difficulty:level,","...fields,").replace(/beatMapFormatMajor:major,.*noteJumpMovementSpeed:b._noteJumpMovementSpeed,/,"notePalette:null,").replace("// INSERT_SERVICE_BODY",service).replace("assert.equal(d.difficulty,level)","assert.equal(d.difficulty,fields.difficulty)").replace("status:\x27bare\x27,","status:\x27candidate\x27,first:compare(decode(db),pkg,fields.difficulty).hold,...strict(decode(db),pkg,fields.difficulty,i,b,m,d),");
for(const k of ["originalDifficultyMetadata(b,d)","...fields,","status:\x27candidate\x27"]) if(!s.includes(k)) throw new Error("substitution missing "+k);
process.stdout.write(JSON.stringify(mod+"\n"+s));' "$(<$z/bare.mjs)" "$(<$R/backend3-ubkg8.mjs)" "$svc")
{ cat $W/a-prelude.py; echo 'close_all=lambda:None'; printf '%s\n' "script=$s2" "pins=$pins"; sed -n '12,$p' $z/bare.py; } \
 | ssh dgx-spark-a "set -e; umask 077; test \"\$(tailscale ip -4)\" = 100.100.104.55; ${ORIG_ROOT:+export ORIG_ROOT=$ORIG_ROOT;} cd ~/aerobeat-prebake/xyquq5-ac7b558/obp-415faeb; test -f node_modules/@aerobeat/web-content-authoring/src/converter.js; ulimit -c 0; systemd-run --user --scope -q -p MemoryMax=384M nice -n 19 taskset -c 4 env CUDA_VISIBLE_DEVICES= AWS_EC2_METADATA_DISABLED=true python3 -B -" >>$R/screen.jsonl
