#!/usr/bin/env bash
# Render one self-contained Python reader for gpu-gap.sh's stdin transport.
set -euo pipefail
# Optional arguments are verified queue JSONL files, in original catalog order.
# catalog_spark: disjoint order ranges that one Spark owns whole (catalog-spark.json); other orders keep parity.
spark_map=$(cd "$(dirname "$0")" && jq -ecs 'if length == 1 then .[0] else error("catalog-spark.json must hold exactly one JSON document") end |
  if type == "array" and all(.[];
    (.first|type=="number" and .==floor and .>0 and .<1000000) and (.last|type=="number" and .==floor and .<1000000) and .first <= .last and
    (.spark|IN("a","c"))) and (sort_by(.first) as $r | all(range(1;$r|length); $r[.].first > $r[.-1].last))
  then map([.first,.last,.spark]) else error("invalid catalog-spark.json") end' catalog-spark.json)
echo "catalog_spark=$spark_map"
if (( $# )); then
  jq -ecs 'if length > 0 and all(.[];
      .status == "verified" and (.mapId | test("^[a-f0-9]{1,16}$")) and
      (.order | type == "number" and . > 0 and . == floor) and
      .spark == (if .order % 2 == 1 then "a" else "c" end)) and
      (map(.order) == (map(.order) | unique)) and length == (unique_by(.mapId) | length)
    then map({key:.mapId,value:.order}) | from_entries
    else error("invalid catalog assignment") end' "$@" | sed 's/^/catalog_order=/'
else
  echo 'catalog_order={}'
fi
cd "$(dirname "$0")"
jq -ecs 'if length == 2 and all(.[][]; test("^[a-f0-9]{1,16}$")) and
  (add | length) == (add | unique | length) then {a:.[0],c:.[1]}
  else error("invalid or duplicate reassignment") end' next-a.json next-c.json | sed 's/^/reassigned=/'
sed -n '1,$p' gpu-ready.py
