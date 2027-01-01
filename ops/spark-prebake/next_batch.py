#!/usr/bin/env python3
"""Pico: prepares the next BeatSaver conversion batch for Spark A or C, one batch at a time.

  python3 -B next_batch.py                  do the next step, then exit. Run it from a timer, every 15 minutes.
  python3 -B next_batch.py dry-run [ORDER]  print current numbers and the next selection. Changes nothing.
  python3 -B next_batch.py resume           after a person has dealt with an alert: clear it. The next run carries on.

Steps: check -> download -> digest -> queue -> list -> extend. Each run goes as far as it can.
"waiting" means the next run tries again. An alert stops the job until "resume".

Files in ~/.local/state/aerobeat:
  next-batch.json         state. Create it once by hand with the last order already used: {"last_order": 11002}
                          Do that only after any batch prepared by hand has been added to its Spark.
                          To give up a batch, delete "batch" from it. Its songs are then skipped for good.
  next-batch.config.json  {"handoff": ["/full/path/command"], "order_file": "main.jsonl"}. order_file is optional.
  next-batch.alert        the last alert, one line.
  daily-done              touch this file when Daily-done is announced. Downloads wait for it every day.

Hand-off (owned by Backend3). The job runs: <handoff command> DIGEST_FILE SHA256
  DIGEST_FILE has one JSON row per song, in catalog order: mapId, version, sha256, intermediateKey, order.
  Exit 0:  every job it could create is verified. The last line printed is the path of a JSONL file with those
           rows: the same five fields plus "status": "verified", in the same order. Songs may be left out.
  Exit 75: not finished, for example because of its own quiet hours. The next run calls it again.
  Other:   the job stops and alerts.
  It may be called again with the same arguments, so it must carry on and never create a job twice.
  It keeps its own time limits for queue writes.
"""
import fcntl
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
STATE = Path(os.environ.get('STATE_DIR') or Path.home() / '.local/state/aerobeat')
LIVE = 'https://api.aerobeat-workouts.com/v1/catalog/maps?provider=beatsaver'
UNIT = 'aero-next-dl'
ET = ZoneInfo('America/New_York')

# Runs on a Spark. Reads only. "recent" counts songs converted in the last 24 hours, by output folder time.
PROBE = '''
import json, sys, time
from pathlib import Path
root = Path.home() / 'aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'
phase, pid = sys.argv[1:]
def ids(path): return [json.loads(l) for l in path.read_text().splitlines()] if path.exists() else []
phases = sorted((p for p in root.glob('p*') if p.name[1:].isdigit()), key=lambda p: int(p.name[1:]))
used, recent = set(), 0
for p in phases:
    pilot = ids(p / 'pilot-0.jsonl')
    ready = {r.name[:-6]: r.stat().st_mtime for r in p.glob('*/*.ready')}
    used |= set(ready) | {r['mapId'] for r in ids(p / 'eligible.jsonl') + pilot}
    recent += sum(r['status'] == 'staged' and time.time() - ready.get(r['mapId'], 0) < 86400 for r in pilot)
now, new = root / phase, phases[-1]
launched = (new / 'supervise.log').exists() and (new / 'supervise.pid').exists()
print(json.dumps(dict(
    left=len(ids(now / 'eligible.jsonl')) - len(ids(now / 'pilot-0.jsonl')), recent=recent, used=sorted(used),
    stop=(now / 'STOP').exists(), alive=Path('/proc', pid).exists(),
    newest=new.name, newest_pid=(new / 'supervise.pid').read_text().strip() if launched else '')))
'''

# Runs on a Spark. Gives keys.mjs only this batch, through links, so it does not reread every saved ZIP.
KEYS = '''
import json, subprocess, tempfile
from pathlib import Path
home = Path.home(); zips = home / 'aerobeat-scratch/catalog-zips'
rows = [r for r in map(json.loads, (zips / 'index.jsonl').open()) if r['mapId'] in wanted]
with tempfile.TemporaryDirectory() as d:
    for version in {r['version'] for r in rows}: Path(d, version + '.zip').symlink_to(zips / (version + '.zip'))
    Path(d, 'index.jsonl').write_text(''.join(json.dumps(r) + '\\n' for r in rows))
    run = subprocess.run(['nice', '-n19', home / 'aerobeat-worker/node/bin/node', home / 'aerobeat-scratch/keys.mjs', d],
                         capture_output=True, text=True)
print(json.dumps(dict(code=run.returncode, ids=[r['mapId'] for r in rows], out=run.stdout, err=run.stderr)))
'''


class Wait(Exception):
    """Nothing is wrong. Try again on the next run."""


class Stop(Exception):
    """A person must look."""


def now():
    return datetime.now(ET)


def write(path, text):
    new = Path(f'{path}.new')
    new.write_text(text)
    new.replace(path)


def save(state):
    write(STATE / 'next-batch.json', json.dumps(state) + '\n')


def config():
    path = STATE / 'next-batch.config.json'
    return json.loads(path.read_text()) if path.exists() else {}


def local(*args, **options):
    return subprocess.run(args, text=True, cwd=HERE, **options)


def ssh(spark, command, stdin=''):
    run = local('ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=30',
                f'dgx-spark-{spark}', command, input=stdin, capture_output=True)
    if run.returncode == 255:
        raise Wait(f'Spark {spark.upper()} cannot be reached')
    if run.returncode:
        raise Stop(f'Spark {spark.upper()}: {(run.stderr.strip().splitlines() or ["command failed"])[-1]}')
    return run.stdout


def watch(spark):
    """Phase, supervisor pid and pending retries, from the watcher's state file."""
    return ((STATE / f'watch-{spark}').read_text().strip().split(None, 2) + [''])[:3]


def watcher_active(spark):
    return local('systemctl', '--user', 'is-active', '--quiet', f'aero-chain-{spark}').returncode == 0


def probe(spark):
    phase, pid, _ = watch(spark)
    return json.loads(ssh(spark, f'python3 -B - {phase} {pid}', PROBE))


def live_maps():
    """Songs already in the library."""
    for attempt in range(3):
        try:
            data = json.load(urllib.request.urlopen(LIVE, timeout=60))
            maps = [m.lower() for m in data['maps']]  # a few IDs are in capitals
            if maps and data.get('count', len(maps)) == len(maps) and all(
                    re.fullmatch('beatsaver:[0-9a-f]+', m) for m in maps):
                return {m.split(':')[1] for m in maps}
            error = 'unexpected content'
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
            error = e
        time.sleep(5)
    raise Stop(f'the live song list is not usable: {error}')


def order_rows():
    path = STATE / 'catalog-list' / config().get('order_file', 'main.jsonl')
    return [json.loads(line) for line in path.read_text().splitlines()]


def never_convert():
    return set(json.loads((HERE / 'never-convert.json').read_text()))


def select(after, count, used):
    """The next songs in order, as {mapId: order}, and how many were left out for each reason."""
    leave = {'never convert': never_convert(), 'held': set(json.loads((HERE / 'stock-holds.json').read_text())),
             'already in a phase': used, 'already live': live_maps()}
    songs, left_out = {}, Counter()
    for row in order_rows():
        if row['order'] <= after:
            continue
        if len(songs) == count:
            break
        reason = next((why for why, ids in leave.items() if row['mapId'] in ids),
                      'ledger active' if row['ledger'] == 'active' else None)
        if reason:
            left_out[reason] += 1
        else:
            songs[row['mapId']] = row['order']
    return songs, dict(left_out)


def check(state, dry=False):
    sparks = {spark: probe(spark) for spark in 'ac'}
    for spark, p in sparks.items():
        p['days'] = p['left'] / p['recent'] if p['recent'] else float('inf')
        print(f"Spark {spark.upper()}: {p['left']} songs left, {p['recent']} converted in 24 hours, {p['days']:.1f} days"
              + (', paused' if p['stop'] or not watcher_active(spark) else ''))
        if not p['left'] and not p['alive']:
            raise Stop(f'the list on Spark {spark.upper()} ran out. extend-phase.sh cannot extend an empty list')
    spark = min(sparks, key=lambda s: sparks[s]['days'])
    due = sparks[spark]['days'] < 2
    if not due and not dry:
        raise Wait('no Spark has under two days of songs left')
    songs, left_out = select(state['last_order'], min(2500, 3 * sparks[spark]['recent']),
                             set(sparks['a']['used']) | set(sparks['c']['used']))
    if not songs:
        raise Wait(f"no songs to add after order {state['last_order']}")
    first, last = min(songs.values()), max(songs.values())
    print(f"{'' if due else 'not due yet; '}next batch: Spark {spark.upper()}, {len(songs)} songs, orders {first} to {last}, "
          f'left out {left_out}')
    if dry:
        print('first songs:', *list(songs)[:10], '| last songs:', *list(songs)[-5:])
        return
    state['last_order'] = last
    state['batch'] = dict(step='download', spark=spark, name=f'{first}-{last}', songs=songs)


def downloads_allowed():
    """From Daily-done until 11:05 PM ET. None starts in the last five minutes."""
    t = now()
    night = t.replace(hour=23, minute=25, second=0, microsecond=0)
    if t < night:
        night -= timedelta(days=1)
    marker = STATE / 'daily-done'
    return t.strftime('%H%M') < '2300' and marker.exists() and marker.stat().st_mtime >= night.timestamp()


def download(state, batch):
    spark, log = batch['spark'], f"next-dl-{batch['name']}.log"
    status, _, text = ssh(spark, f'cd ~/aerobeat-scratch; systemctl --user show {UNIT} -p ActiveState -p Result; '
                                 f'echo ---; cat {log} 2>/dev/null; true').partition('---\n')
    if re.search('^ActiveState=(active|activating|deactivating)$', status, re.M):
        raise Wait(f"Spark {spark.upper()} is downloading {batch['name']}")
    if re.search(r'^done \d+ exceptions \d+$', text, re.M):
        batch['exceptions'] = dict(re.findall(r'^EXCEPTION (\S+) (.*)$', text, re.M))
        batch['step'] = 'digest'
        return
    if batch.pop('started', False) and 'Result=timeout' not in status:  # timeout is the planned stop at 11:05 PM ET
        limited = re.search('HTTP Error (429|503)', text)
        raise Stop(f'BeatSaver answered {limited[1]}; the download is stopped' if limited else
                   f"the download on Spark {spark.upper()} failed: {(text.strip().splitlines() or ['no log'])[-1]}")
    if not downloads_allowed():
        raise Wait('downloads run only from Daily-done (touch the daily-done file) to 11:05 PM ET')
    for other in 'ac':
        if ssh(other, "pgrep -f '[d]igest.py' || true").strip():
            raise Wait(f'another download is running on Spark {other.upper()}')
    t = now()
    seconds = int(t.replace(hour=23, minute=5, second=0, microsecond=0).timestamp() - t.timestamp())
    batch['started'] = True
    save(state)
    ssh(spark, f"cd ~/aerobeat-scratch && cat > ids-{batch['name']}.json && "
               f'{{ systemctl --user reset-failed {UNIT} 2>/dev/null || true; }} && '
               f'systemd-run --user --unit={UNIT} --nice=19 -p MemoryMax=512M -p RuntimeMaxSec={seconds} '
               f'-p StandardOutput=truncate:$HOME/aerobeat-scratch/{log} -p StandardError=inherit '
               f"/usr/bin/python3 $HOME/aerobeat-scratch/digest.py $HOME/aerobeat-scratch/ids-{batch['name']}.json "
               '$HOME/aerobeat-scratch/catalog-zips', json.dumps([i for i in batch['songs'] if i not in never_convert()]))
    raise Wait(f"download of {len(batch['songs'])} songs started on Spark {spark.upper()}")


def saved_zips(spark, ids):
    """Recompute each song's row from its saved ZIP. Returns rows and faults by mapId."""
    run = json.loads(ssh(spark, 'python3 -B -', f'wanted = set({json.dumps(list(ids))})\n{KEYS}'))
    rows = {r['mapId']: r for r in map(json.loads, run['out'].splitlines())}
    faults = dict(re.findall(r'^FAULT (\S+) (.*)$', run['err'], re.M))
    if run['code']:
        song = next((i for i in run['ids'] if i not in rows and i not in faults), 'none')
        raise Stop(f'keys.mjs failed at song {song}. If its ZIP is faulty, add it to never-convert.json, '
                   'commit and push, then resume')
    return rows, faults


def digest(state, batch):
    never = never_convert()
    rows, faults = saved_zips(batch['spark'], [i for i in batch['songs'] if i not in never])
    batch['exceptions'] |= faults
    for song in batch['songs']:
        if song not in rows:
            batch['exceptions'].setdefault(song, 'never convert' if song in never else 'no saved ZIP')
    folder = STATE / 'catalog-list'
    text = ''.join(json.dumps(rows[i] | {'order': order}) + '\n' for i, order in batch['songs'].items() if i in rows)
    write(folder / f"digests-{batch['name']}.jsonl", text)
    write(folder / f"exceptions-{batch['name']}.json", json.dumps(batch['exceptions'], indent=1) + '\n')
    batch.update(step='queue', digests=str(folder / f"digests-{batch['name']}.jsonl"),
                 sha256=hashlib.sha256(text.encode()).hexdigest())
    print(f"digest file ready: {len(rows)} songs, {len(batch['exceptions'])} exceptions")


def queue(state, batch):
    command = config().get('handoff')
    if not command:
        raise Stop(f"the queue hand-off is not configured; {batch['digests']} is ready for it")
    run = local(*command, batch['digests'], batch['sha256'], stdout=subprocess.PIPE)
    if run.returncode == 75:
        raise Wait('the queue hand-off is not finished')
    path = (run.stdout.strip().splitlines() or [''])[-1]
    if run.returncode or not Path(path).is_file():
        raise Stop(f'the queue hand-off failed with exit {run.returncode}')
    batch.update(step='list', verified=path)


def make_list(state, batch):
    spark, songs = batch['spark'], batch['songs']
    rows = [json.loads(line) for line in Path(batch['verified']).read_text().splitlines()]
    ids = [r['mapId'] for r in rows]
    if not ids or len(set(ids)) != len(ids) or any(r['status'] != 'verified' for r in rows):
        raise Stop('the verified file is empty, has a song twice, or has a song that is not verified')
    if ids != [i for i in songs if i in set(ids)] or any(r['order'] != songs[r['mapId']] for r in rows):
        raise Stop('the verified file does not match the songs and orders of this batch')
    saved, _ = saved_zips(spark, ids)
    bad = [r['mapId'] for r in rows
           if any(r[k] != saved.get(r['mapId'], {}).get(k) for k in ('version', 'sha256', 'intermediateKey'))]
    if bad:
        raise Stop(f'{len(bad)} verified songs do not match their saved ZIPs, first {bad[0]}')
    used = {i for other in 'ac' for i in probe(other)['used']} & set(ids)
    if used and 'list' not in batch:
        raise Stop(f'{len(used)} songs of this batch are already in a phase, first {min(used)}')
    for song in songs:
        if song not in set(ids):
            batch['exceptions'].setdefault(song, 'no verified queue job')
    write(STATE / 'catalog-list' / f"exceptions-{batch['name']}.json", json.dumps(batch['exceptions'], indent=1) + '\n')
    with open(Path(os.environ['XDG_RUNTIME_DIR'], 'aerobeat-relaunch.lock'), 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        local('git', 'pull', '-q', '--ff-only', check=True)
        if 'list' not in batch:
            numbers = [int(p.name.split('-')[1]) for p in HERE.glob('catalog-[0-9]*-[ac].json')]
            batch['list'] = f'catalog-{max(numbers, default=0) + 1}-{spark}.json'
            save(state)
        name = batch['list']
        (HERE / name).write_text(json.dumps(ids))
        local('git', 'add', name, check=True)
        if local('git', 'diff', '--quiet', 'HEAD', '--', name).returncode:
            local('git', 'commit', '-qm', f"Catalog songs {batch['name']} for Spark {spark.upper()}", '--', name, check=True)
        local('git', 'push', '-q', check=True)
    batch['step'] = 'extend'
    print(f'{name} pushed with {len(ids)} songs')


def start_watcher(spark):
    """As in tempo-switch.sh."""
    local('systemctl', '--user', 'reset-failed', f'aero-chain-{spark}', stderr=subprocess.DEVNULL)
    top = local('git', 'rev-parse', '--show-toplevel', capture_output=True, check=True).stdout.strip()
    options = ['Restart=on-abnormal', 'RestartSec=10', 'StartLimitIntervalSec=600', 'StartLimitBurst=3',
               'MemoryMax=256M', 'MemorySwapMax=0']
    local('systemd-run', '--user', f'--unit=aero-chain-{spark}', f'--working-directory={top}',
          *[x for o in options for x in ('-p', o)], 'bash', str(HERE / 'watch-chain.sh'), spark, check=True)


def finish(batch, phase, pid):
    spark = batch['spark']
    write(STATE / f'watch-{spark}', f'{phase} {pid} {watch(spark)[2]}\n')
    start_watcher(spark)
    batch['step'] = 'done'


def extend(state, batch):
    spark, name = batch['spark'], batch['list']
    p, active = probe(spark), watcher_active(spark)
    songs = set(json.loads((HERE / name).read_text()))
    there = bool(songs & set(p['used']))
    look = f'Spark {spark.upper()}: the extension did not finish. Follow the header of extend-phase.sh, then resume'
    if 'old' in batch:  # an earlier run began the extension and did not finish
        if there and active:
            batch['step'] = 'done'
            return
        if there and p['newest_pid']:
            return finish(batch, p['newest'], p['newest_pid'])
        if there or not active:
            raise Stop(look)
    elif there:
        raise Stop(f'songs of {name} are already in a phase on Spark {spark.upper()}')
    # extend-phase.sh can take 35 minutes, so the 1:30 to 2:45 AM ET quiet time starts at 12:50 AM here.
    if '0050' <= now().strftime('%H%M') < '0245':
        raise Wait('no extension from 12:50 to 2:45 AM ET')
    if p['left'] < 3:  # extend-phase.sh needs songs left after the current one
        raise Stop(f'the list on Spark {spark.upper()} has run out, or nearly. Launch {name} by hand')
    if p['stop'] or not p['alive'] or not active:
        raise Wait(f'Spark {spark.upper()} is paused or between phases')
    batch['old'] = watch(spark)[0]
    save(state)
    local('systemctl', '--user', 'stop', f'aero-chain-{spark}', check=True)
    phase, pid, _ = watch(spark)
    new = f'p{int(phase[1:]) + 1}'
    pin, tree = (STATE / f'watch-{spark}.pins').read_text().split()
    run = local('bash', str(HERE / 'extend-phase.sh'), spark, phase, pid, pin, tree, name, stdout=subprocess.PIPE)
    print(run.stdout, end='')
    started = re.search(r'^started supervisor (\d+)$', run.stdout, re.M)
    if started:
        return finish(batch, new, started[1])
    p = probe(spark)
    if p['newest'] == new and p['newest_pid'] and songs & set(p['used']):
        return finish(batch, new, p['newest_pid'])
    # 255 is a dropped connection: a STOP may still follow, so leave the watcher off.
    if run.returncode != 255 and p['newest'] == phase and not p['stop']:
        start_watcher(spark)
        del batch['old']
        raise Stop(f'extend-phase.sh refused {name}. Nothing changed on Spark {spark.upper()} and its watcher is back on')
    raise Stop(look)


STEPS = dict(download=download, digest=digest, queue=queue, list=make_list, extend=extend)


def work(state):
    if 'batch' not in state:
        check(state)
        save(state)
    batch = state['batch']
    while batch['step'] != 'done':
        STEPS[batch['step']](state, batch)
        save(state)
    del state['batch']
    save(state)
    print(f"Spark {batch['spark'].upper()} extended with {batch['list']}")


def main(args):
    path, alert = STATE / 'next-batch.json', STATE / 'next-batch.alert'
    if args[:1] == ['dry-run']:
        state = json.loads(path.read_text()) if path.exists() else {}
        if args[1:]:
            state['last_order'] = int(args[1])
        if 'batch' in state:
            print(f"in progress: Spark {state['batch']['spark'].upper()} {state['batch']['name']}, step {state['batch']['step']}")
        if 'last_order' not in state:
            print('there is no state file yet: give the last order already used')
            return 2
        try:
            check(state, dry=True)
        except (Wait, Stop) as e:
            print('the dry run stopped:', e)
            return 1
        return 0
    if args not in ([], ['resume']):
        print(__doc__)
        return 2
    with open(STATE / 'next-batch.lock', 'w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print('another run is active')
            return 0
        if not path.exists():
            print(f'there is no {path}: see the top of this script')
            return 1
        state = json.loads(path.read_text())
        if args:
            state.pop('stopped', None)
            save(state)
            alert.unlink(missing_ok=True)
            print('alert cleared; the next run carries on')
            return 0
        if 'stopped' in state:
            print('stopped:', state['stopped'])
            return 1
        try:
            work(state)
        except Wait as e:
            save(state)
            print('waiting:', e)
        except Exception as e:
            text = str(e) if isinstance(e, Stop) else f'{type(e).__name__}: {e}'
            state['stopped'] = ' '.join(f"{now():%b %-d, %-I:%M %p} ET next batch stopped: {text}".split())
            save(state)
            write(alert, state['stopped'] + '\n')
            print('ALERT', state['stopped'])
            return 1
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
