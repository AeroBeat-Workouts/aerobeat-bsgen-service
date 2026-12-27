#!/bin/bash
# On Spark A or C: tempo-install.sh. Adds the tempo-aware converter (sv949) beside the live one. Switches nothing.
# Needs /tmp/sv949/{beatmap,converter,worker-protocol}.js from web-content-authoring de6eade.
set -euo pipefail; umask 077
S=~/aerobeat-prebake/xyquq5-ac7b558; W=$S/web-content-authoring-de6eade; T=$S/candidate-072fded/service-a74b30b-tempo
test ! -e $W; test ! -e $T
h() { (cd "$1"; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1); }
test "$(h $S/candidate-072fded/service-a74b30b-cg17)" = ca662122be3f5347bb84c5ee36e43c3255714e443062dd0088a4aa1cca1cf6fd
cp -a $S/web-content-authoring $W
cp /tmp/sv949/{beatmap,converter,worker-protocol}.js $W/src/
cp -a $S/candidate-072fded/service-a74b30b-cg17 $T
mkdir -p $T/node_modules/@aerobeat; ln -s ../../../../web-content-authoring-de6eade $T/node_modules/@aerobeat/web-content-authoring
python3 - $T/src/pipeline/convert.js <<'Y'
import sys
p = sys.argv[1]; s = open(p).read()
old = "{ converterProfile: source.converterProfile } : {}),\n        },\n      });"
assert s.count(old) == 1
open(p, 'w').write(s.replace(old, old[:-2] + ", { generated: true });"))
Y
echo "tree $(h $T)"; echo "authoring $(h $W)"
