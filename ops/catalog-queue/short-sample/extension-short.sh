set -euo pipefail
umask 077
mode=$1; file=$2; out=$3
[[ $mode =~ ^(audit|create|verify|preview)$ && ! -e $out ]]
source <(sed -n '5,6p' .e5-recovery/catalog-queue.sh)
# bb75 OK 10:55 PM ET Dec 31: exactly the 50 IDs of short-sample-50.json, from the short list (orders there are its own).
test "$(sha256sum "$l/short-under-60s.jsonl" "$l/short-sample-50.json" | cut -d' ' -f1 | paste -sd' ')" = "$SHORT_SUMS"
source <(sed -n '8p' .e5-recovery/catalog-queue.sh)
t=$HOME/.local/state/aerobeat/tempo-drift
rows=$(jq -sce --slurpfile pins "$file" --slurpfile sample "$l/short-sample-50.json" --argjson holds "$holds" --slurpfile staged .e5-recovery/sv949-staged89.json --slurpfile rerun "$t/rerun-keys.jsonl" '
 select(map(.order)==[range(1;length+1)] and (unique_by(.mapId)|length)==length) |
 INDEX(.[];.mapId) as $idx | ($holds+["7ab0"]+[$staged[0][].pin.mapId]+[$rerun[].mapId]) as $skip |
 $pins | select((map(.mapId)|sort)==($sample[0]|sort) and length>=1 and length<=100 and (unique_by(.mapId)|length)==length and (unique_by(.intermediateKey)|length)==length) |
 map(.mapId as $m|$idx[$m] as $r|$r.order as $o|
 if ($o>=1 and $r.ledger=="missing" and $r.seconds<60 and ($skip|index($m))==null and ($m|test("^[a-f0-9]{1,16}$")) and (.version|test("^[a-f0-9]{40}$")) and ([.sha256,.intermediateKey]|all(test("^[a-f0-9]{64}$")))) then {mapId,version,sha256,intermediateKey,order:$o,spark:(if $o%2==1 then "a" else "c" end)} else error("ineligible: "+$m) end) | select(map(.order)==(map(.order)|sort))' "$l/short-under-60s.jsonl")
if [[ $mode == preview ]]; then jq -c '.[]' <<<"$rows"; exit; fi
source <(sed -n '10,13p' .e5-recovery/catalog-queue.sh)
