#!/usr/bin/env bash
# Bead aerobeat-web-assembly-qs9bc. One command for catalog queue jobs, any order range.
# Usage: queue-range.sh <first> <last> <digest.jsonl> <sha256> [exceptions.json]
#   <first>..<last> is the catalog order block (inclusive). Every digest row must fall inside it, and every
#   ledger-"missing" row in it must be in the digest or the exceptions file. A block may not overlap another block's work dir.
#   Output dir: ~/.local/state/aerobeat/catalog-queue/verified/
#     catalog-verified-<first>-<last>.jsonl  verified jobs, in catalog order (grows across resumable calls)
#     catalog-verified-<first>-<last>.done   written once every digest row is handled
#   Exit 0: done, partial (time cutoff), or nothing to do. 75: deferred (D guard, Pico memory, not Daily-done yet,
#   or another run holds the lock): retry later.
#   Anything else: stop and alert (refusal, 429/503, uncertain row, preview or digest mismatch).
#   Guards: the enqueue lock and D guards (catalog-queue.mjs), <=1/s, DynamoDB maxAttempts 1, one clean-split rerun
#   per group, no group (or split rerun) starts 11:12 PM to 5:45 AM ET or 1:30 to 2:45 AM ET, and none before
#   11:12 PM ET unless today's Daily-done marker exists: ~/.local/state/aerobeat/daily-done/<YYYY-MM-DD ET>
#   (Backend3 writes it when 4a82's Daily-done note arrives). It creates and verifies jobs only; rendering and installing the reader stays a separate
#   Backend3 step.
# Parse the whole job before running; a later checkout must not change this run.
main() {
set -uo pipefail; umask 077
cd ~/.dsh/projects/aerobeat
first=${1:?first}; last=${2:?last}; f=${3:?digest}; sum=${4:?sha256}; exc=${5:-}
[[ $first =~ ^[1-9][0-9]*$ && $last =~ ^[1-9][0-9]*$ ]] && (( first <= last )) || { echo "bad order block"; exit 2; }
l=$HOME/.local/state/aerobeat/catalog-list; q=.e5-recovery/queue-range
out=$HOME/.local/state/aerobeat/catalog-queue/verified; mkdir -p "$out"
# Shared lock on the catalog list for the whole run; swap-main.sh takes it exclusively, so the list never changes mid-block.
exec 6>>"$l/main.jsonl.lock"; flock -s -n 6 || { echo "deferred: catalog list is being swapped"; exit 75; }
printf '%s  %s\n' "$sum" "$f" f1088e7aa9b1eb0f98fce70215c573355e568668cfecbeeee733cc8c65e10ced "$l/main.jsonl" | sha256sum -c --quiet - || exit 5
skip='{}'; if [[ -n $exc ]]; then skip=$(jq -ce 'if type=="object" and all(.[];type=="string" and length>0) then . else error("exceptions must map mapId to a reason") end' "$exc") || exit 5; fi
(( first > 100 )) || { echo "orders 1-100 use the first-100 split, not this command"; exit 5; }
# Every digest row must be a catalog row inside the block.
jq -sce --slurpfile d "$f" --argjson a "$first" --argjson b "$last" '(INDEX(.[];.mapId)) as $i |
  all($d[]; $i[.mapId] != null and $i[.mapId].order >= $a and $i[.mapId].order <= $b)' "$l/main.jsonl" >/dev/null || { echo "REFUSED: digest has rows outside $first-$last or not in the catalog"; exit 5; }
for o in "$q"/work/*-*; do [[ -d $o ]] || continue; b=${o##*/}; [[ $b == $first-$last ]] && continue
  (( ${b%-*} <= last && ${b#*-} >= first )) && { echo "REFUSED: $first-$last overlaps existing block $b"; exit 5; }; done
w=$q/work/$first-$last; mkdir -p "$w" || exit 5; tag=catalog-verified-$first-$last
exec 9>"$w/.lock"; flock -n 9 || { echo "deferred: another run holds $first-$last"; exit 75; }
hm(){ TZ=America/New_York date +%H%M; }
blocked(){ local h=$(hm); (( 10#$h >= 2312 || 10#$h < 545 || (10#$h >= 130 && 10#$h < 245) )); }
daily_done(){ test -e "$HOME/.local/state/aerobeat/daily-done/$(TZ=America/New_York date +%F)"; }
# Read-only D guard check (same guards the create step asserts); a failure defers instead of leaving a split.
d_ok(){ ( source <(sed -n '2,9p' .e5-recovery/upload-cycle.sh); source <(sed -n '3p' .e5-recovery/pair-outage.sh); s=d; g=$(awk -v s=d '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids)
  r=$(ssh -n -o ConnectTimeout=10 dgx-spark-d "$D $(check) echo D-OK" 2>/dev/null); [[ $r == D-OK ]] ); }  # check() prints deferred-d on low memory
# 1. intake: eligible = the in-order missing rows of the block, minus exceptions; every one must be in the digest.
export QR_LAST=$last
head -"$last" "$l/main.jsonl" | jq -sce --slurpfile pins "$f" --argjson skip "$skip" --argjson a "$first" --argjson b "$last" '
  INDEX($pins[];.mapId) as $idx | .[$a-1:]
  | if length==($b-$a+1) and map(.order)==[range($a;$b+1)] then . else error("block \($a)-\($b) is not inside the catalog list") end
  | map(select(.ledger=="missing" and ($skip[.mapId]==null))) as $miss
  | if all($miss[]; $idx[.mapId]!=null) then . else error("a missing row is in neither the digest nor the exceptions") end
  | $miss|map($idx[.mapId])
  | if (unique_by(.mapId)|length)==length and (unique_by(.intermediateKey)|length)==length then . else error("duplicate mapId or intermediateKey") end
  | .[]' > "$w/eligible.new"; rc=$?
(( rc == 0 || rc == 4 )) || { echo "REFUSED: intake for $first-$last (rc=$rc; see jq error above)"; rm -f "$w/eligible.new"; exit 5; }
[[ -s $w/eligible.new || -e $w/eligible.jsonl ]] || { echo "nothing to do in $first-$last"; rm -f "$w/eligible.new"; exit 0; }
if [[ -e $w/eligible.jsonl ]]; then cmp -s "$w/eligible.jsonl" "$w/eligible.new" || { echo "REFUSED: digest changed for $first-$last"; exit 6; }; rm -f "$w/eligible.new"
else split -d -a 3 -l100 "$w/eligible.new" "$w/pins-" || exit 5
  for p in "$w"/pins-???; do bash $q/extension.sh preview "$p" "$p.log" > "$p.preview" || exit 5; done
  mv -T "$w/eligible.new" "$w/eligible.jsonl" || exit 5; fi  # eligible.jsonl last: its presence means grouping finished
(( $(cat "$w"/pins-??? | wc -l) == $(wc -l < "$w/eligible.jsonl") )) || { echo "STOP groups do not cover eligible rows"; exit 5; }
# 2. drive: create + verify each group in order (same rules as catalog-to11002/drive.sh).
pico_ok(){ local p rss cg anon; p=$(systemctl --user show dsh-pico.service -p MainPID --value) || return 1
  rss=$(awk '/VmRSS/{print int($2/1024)}' /proc/$p/status) || return 1; cg=/sys/fs/cgroup$(cut -d: -f3 /proc/$p/cgroup)
  anon=$(awk '/^anon /{print $2}' "$cg/memory.stat") || return 1
  [[ $rss =~ ^[0-9]+$ && $anon =~ ^[0-9]+$ ]] && echo "pico pid=$p rss_mb=$rss anon=$anon" && (( rss < 6000 && anon < 7000000000 )); }
clean_prefix(){ local f=$1 log=$2 k
  jq -se 'group_by(.order)|all(map(.status)==["started","created","verified"])' "$log" >/dev/null || return 1
  k=$(grep -c '"status":"verified"' "$log")
  [[ "$(head -"$k" "$f" | jq -r .mapId | paste -sd,)" == "$(grep '"status":"verified"' "$log" | jq -r .mapId | paste -sd,)" ]] || return 1; echo "$k"; }
for f2 in "$w"/pins-???; do
  [[ -e $f2.verified ]] && continue
  blocked && { echo "cutoff before $(basename $f2); partial"; break; }
  daily_done || { echo "deferred: no Daily-done marker for today"; exit 75; }
  pico_ok || { echo "deferred: Pico memory"; exit 75; }
  d_ok || { echo "deferred: D guard"; exit 75; }
  [[ ! -e $f2.log && ! -e $f2.part1 ]] || { echo "STOP $(basename $f2) has prior log/parts"; exit 4; }
  cmp -s "$f2.preview" <(bash $q/extension.sh preview "$f2" "$f2.log") || { echo "STOP $(basename $f2) preview mismatch"; exit 5; }
  if QUEUE_GO=xyquq5-create-only bash $q/extension.sh create "$f2" "$f2.log" && bash $q/result.sh "$f2" "$f2.log" "$f2.verified"; then continue; fi
  rm -f "$f2.verified"
  k=$(clean_prefix "$f2" "$f2.log") || { echo "STOP $(basename $f2) uncertain rows"; exit 6; }
  sleep 60
  blocked && { echo "STOP $(basename $f2): split rerun would start in a blocked window; reconcile $f2.log by hand"; exit 11; }
  pico_ok || { echo "STOP $(basename $f2): Pico memory before split rerun; reconcile $f2.log by hand"; exit 3; }
  head -"$k" "$f2" > "$f2.part1"; tail -n +"$((k+1))" "$f2" > "$f2.part2"
  bash $q/extension.sh preview "$f2.part2" "$f2.part2.log" > "$f2.part2.preview"
  diff -q <(tail -n +"$((k+1))" "$f2.preview") "$f2.part2.preview" >/dev/null || { echo "STOP $(basename $f2) part2 preview"; exit 8; }
  QUEUE_GO=xyquq5-create-only bash $q/extension.sh create "$f2.part2" "$f2.part2.log" || { echo "STOP $(basename $f2) part2 create"; exit 9; }
  cat "$f2.log" "$f2.part2.log" > "$f2.combined"
  bash $q/result.sh "$f2" "$f2.combined" "$f2.verified" || { echo "STOP $(basename $f2) combined verify"; exit 10; }
done
# 3. verified file = contiguous verified groups from the first; .done once all groups are verified.
n=0; : > "$w/verified.tmp"; for f2 in "$w"/pins-???; do [[ -e $f2.verified ]] || break; cat "$f2.verified" >> "$w/verified.tmp"; n=$((n+1)); done
mv -T "$w/verified.tmp" "$out/$tag.jsonl" || exit 5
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
  [[ $? -eq 0 && -s $out/$tag.done ]] || { echo "STOP could not write $tag.done"; exit 5; }
  (( $(jq '.verified + (.refused|length)' "$out/$tag.done") == $(wc -l < "$w/eligible.jsonl") )) || { echo "STOP verified+refused != eligible"; exit 5; }
  echo "finished $first-$last verified=$v refused=$(jq '.refused|length' "$out/$tag.done")"
fi
exit 0
}
main "$@"; exit "$?"
