#!/usr/bin/env bash
# Run only in a fresh phase directory. Live mode requires the Coordinator's
# cleared GPU claim in gpu-claim, a current window and a reconciled assignment.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
case $(tailscale ip -4) in
  100.100.104.55) SPARK=a ;;
  100.71.80.71) SPARK=b ;;
  100.104.252.20) SPARK=c ;;
  100.106.162.35) SPARK=d ;;
  *) exit 1 ;;
esac
export SPARK
W="$HOME/aerobeat-worker"
export PATH="$PWD/../tools/bin:$W/bin:$W/node/bin:/usr/bin:/bin" LD_LIBRARY_PATH="$PWD/../tools/lib"
export BSGEN_ROOT="$W/bsgen" PYTHON="$W/.venv/bin/python" VENDOR_REPO="$W/src/aerobeat-web-vendor-beatsaver"
export AWS_PROFILE=aerobeat-spark-worker AWS_REGION=us-east-1 AWS_MAX_ATTEMPTS=1 WORKER_POOL=spark NO_SHUTDOWN=1
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 HF_HUB_OFFLINE=1 AWS_EC2_METADATA_DISABLED=true
[[ ! -e supervise.pid && ! -e STOP && ! -e first-ok && ! -e APEX-PRECHECK ]]
prefix=(taskset -c 0-19 nice -n 19)
if [[ $SPARK == b ]]; then prefix=(taskset -c 0-9 nice -n 19); fi
start_supervisor() {
  # B is reserved until the Coordinator confirms a pair-free window through drain.
  [[ $SPARK != b || ${B_PAIR_FREE_CLAIM:-} == "$1" ]]
  local class=$2 guard="$HOME/aerobeat-prebake/host-$SPARK"
  [[ -S $guard/guard.sock && ! -e $guard/STOP ]]
  shift 2
  exec 8>>"/tmp/aerobeat-spark${SPARK}-prebake-${class}.lock"
  flock -n 8
  awk '/^MemAvailable:/ {ok=($2>=104857600 && $3=="kB")} END {exit !ok}' /proc/meminfo
  setsid nohup "${prefix[@]}" /usr/bin/python3 -Bu supervise.py "$@" </dev/null >supervise.log 2>&1 &
  echo "started supervisor $!"
}
if [[ -e stage-batch || -v IQ566_STAGE_BATCH ]]; then
  [[ ${1:-} == offline || ${1:-} == cleared ]]
  [[ $SPARK != b && ${IQ566_STAGE_BATCH:-} == "$SPARK" && -s stage-batch && $(<stage-batch) == "$SPARK" ]]
  [[ ! -e stage-one && ! -v IQ566_STAGE_ONE && ! -e pilot-0.jsonl && ! -e spool ]]
  [[ -z ${GPU_FAMILY_TRANSACTION:-}${GPU_CHART_PUT_RETRY:-}${GPU_PUBLISH_LIVE:-} ]]
  if [[ $SPARK == d ]]; then
    # Leave cores 0-3 to the existing D workload, including during preflight.
    taskset -pc 4-19 "$$" >/dev/null
    prefix=(taskset -c 4-19 nice -n 19)
  fi
fi
if [[ ${1:-} == verifier ]]; then
  [[ ${2:-} =~ ^[a-f0-9]{32}$ && $2 == "$(<verifier-claim)" && -s window.json && -s verifier.mjs ]]
  export CUDA_VISIBLE_DEVICES=''
  start_supervisor "$2" verifier verifier
  exit
fi
if [[ ${1:-} == cpu ]]; then
  [[ -s cpu.jsonl && ! -e cpu-results.jsonl ]]
  export CUDA_VISIBLE_DEVICES=''
  if [[ ${2:-} != offline ]]; then
    [[ ${2:-} == inspect || ${2:-} == repair || ${2:-} == stage || ( ${2:-} == upload && $SPARK == d ) ||
       ( ${2:-} == family && ${3:-} == player && $SPARK == d ) ]]
    [[ ${4:-} =~ ^[a-f0-9]{32}$ && $4 == "$(<cpu-claim)" && -s window.json ]]
    export CPU_LIVE="xyquq.5-$SPARK-$2"
    [[ ${CHART_BUCKET:-} =~ ^aerobeat-charts-[0-9]{12}$ ]]
    if [[ $2 == upload ]]; then
      start_supervisor "$4" verifier "$2" "$3"
    else
      start_supervisor "$4" cpu "$2" "$3"
    fi
    exit
  fi
  exec "${prefix[@]}" node --max-old-space-size=1024 cpu.mjs "$2" "$3"
fi
if [[ -e stage-one || -n ${IQ566_STAGE_ONE:-} ]]; then
  [[ $SPARK == a && -s stage-one && ${IQ566_STAGE_ONE:-} == a && ! -e pilot-0.jsonl && ! -e spool ]]
fi
if [[ ${1:-} == offline ]]; then
  CUDA_VISIBLE_DEVICES='' nice -n 19 node pilot.mjs 0 offline
  exit
fi
[[ ${1:-} == cleared && ${2:-} =~ ^[a-f0-9]{32}$ && $2 == "$(<gpu-claim)" ]]
[[ -s eligible.jsonl && -s assigned.json && -s window.json && ${CHART_BUCKET:-} =~ ^aerobeat-charts-[0-9]{12}$ ]]
node --input-type=module -e 'import {intakeWindow} from "./pilot-worker.mjs"; if(intakeWindow(process.env.SPARK).stopped())process.exit(1)'
apps=$(nvidia-smi --query-compute-apps=process_name --format=csv,noheader)
while read -r app; do [[ -z $app || ( $SPARK == c && ${app##*/} == blender ) ]]; done <<< "$apps"
export CUDA_VISIBLE_DEVICES=0 PILOT_LIVE="xyquq.5-$SPARK"
start_supervisor "$2" gpu
