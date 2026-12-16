#!/usr/bin/env bash
# Pico: one daily metadata refresh and DynamoDB reconciliation, then publish to B.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
cd "$scripts/../../.tmp/prebake/inventory"
exec 9>run.lock
flock -n 9
if [[ ${1:-} != --join-only ]]; then node "$scripts/inventory.mjs" .; fi
# Resolve linked authoring packages against this service's installed dependencies.
AWS_REGION=us-east-1 AWS_PROFILE=aerobeat node --preserve-symlinks "$scripts/ledger.mjs"
scp -q -oBatchMode=yes ledger.json derrick@dgx-spark-b:aerobeat-prebake/ledger.json.next
ssh -oBatchMode=yes derrick@dgx-spark-b 'test "$(hostname)" = dgx-spark-b && cd ~/aerobeat-prebake && mv ledger.json.next ledger.json'
