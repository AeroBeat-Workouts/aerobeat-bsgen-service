#!/usr/bin/env python3
"""Run the assigned live workouts on Cookie. Usage: launch-live.py DATE OUTPUT [WORKOUTS | --check-input]

--check-input sends dummy values and never opens a browser or reads the account.
"""
import fcntl, json, re, resource, shlex, subprocess, sys
from pathlib import Path

resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
ROOT = Path('/home/derrick/.dsh/projects/aerobeat')
KEYS = ['AEROBEAT_PRO_TEST_1_EMAIL', 'AEROBEAT_PRO_TEST_1_PASSWORD']
date, output, *rest = sys.argv[1:]
check = rest == ['--check-input']
workouts = 'Boxing-off,Mixed-off,Mixed-90' if check or not rest else rest[0]
if (not re.fullmatch(r'\d{4}-\d\d-\d\d', date) or not re.fullmatch(r'[\w-]+', output) or len(rest) > 1
        or not all(w in ('Flow-off', 'Boxing-off', 'Mixed-off', 'Mixed-90') for w in workouts.split(','))):
    sys.exit('Expected DATE OUTPUT [WORKOUTS | --check-input]')

REMOTE = r'''set -u; cd /mnt/dsh-scratch/potd-4a82-live || exit 2
date=$1; out=$2; check=$3; workouts=$4; exec 3<&0 </dev/null
test ! -e "$out" || { echo "output exists"; exit 4; }
if [ "$check" = 1 ]; then POTD_INPUT_CHECK=1 node ops/potd/run-live.mjs "$date" integration-check.js "$out" <&3; rc=$?; rmdir "$out"; exit $rc; fi
slot=; for n in $(seq 180); do
  read -r load rest </proc/loadavg
  if [ "${load%.*}" -lt 20 ]; then for s in 1 2; do exec 9>>/mnt/dsh-scratch/aerobeat-slot-$s.lock; if flock -n 9; then slot=$s; break; fi; exec 9>&-; done; fi
  [ -n "$slot" ] && break; sleep 10
done
[ -n "$slot" ] || { echo "no free slot in 30 minutes"; exit 7; }
cpus=0,2,4,6; [ "$slot" = 1 ] || cpus=8,10,12,14
build=$(curl -fsS --max-time 30 https://www.aerobeat-workouts.com/review/latest-game/integration.html | grep -oE "integration-[A-Za-z0-9_-]+\.js" | sort -u)
echo "$(date) slot=$slot load=$load build=$build"
run() { systemd-run --user --scope -q -p MemoryMax=4G taskset -c $cpus nice -n 19 env TMPDIR="$PWD/tmp" POTD_XR_MEDIA="$PWD/feature-proof-media.mjs" node ops/potd/run-live.mjs "$date" "$build" "$@"; }
run "$out-guest" setup || exit 8
run "$out" "$workouts" <&3; rc=$?; date; exit $rc
'''

def account():
    path = Path('/home/derrick/.dsh/.env')
    if path.stat().st_mode & 0o077:
        sys.exit('Account file is not private')
    values = {}
    for line in path.read_text().splitlines():
        match = re.fullmatch(r'\s*(?:export\s+)?(\w+)\s*=\s*(.*?)\s*', line)
        if match and match[1] in KEYS:
            value = match[2]
            if len(value) > 1 and value[0] in '"\'' and value[-1] == value[0]:
                value = value[1:-1]
            values[match[1]] = value
    if not all(values.get(k) for k in KEYS):
        sys.exit('Test account 1 unavailable')
    return [values[k] for k in KEYS]

with (ROOT / '.standing-pro-1.lock').open('a') as lock:
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit('Test account 1 is in use')
    pair = ['check@example.invalid', 'check'] if check else account()
    command = ' '.join(['bash', '-c', shlex.quote(REMOTE), 'live', date, output, '1' if check else '0', workouts])
    sys.exit(subprocess.run(['ssh', '-T', '-oBatchMode=yes', '-oServerAliveInterval=30', 'derrick@cookie.tail613fcb.ts.net', command],
                            input=json.dumps(pair).encode()).returncode)
