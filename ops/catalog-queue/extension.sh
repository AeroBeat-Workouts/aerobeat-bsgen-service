main() {
set -euo pipefail
umask 077
mode=$1; file=$2; out=$3
[[ ${QR_LAST:-} =~ ^[1-9][0-9]*$ ]] || { echo "QR_LAST must be set"; exit 2; }
[[ $mode =~ ^(audit|create|verify|preview)$ && ! -e $out ]]
source <(sed -n '5,6p' .e5-recovery/catalog-queue.sh)
test "$(sha256sum "$l/main.jsonl" | cut -d' ' -f1)" = f1088e7aa9b1eb0f98fce70215c573355e568668cfecbeeee733cc8c65e10ced
source <(sed -n '8p' .e5-recovery/catalog-queue.sh)
t=$HOME/.local/state/aerobeat/tempo-drift
rows=$(head -"$QR_LAST" "$l/main.jsonl" | jq -sce --slurpfile pins "$file" --arg last "$QR_LAST" --argjson holds "$holds" --slurpfile staged .e5-recovery/sv949-staged89.json --slurpfile rerun "$t/rerun-keys.jsonl" '
 select(length==($last|tonumber) and map(.order)==[range(1;($last|tonumber)+1)] and (unique_by(.mapId)|length)==($last|tonumber)) |
 INDEX(.[];.mapId) as $idx | ($holds+["7ab0"]+[$staged[0][].pin.mapId]+[$rerun[].mapId]) as $skip |
 $pins | select(length>=1 and length<=100 and (unique_by(.mapId)|length)==length and (unique_by(.intermediateKey)|length)==length) |
 map(.mapId as $m|$idx[$m] as $r|$r.order as $o|
 if ($o>100 and $r.ledger=="missing" and $r.seconds>=1 and ($skip|index($m))==null and ($m|test("^[a-f0-9]{1,16}$")) and (.version|test("^[a-f0-9]{40}$")) and ([.sha256,.intermediateKey]|all(test("^[a-f0-9]{64}$")))) then {mapId,version,sha256,intermediateKey,order:$o,spark:(if $o%2==1 then "a" else "c" end)} else error("ineligible: "+$m) end) | select(map(.order)==(map(.order)|sort))')
if [[ $mode == preview ]]; then jq -c '.[]' <<<"$rows"; exit; fi
source <(sed -n '10,13p' .e5-recovery/catalog-queue.sh)
}
main "$@"; exit "$?"
