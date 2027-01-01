set -euo pipefail
umask 077
mode=$1; file=$2; out=$3
[[ $mode =~ ^(audit|create|verify|preview)$ && ! -e $out ]]
source <(sed -n '5,6p' .e5-recovery/catalog-queue.sh)
# bb75 GO 9:41 PM ET Dec 30: normal conversion of 56630 56622 5661b 5664b (f979 digest digests-new4.jsonl).
# They are newer than the catalog list, so new4-catalog.jsonl gives them orders 900001-900004 (Spark A in catalog-spark.json).
test "$(sha256sum .e5-recovery/new4/new4-catalog.jsonl | cut -d' ' -f1)" = "$NEW4_SUM"
source <(sed -n '8p' .e5-recovery/catalog-queue.sh)
t=$HOME/.local/state/aerobeat/tempo-drift
rows=$(jq -sce --slurpfile pins "$file" --argjson holds "$holds" --slurpfile staged .e5-recovery/sv949-staged89.json --slurpfile rerun "$t/rerun-keys.jsonl" '
 select(map(.order)==[range(900001;900001+length)] and (unique_by(.mapId)|length)==length) |
 INDEX(.[];.mapId) as $idx | ($holds+["7ab0"]+[$staged[0][].pin.mapId]+[$rerun[].mapId]) as $skip |
 $pins | select(length==4 and length>=1 and length<=100 and (unique_by(.mapId)|length)==length and (unique_by(.intermediateKey)|length)==length) |
 map(.mapId as $m|$idx[$m] as $r|$r.order as $o|
 if ($o>900000 and $r.ledger=="missing" and $r.seconds>=60 and ($skip|index($m))==null and ($m|test("^[a-f0-9]{1,16}$")) and (.version|test("^[a-f0-9]{40}$")) and ([.sha256,.intermediateKey]|all(test("^[a-f0-9]{64}$")))) then {mapId,version,sha256,intermediateKey,order:$o,spark:(if $o%2==1 then "a" else "c" end)} else error("ineligible: "+$m) end) | select(map(.order)==(map(.order)|sort))' .e5-recovery/new4/new4-catalog.jsonl)
if [[ $mode == preview ]]; then jq -c '.[]' <<<"$rows"; exit; fi
source <(sed -n '10,13p' .e5-recovery/catalog-queue.sh)
