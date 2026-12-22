#!/usr/bin/env bash
# Keep the pilot's priority-zero queue semantics; add conditional cover writes and timestamps.
set -euo pipefail
umask 077
repo=$(realpath "${1:?pass the aerobeat-vendor-aws checkout}")
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
git -C "$repo" archive e63b8b1 package.json src/index.js src/worker-options.js | tar xf - -C "$stage"
git -C "$repo" diff 8b6cec0^ 8b6cec0 -- src/index.js | (cd "$stage" && git apply -)
# Only the timestamps from 24c0e97. The claim hunk has leading context only
# because the pilot's eligibility condition immediately follows it.
git -C "$stage" apply --unidiff-zero - < "$(dirname "$0")/worker-eta.patch"
git -C "$repo" archive 8b6cec0 test/blob-put.test.js | tar xf - -C "$stage"
git -C "$repo" archive f60aa59 src/family-transaction.js | tar xf - -C "$stage"
tar cf - -C "$stage" package.json src test
