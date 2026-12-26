#!/usr/bin/env bash
# Render to stdout only. Input is the original private operator directory, not a live installer.
set -euo pipefail
cd "${1:?original operator directory}"
sha256sum --check --status <<'HASHES'
816a14546b50ce82e2712b899f58a178e70ac8257769813ece40ffcb7fa9958d  upload-cycle.sh
f99f0d4d8ea809ec2eab8bbf97ce0e83bcb92673e3cb20df807029fa468e59d4  gpu-gap.sh
HASHES
sed -n '1,36p' upload-cycle.sh
printf '%s\n' 'paired=0'
sed -n '37,39p' upload-cycle.sh
# lastpipe keeps the counter in this shell. pipefail propagates even a late reconciliation failure.
while IFS= read -r line; do printf '%s\n' "$line"; done <<'CYCLE'
 shopt -s lastpipe
 declare -A archived=()
 bash .e5-recovery/gpu-gap.sh "$phase" publish 37 empty | while IFS= read -r line; do
  printf '%s\n' "$line"
  if [[ $line =~ ^gpu${phase#batch}\ [acd]\ ([0-9a-f]{1,16})\ archived$ ]]; then
   id=${BASH_REMATCH[1]}
   [[ ! ${archived[$id]+present} ]]
   archived[$id]=1
   (( ++paired <= 37 ))
  fi
 done
 shopt -u lastpipe
CYCLE
sed -n '41,58p' upload-cycle.sh
# Retain a minute at the boundary for the separate host watch to hold intake.
printf '%s\n' 'if (( paired == 37 && remaining > 60 )); then remaining=60; fi'
sed -n '59,$p' upload-cycle.sh
