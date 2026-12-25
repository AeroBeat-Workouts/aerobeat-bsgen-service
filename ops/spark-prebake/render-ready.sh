#!/usr/bin/env bash
# Render one self-contained Python reader for gpu-gap.sh's stdin transport.
set -euo pipefail
cd "$(dirname "$0")"
jq -ecs 'if length == 2 and all(.[][]; test("^[a-f0-9]{1,16}$")) and
  (add | length) == (add | unique | length) then {a:.[0],c:.[1]}
  else error("invalid or duplicate reassignment") end' next-a.json next-c.json | sed 's/^/reassigned=/'
sed -n '1,$p' gpu-ready.py
