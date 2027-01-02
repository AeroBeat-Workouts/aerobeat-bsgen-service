main() {
set -euo pipefail
umask 077
pins=$1; log=$2; out=$3
[[ ! -e $out ]]
expected=$(bash .e5-recovery/queue-range/extension.sh preview "$pins" "$out" | jq -sce 'select(length>=1 and length<=100)')
checked=$(jq -sce --argjson expected "$expected" '
 def pin:{mapId,version,sha256,intermediateKey,order,spark};
 select(all(.[];.id==("backfill-"+.intermediateKey))) |
 [ .[]|select(.status=="started")|.time ] as $t |
 select(all(range(1;($t|length)); $t[.] - $t[.-1]>=1000)) |
 select(map(.order)==(map(.order)|sort)) | group_by(.order) |
 select(map(.[0]|pin)==$expected and all(.[];(map(pin)|unique|length)==1)) |
 map(if map(.status)==["started","created","verified"] and .[1].units<=100 and .[0].time<=.[1].time and .[1].time<=.[2].time and (.[2].enqueuedAt|type)=="string" then .[2] elif length==1 and (.[0].status|IN("takedown","catalog","busy","missing","source-changed","conflict")) then .[0] else error("reconcile "+.[0].mapId) end)' "$log")
jq -c '{counts:(group_by(.status)|map([.[0].status,length])),skipped:[.[]|select(.status!="verified")|[.order,.mapId,.status]]}' <<<"$checked"
set -C
jq -c '.[]|select(.status=="verified")' <<<"$checked" >"$out"
sha256sum "$out"
}
main "$@"; exit "$?"
