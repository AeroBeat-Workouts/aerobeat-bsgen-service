#!/usr/bin/env bash
# Start the BeatSaver prebake watchdog on a Spark (CPU only). Reads pins.env.
set -euo pipefail
cd "$HOME/aerobeat-prebake"; set -a; . ./pins.env; set +a
export PATH="$HOME/aerobeat-worker/node/bin:$PATH" SRC="$HOME/aerobeat-prebake/src" AWS_PROFILE=aerobeat-spark-worker AWS_REGION=us-east-1
export BATCH="${BATCH:-100}" PROCS="${PROCS:-4}"
exec taskset -c 0-7,12-19 node watchdog.mjs >> watchdog.log 2>&1
