#!/usr/bin/env bash
# Approved local-only pinned run. No downloads, fleet, cloud or background child jobs.
set -euo pipefail
ROOT=$(cd -- "$(dirname -- "$0")/.." && pwd)
VENDOR=/home/derrick/.dsh/projects/aerobeat/.backend2-vendor-integrated
SERVICE=/home/derrick/.dsh/projects/aerobeat/.backend2-adaptive-events
IMAGE=sha256:4a69974fcac6798031f10f6a6bcb47bdfd900d97c25a09e2d2bc71909126c791
NAME=aerobeat-pose-benchmark-s3-19192
OUT="${1:-$ROOT/.tmp/long-storage}"
case "$OUT" in "$ROOT/.tmp/"*) ;; *) echo 'Output must be private checkout .tmp' >&2; exit 2;; esac
mkdir -p "$OUT"
# Documentation-only descendants may land; executable source must match frozen pin.
git -C "$SERVICE" diff --quiet 09a8f0300813343dbbcf40c629560925dfc253c3 -- src scripts
git -C "$SERVICE" rev-parse HEAD > "$OUT/service-observed-head.txt"
[ -f "$ROOT/.tmp/repeated-fixture-30min.mp4" ]
cleanup() { docker stop "$NAME" > "$OUT/emulator-stop.log" 2>&1 || true; }
trap cleanup EXIT INT TERM
docker run --detach --rm --name "$NAME" --memory 1g \
  -p 127.0.0.1:19192:9191 -e SERVER_SSL_ENABLED=false \
  -e SERVER_TOMCAT_THREADS_MAX=1 -e SERVER_TOMCAT_THREADS_MIN_SPARE=1 \
  adobe/s3mock:latest > "$OUT/emulator-id.txt"
# Optional second argument selects one remaining case for observed-failure recovery.
CASES="${2:-1 2}"
for views in $CASES; do
  case "$views" in 1|2) ;; *) echo 'Views must be 1 or 2' >&2; exit 2;; esac
  printf 'Starting actual storage pipeline, %s declared view(s) at %s\n' "$views" "$(date -Is)"
  NODE_OPTIONS=--max-old-space-size=6144 node "$VENDOR/ops/recording-worker/test-storage-cli.mjs" \
    --service-dir "$SERVICE" --fixture "$ROOT/.tmp/repeated-fixture-30min.mp4" \
    --image "$IMAGE" --endpoint http://127.0.0.1:19192 \
    --views "$views" --dense-hit-step-ms 100 --container-memory 4g --timeout-ms 3600000 \
    --benchmark-output "$OUT/${views}-view.json" \
    --measure-wrapper "$ROOT/scripts/measure-recording-cli.py" \
    --scratch-dir "$OUT/${views}-view-scratch" \
    > "$OUT/${views}-view.stdout.log" 2> "$OUT/${views}-view.stderr.log"
  printf 'Finished actual storage pipeline, %s declared view(s) at %s\n' "$views" "$(date -Is)"
done
