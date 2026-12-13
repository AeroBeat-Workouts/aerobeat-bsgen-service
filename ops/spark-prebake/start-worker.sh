#!/usr/bin/env bash
# Start one Spark backfill worker (priority-0 BeatSaver backfill only; never powers off).
# Reads pins from ~/aerobeat-prebake/pins.env (STABLE_VERSION, STABLE_WEIGHTS, CONVERTER_VERSION).
set -euo pipefail
W="$HOME/aerobeat-prebake"; . "$W/pins.env"
cd "$W/src/aerobeat-vendor-aws"
AWS_PROFILE=aerobeat-spark-worker AWS_REGION=us-east-1 BUCKET=aerobeat-charts-843645575621 TABLE_PREFIX=aerobeat- \
BSGEN_ROOT="$W/bsgen" PYTHON="$HOME/aerobeat-worker/.venv/bin/python" VENDOR_REPO="$W/src/aerobeat-web-vendor-beatsaver" \
STABLE_VERSION="$STABLE_VERSION" STABLE_WEIGHTS="$STABLE_WEIGHTS" CONVERTER_VERSION="$CONVERTER_VERSION" \
WORKER_POOL=spark IDLE_MINUTES="${IDLE_MINUTES:-20}" NO_SHUTDOWN=1 \
PATH="$HOME/aerobeat-worker/bin:$HOME/aerobeat-worker/node/bin:$HOME/aerobeat-worker/.venv/bin:/usr/bin:/bin" \
setsid nohup nice -n 15 taskset -c 0-7,12-19 node src/worker-idle.js >> "$W/worker-${1:-x}.log" 2>&1 < /dev/null & disown
