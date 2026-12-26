#!/usr/bin/env bash
# Offline only. Feed the rendered cycle from paired=0 to EOF, and optionally a real cycle's stdout.
set -euo pipefail
cycle=$1
[[ $(head -1 "$cycle") == paired=0 ]]
bash -n "$cycle"
run() {
 mode=$1 rows='' phase=batch1798317769 D=fixture tier=popular bucket=fixture
 [[ $mode != cpu ]] || rows='1 a a {}'
 date() { if [[ $mode == overrun ]]; then echo 1798319570; else echo 1798318815; fi; }
 ssh() { [[ $1 == -n ]] || sed -n '' ; }
 sleep() { echo "wait=$1"; }
 exec() { [[ $* == 'bash .e5-recovery/upload-cycle.sh' ]]; echo next; }
 bash() {
  case "$1" in
   .e5-recovery/follow-upload.sh|.e5-recovery/throughput.sh) return 0;;
   .e5-recovery/gpu-gap.sh) ;;
   *) return 99;;
  esac
  if [[ $mode == cpu ]]; then [[ $* == '.e5-recovery/gpu-gap.sh batch1798317769 publish 5' ]]; return; fi
  [[ $* == '.e5-recovery/gpu-gap.sh batch1798317769 publish 37 empty' ]]
  local n=37 i
  case $mode in
   real) sed -n '1,$p' "$replay"; return;;
   empty) return 0;;
   partial|duplicate|foreign) n=36;;
   429|503) echo "HTTP $mode" >&2; return 1;;
  esac
  for ((i=1;i<=n;i++)); do printf 'gpu1798317769 a %x archived\n' "$i"; done
  case $mode in
   duplicate) echo 'gpu1798317769 c 1 archived';;
   foreign) echo 'gpu1798315969 a 25 archived';;
   failed) return 1;;
  esac
 }
 declare -gA claim=([d]=fixture)
}
# Run in fresh shells: an if/|| around source would suppress errexit inside the real cycle.
export -f run
export cycle replay=${2:-}
for mode in full partial foreign empty cpu overrun failed duplicate 429 503 ${replay:+real}; do
 rc=0
 output=$(bash -euo pipefail -c 'run "$1"; source "$cycle"' _ "$mode") || rc=$?
 case $mode in
  failed|duplicate|429|503) [[ $rc != 0 && $output != *next* ]];;
  full|real) [[ $rc == 0 && $output == *$'wait=60\nnext' ]];;
  overrun) [[ $rc == 0 && $output == *next && $output != *wait=* ]];;
  *) [[ $rc == 0 && $output == *$'wait=754\nnext' ]];;
 esac
 echo "pass $mode"
done
