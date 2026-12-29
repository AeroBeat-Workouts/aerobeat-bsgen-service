#!/usr/bin/env bash
# Pico: one daily metadata refresh and DynamoDB reconciliation. Writes ledger.json here only.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
cd "$scripts/../../.tmp/prebake/inventory"
exec 9>run.lock
flock -n 9
if [[ ${1:-} != --join-only ]]; then node "$scripts/inventory.mjs" .; fi
# Resolve linked authoring packages against this service's installed dependencies.
# The AWS packages have their own folder, because shared ones have disappeared before. To restore it:
# npm install --prefix .tmp/prebake/aws-deps @aws-sdk/client-dynamodb @aws-sdk/lib-dynamodb
NODE_PATH="$scripts/../../.tmp/prebake/aws-deps/node_modules" AWS_REGION=us-east-1 AWS_PROFILE=aerobeat node --preserve-symlinks "$scripts/ledger.mjs"
