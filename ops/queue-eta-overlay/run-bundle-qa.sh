#!/usr/bin/env bash
# Apply the overlay to an input bundle and run the bundle-level check.
# Usage: run-bundle-qa.sh <input index.mjs> <work dir>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; in="$1"; w="$2"; mkdir -p "$w"
python3 "$here/overlay.py" "$in" "$w/index.mjs"
sed 's/^export {$/export { createApi, createDynamoQueueStore, createQueueEstimator, createWorkerLauncher, createDynamoLaunchLease,/' "$w/index.mjs" > "$w/qa.mjs"
node "$here/queue-eta.bundle.test.mjs" "$w/qa.mjs"
