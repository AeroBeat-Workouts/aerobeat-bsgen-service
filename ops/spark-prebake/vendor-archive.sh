#!/usr/bin/env bash
# Keep the pilot's priority-zero queue semantics; add only conditional cover writes.
set -euo pipefail
umask 077
repo=$(realpath "${1:?pass the aerobeat-vendor-aws checkout}")
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
git -C "$repo" archive e63b8b1 package.json src/index.js src/worker-options.js | tar xf - -C "$stage"
git -C "$repo" diff 8b6cec0^ 8b6cec0 -- src/index.js | (cd "$stage" && git apply -)
git -C "$repo" archive 8b6cec0 test/blob-put.test.js | tar xf - -C "$stage"
tar cf - -C "$stage" package.json src test
