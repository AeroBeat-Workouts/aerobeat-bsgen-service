#!/bin/bash
# On a Spark: tempo-tree.sh. Builds the isolated sv949 tree beside the live one; edits nothing existing.
# Needs /tmp/sv949/{beatmap,converter,worker-protocol}.js from web-content-authoring de6eade.
set -euo pipefail; umask 077
S=~/aerobeat-prebake/xyquq5-ac7b558 N=~/aerobeat-prebake/sv949-de6eade
test ! -e "$N"
test "$(cd $S/web-content-authoring; find . -type f | sort | xargs sha256sum | sha256sum | cut -d' ' -f1)" = 50c4634afd8a67957314c3754e08cbd37b360c7c049d27dc09f8d56ec6b18aa5
mkdir -p $N/node_modules/@aerobeat $N/out
cp -a $S/web-content $S/web-content-authoring $S/web-contracts $S/web-hash $N/
for p in web-content web-content-authoring web-contracts web-hash; do ln -s ../../$p $N/node_modules/@aerobeat/$p; done
ln -s "$(readlink -f $S/node_modules/@aerobeat/web-vendor-beatsaver)" $N/node_modules/@aerobeat/web-vendor-beatsaver
ln -s "$(readlink -f $S/node_modules/fflate)" $N/node_modules/fflate
cp /tmp/sv949/{beatmap,converter,worker-protocol}.js $N/web-content-authoring/src/
cp -a $S/candidate-072fded/service-a74b30b-cg17 $N/service
cp $S/candidate-072fded/continuous-64/p55/{cpu-spool,verify-serving}.mjs $N/ 2>/dev/null || cp $S/candidate-072fded/continuous-64/p65/{cpu-spool,verify-serving}.mjs $N/
# Service 0ff4852, ported to this older tree: generated charts keep their tempo map.
python3 - $N/service/src/pipeline/convert.js <<'Y'
import sys
p = sys.argv[1]; s = open(p).read()
old = "{ converterProfile: source.converterProfile } : {}),\n        },\n      });"
assert s.count(old) == 1
open(p, 'w').write(s.replace(old, old[:-2] + ", { generated: true });"))
Y
echo "tree $(cd $N; find service web-content-authoring -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1)"
