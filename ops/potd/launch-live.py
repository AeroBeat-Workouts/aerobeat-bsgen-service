#!/usr/bin/env python3
"""Run the assigned live workouts on Cookie, Chip or Spark B. Usage: launch-live.py DATE OUTPUT [WORKOUTS [DIFFICULTY] | --check-input]

POTD_ACCOUNT picks the assigned pool account (1-4, default 1).
POTD_HOST picks the machine (cookie, chip or spark-b, default cookie). WORKOUTS can be `setup` for a guest check with no sign-in.
--check-input sends dummy values and never opens a browser or reads the account.
"""
import fcntl, json, os, re, resource, shlex, subprocess, sys
from pathlib import Path

resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
ROOT = Path('/home/derrick/.dsh/projects/aerobeat')
ACCOUNT = os.environ.get('POTD_ACCOUNT', '1')
if ACCOUNT not in ('1', '2', '3', '4'):
    sys.exit('POTD_ACCOUNT must be 1-4')
# Folder, browser lock, load limit (Chip: 70% of 8 threads; Spark B: none), memory limit, CPUs, renderer, address, setup.
HOSTS = {
    'cookie': ('/mnt/dsh-scratch/potd-4a82-live', '/mnt/dsh-scratch/aerobeat-slot-2.lock', '20', '4G', '8,10,12,14', 'swiftshader', 'cookie', ''),
    'chip': ('/mnt/dsh-volume/potd-4a82-live', '/mnt/dsh-volume/aerobeat-chip-browser.lock', '5.6', '3G', '0-7', 'gpu', 'chip', ''),
    'spark-b': ('/home/derrick/aerobeat-scratch/potd-4a82', '/home/derrick/aerobeat-scratch/potd-4a82/browser.lock', '9999', '8G', '0-19', 'swiftshader', 'dgx-spark-b',
                'export PATH=/home/derrick/aerobeat-worker/node/bin:$PATH POTD_CHROMIUM=/home/derrick/.cache/ms-playwright/chromium-1234/chrome-linux/chrome; unset DBUS_SESSION_BUS_ADDRESS; '
                'scope="--unit=potd-4a82 --collect -p RuntimeMaxSec=7200"; start_load=14'),
}
HOST = os.environ.get('POTD_HOST', 'cookie')
if HOST not in HOSTS:
    sys.exit('POTD_HOST must be cookie, chip or spark-b')
KEYS = [f'AEROBEAT_PRO_TEST_{ACCOUNT}_{part}' for part in ('EMAIL', 'PASSWORD')]
date, output, *rest = sys.argv[1:]
check = rest == ['--check-input']
workouts = 'Boxing-off,Mixed-off,Mixed-90' if check or not rest else rest[0]
difficulty = rest[1] if len(rest) == 2 else 'Easy'
if (not re.fullmatch(r'\d{4}-\d\d-\d\d', date) or not re.fullmatch(r'[\w-]+', output) or len(rest) > 2
        or difficulty not in ('Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus')
        or workouts not in ('login', 'setup') and not all(w in ('Flow-off', 'Boxing-off', 'Mixed-off', 'Mixed-90') for w in workouts.split(','))):
    sys.exit('Expected DATE OUTPUT [WORKOUTS [DIFFICULTY] | --check-input]')

# Seconds Latest must be unchanged before a run starts. 0 skips the wait.
MIN_AGE = int(os.environ.get('POTD_MIN_AGE', '1800'))

REMOTE = r'''set -u; cd "$7" || exit 2
date=$1; out=$2; check=$3; workouts=$4; difficulty=$5; min_age=$6; lock=$8; max=$9; mem=${10}; cpus=${11}; export POTD_RENDERER=${12} POTD_MAX_LOAD=$max; scope=; eval "${14}"; exec 3<&0 </dev/null
test ! -e "$out" || { echo "output exists"; exit 4; }
if [ "$check" = 1 ]; then POTD_INPUT_CHECK=1 node ops/potd/run-live.mjs "$date" integration-check.js "$out" <&3; rc=$?; rmdir "$out"; exit $rc; fi
page=https://www.aerobeat-workouts.com/review/latest-game/integration.html
latest_age() {
  local stamp; stamp=$(curl -fsSI --max-time 30 $page | tr -d '\r' | sed -n 's/^last-modified: //Ip')
  [ -n "$stamp" ] || { echo "Latest gave no change time" >&2; return 1; }
  echo $(( $(date +%s) - $(date -d "$stamp" +%s) ))
}
for n in $(seq 120); do age=$(latest_age) || exit 9; [ "$age" -ge "$min_age" ] && break; sleep 60; done
exec 9>>"$lock"
for n in $(seq 30); do
  flock -w 3600 9 || { echo "browser lock busy for an hour"; exit 7; }
  read -r load rest </proc/loadavg; awk "BEGIN{exit !($load < $max)}" && break
  flock -u 9; load=; sleep 60
done
[ -n "$load" ] || { echo "load stayed at $max or more"; exit 7; }
age=$(latest_age) || exit 9; [ "$age" -ge "$min_age" ] || { echo "Latest changed ${age}s ago"; exit 9; }
build=$(curl -fsS --max-time 30 $page | grep -oE "integration-[A-Za-z0-9_-]+\.js" | sort -u)
echo "$(date) host=$(hostname) load=$load build=$build age=${age}s"
run() {
  # Some machines need a lower load before each browser than during a run.
  for n in $(seq 30); do read -r now rest </proc/loadavg; awk "BEGIN{exit !($now < ${start_load:-$max})}" && break; sleep 20; now=; done
  [ -n "$now" ] || { echo "load stayed too high to start a browser"; return 7; }
  echo "browser start load=$now"
  systemd-run --user --scope -q $scope -p MemoryMax=$mem taskset -c $cpus nice -n 19 env TMPDIR="$PWD/tmp" POTD_XR_MEDIA="$PWD/feature-proof-media.mjs" node ops/potd/run-live.mjs "$date" "$build" "$@"
}
run "$out-guest" setup || exit 8
[ "$workouts" = setup ] && exit 0
run "$out" "$workouts" "$difficulty" <&3; rc=$?; date; exit $rc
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
        sys.exit(f'Test account {ACCOUNT} unavailable')
    return [values[k] for k in KEYS]

with (ROOT / f'.standing-pro-{ACCOUNT}.lock').open('a') as lock:
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit(f'Test account {ACCOUNT} is in use')
    pair = ['check@example.invalid', 'check'] if check else account()
    command = ' '.join(['bash', '-c', shlex.quote(REMOTE), 'live', date, output, '1' if check else '0', workouts, difficulty, str(MIN_AGE), *map(shlex.quote, HOSTS[HOST])])
    sys.exit(subprocess.run(['ssh', '-T', '-oBatchMode=yes', '-oServerAliveInterval=30', f'derrick@{HOSTS[HOST][6]}.tail613fcb.ts.net', command],
                            input=json.dumps(pair).encode()).returncode)
