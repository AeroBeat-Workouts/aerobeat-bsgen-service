#!/bin/bash
# On Spark A or C: flow-install.sh. Adds converter f97b310 (tempo fix sv949 plus Flow hand fix t40nt)
# beside the live one. Switches nothing. Needs /tmp/t40nt/{converter,worker-protocol}.js from web-content-authoring f97b310.
set -euo pipefail; umask 077
S=~/aerobeat-prebake/xyquq5-ac7b558; W=$S/web-content-authoring-f97b310; T=$S/candidate-072fded/service-a74b30b-flow
test ! -e $W; test ! -e $T
h() { (cd "$1"; find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -d' ' -f1); }
test "$(h $S/web-content-authoring-de6eade)" = 7da4f8978c3911aa8dbc0fc56013349c0047d8aa35025c131cd2f475250c2906
test "$(h $S/candidate-072fded/service-a74b30b-tempo)" = 539a7a9a2d2e23eaf7ad66ae602ca146d132f6f8bc1ca7fec7579b5e6c9d3dd4
cp -a $S/web-content-authoring-de6eade $W; cp /tmp/t40nt/{converter,worker-protocol}.js $W/src/
cp -a $S/candidate-072fded/service-a74b30b-tempo $T
ln -sfn ../../../../web-content-authoring-f97b310 $T/node_modules/@aerobeat/web-content-authoring
echo "tree $(h $T)"; echo "authoring $(h $W)"; readlink -f $T/node_modules/@aerobeat/web-content-authoring
