#!/usr/bin/env bash
# Bead aerobeat-web-assembly-qs9bc. One command for catalog queue jobs, any order range.
# Usage: queue-range.sh <digest.jsonl> <sha256> [exceptions.json]
#   The digest covers one contiguous block of catalog orders (mapId, version, sha256, intermediateKey rows,
#   in catalog order). Every ledger-"missing" row in that block must be in the digest or in the exceptions file.
#   Output dir: ~/.local/state/aerobeat/catalog-queue/verified/
#     catalog-verified-<first>-<last>.jsonl  verified jobs, in catalog order (grows across resumable calls)
#     catalog-verified-<first>-<last>.done   written once every digest row is handled
#   Exit 0: done, partial (time cutoff), or nothing to do yet. 75: deferred on a guard (D or Pico memory), retry later.
#   Anything else: stop and alert (refusal, 429/503, uncertain row, preview or digest mismatch).
#   Guards: the enqueue lock and D guards (catalog-queue.mjs), <=1/s, DynamoDB maxAttempts 1, one clean-split rerun
#   per group, no group starts 11:12 PM to 5:45 AM ET (Daily block; Daily-done is checked by the operator) or
#   1:30 to 2:45 AM ET. It creates and verifies jobs only; rendering and installing the reader stays a separate
#   Backend3 step.
set -uo pipefail; umask 077
cd ~/.dsh/projects/aerobeat
f=${1:?digest}; sum=${2:?sha256}; exc=${3:-}
l=$HOME/.local/state/aerobeat/catalog-list; q=.e5-recovery/queue-range
out=$HOME/.local/state/aerobeat/catalog-queue/verified; mkdir -p "$out"
printf '%s  %s\n' "$sum" "$f" e2bafb2349c4d49b65af9187dc2f58b75c05b81caf761a56f672ed60c84bf54d "$l/main.jsonl" | sha256sum -c --quiet - || exit 5
skip='{}'; if [[ -n $exc ]]; then skip=$(jq -ce 'if type=="object" and all(.[];type=="string" and length>0) then . else error("exceptions must map mapId to a reason") end' "$exc") || exit 5; fi
# The order block is the span of the digest's mapIds in the catalog list.
read -r first last < <(jq -rsc --slurpfile d "$f" '(INDEX($d[];.mapId)) as $i | [.[]|select($i[.mapId])|.order] | "\(min) \(max)"' "$l/main.jsonl") || exit 5
[[ $first =~ ^[0-9]+$ && $last =~ ^[0-9]+$ ]] || { echo "digest maps to no catalog rows"; exit 5; }
(( first > 100 )) || { echo "orders 1-100 use the first-100 split, not this command"; exit 5; }
w=$q/work/$first-$last; mkdir -p "$w"; tag=catalog-verified-$first-$last
hm(){ TZ=America/New_York date +%H%M; }
blocked(){ local h=$(hm); (( 10#$h >= 2312 || 10#$h < 545 || (10#$h >= 130 && 10#$h < 245) )); }
# 1. intake: eligible = the in-order missing rows of the block, minus exceptions; every one must be in the digest.
export QR_LAST=$last
head -"$last" "$l/main.jsonl" | jq -sce --slurpfile pins "$f" --argjson skip "$skip" --argjson a "$first" --argjson b "$last" '
  INDEX($pins[];.mapId) as $idx | .[$a-1:] | select(length==($b-$a+1) and map(.order)==[range($a;$b+1)])
  | map(select(.ledger=="missing" and ($skip[.mapId]==null))) as $miss
  | select(all($miss[]; $idx[.mapId]!=null))
  | $miss|map($idx[.mapId])
  | select((unique_by(.mapId)|length)==length and (unique_by(.intermediateKey)|length)==length)
  | .[]' > "$w/eligible.new" || { echo "REFUSED: a missing row in $first-$last is in neither the digest nor the exceptions"; rm -f "$w/eligible.new"; exit 5; }
if [[ -e $w/eligible.jsonl ]]; then cmp -s "$w/eligible.jsonl" "$w/eligible.new" || { echo "REFUSED: digest changed for $first-$last"; exit 6; }; rm -f "$w/eligible.new"
else mv -T "$w/eligible.new" "$w/eligible.jsonl"; split -d -a 3 -l100 "$w/eligible.jsonl" "$w/pins-"
  for p in "$w"/pins-???; do bash $q/extension.sh preview "$p" "$p.log" > "$p.preview" || exit 5; done; fi
# 2. drive: create + verify each group in order (same rules as catalog-to11002/drive.sh).
pico_ok(){ local p rss; p=$(systemctl --user show dsh-pico.service -p MainPID --value); rss=$(awk '/VmRSS/{print int($2/1024)}' /proc/$p/status); (( rss < 6000 )); }
clean_prefix(){ local f=$1 log=$2 k
  jq -se 'group_by(.order)|all(map(.status)==["started","created","verified"])' "$log" >/dev/null || return 1
  k=$(grep -c '"status":"verified"' "$log")
  [[ "$(head -"$k" "$f" | jq -r .mapId | paste -sd,)" == "$(grep '"status":"verified"' "$log" | jq -r .mapId | paste -sd,)" ]] || return 1; echo "$k"; }
for f2 in "$w"/pins-???; do
  [[ -e $f2.verified ]] && continue
  blocked && { echo "cutoff before $(basename $f2); partial"; break; }
  pico_ok || { echo "deferred: Pico memory"; exit 75; }
  [[ ! -e $f2.log && ! -e $f2.part1 ]] || { echo "STOP $(basename $f2) has prior log/parts"; exit 4; }
  cmp -s "$f2.preview" <(bash $q/extension.sh preview "$f2" "$f2.log") || { echo "STOP $(basename $f2) preview mismatch"; exit 5; }
  if QUEUE_GO=xyquq5-create-only bash $q/extension.sh create "$f2" "$f2.log" && bash $q/result.sh "$f2" "$f2.log" "$f2.verified"; then continue; fi
  rm -f "$f2.verified"
  k=$(clean_prefix "$f2" "$f2.log") || { echo "STOP $(basename $f2) uncertain rows"; exit 6; }
  sleep 60; pico_ok || exit 75
  head -"$k" "$f2" > "$f2.part1"; tail -n +"$((k+1))" "$f2" > "$f2.part2"
  bash $q/extension.sh preview "$f2.part2" "$f2.part2.log" > "$f2.part2.preview"
  diff -q <(tail -n +"$((k+1))" "$f2.preview") "$f2.part2.preview" >/dev/null || { echo "STOP $(basename $f2) part2 preview"; exit 8; }
  QUEUE_GO=xyquq5-create-only bash $q/extension.sh create "$f2.part2" "$f2.part2.log" || { echo "STOP $(basename $f2) part2 create"; exit 9; }
  cat "$f2.log" "$f2.part2.log" > "$f2.combined"
  bash $q/result.sh "$f2" "$f2.combined" "$f2.verified" || { echo "STOP $(basename $f2) combined verify"; exit 10; }
done
# 3. verified file = contiguous verified groups from the first; .done once all groups are verified.
n=0; : > "$w/verified.tmp"; for f2 in "$w"/pins-???; do [[ -e $f2.verified ]] || break; cat "$f2.verified" >> "$w/verified.tmp"; n=$((n+1)); done
mv -T "$w/verified.tmp" "$out/$tag.jsonl"
total=$(ls "$w"/pins-??? | wc -l); v=$(wc -l < "$out/$tag.jsonl")
echo "verified $v in $n/$total groups; $(sha256sum "$out/$tag.jsonl" | cut -d' ' -f1)  $out/$tag.jsonl"
if (( n == total )); then
  python3 - "$w" "$out/$tag.done" "$first" "$last" "$v" <<'PY'
import json,glob,sys,datetime
w,done,a,b,v=sys.argv[1:6]; ref=[]
for p in sorted(glob.glob(w+'/pins-???.log'))+sorted(glob.glob(w+'/pins-???.part2.log')):
    for l in open(p):
        try: r=json.loads(l)
        except ValueError: continue
        if r.get('status') not in ('started','created','verified'): ref.append({'order':r.get('order'),'mapId':r.get('mapId'),'reason':r.get('status')})
d={'first':int(a),'last':int(b),'verified':int(v),'refused':ref,'finished_at':datetime.datetime.now().astimezone().isoformat(timespec='seconds')}
open(done+'.tmp','w').write(json.dumps(d)+'\n'); import os; os.replace(done+'.tmp',done); print(json.dumps({'refused':len(ref)}))
PY
  echo "finished $first-$last verified=$v refused=$(jq '.refused|length' "$out/$tag.done")"
fi
exit 0
