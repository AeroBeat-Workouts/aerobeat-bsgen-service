#!/usr/bin/env python3
"""Pico: prepares the next BeatSaver conversion batch for Spark A or C, one batch at a time.

  python3 -B next_batch.py                  do the next step, then exit. Run it from a timer, every 15 minutes.
  python3 -B next_batch.py health           look at both Sparks and alert, nothing else. Run it from its own timer: it does
                                            not wait for a long step, because it has its own lock and state file.
  python3 -B next_batch.py dry-run [ORDER]  print current numbers and the next selection. Changes nothing.
  python3 -B next_batch.py resume           after a person has dealt with a stop: the next run carries on.

Steps: check -> download -> digest -> queue -> list -> extend. Each run goes as far as it can.
"waiting" means the next run tries again. A problem gives an alert and stops the job until "resume".
"health" alerts once if a Spark has under 12 hours of songs left, has stopped without a planned pause, or cannot be
reached for an hour.
Exit code 3: new lines in next-batch.alert, also printed after "ALERT". 1: still stopped or, for "health", still a
problem, nothing new. 0: all else. A crash, or a missing or broken state file, gives an alert and 3 too.

After "verified after later songs": in this checkout, commit and push a list catalog-<next number>-<spark>.json with only
  the late songs. In
  next-batch.json set in "batch": "step": "extend", "list": the file name, "orders": [its first, its last order],
  "more": true. Then resume: the job waits for the reader, adds that list and goes on with the rest.
  If it then says extend-phase.sh refused the next list, wait a few minutes and resume again.

Files in ~/.local/state/aerobeat:
  next-batch.json         state. Create it once by hand with the last order already used: {"last_order": 11002}
                          Do that only after any batch prepared by hand has been added to its Spark.
                          To give up a batch, delete "batch" from it. Its songs are then skipped for good.
  next-batch-health.json  state of "health". It makes this file itself.
  next-batch.config.json  {"handoff": ["bash", "/full/path/queue-range.sh"]}
  next-batch.alert        one line per alert, newest last.
  catalog-list/active-songs.jsonl
                          songs passed over because the ledger has them as active: {"order", "mapId"}. Not converted.
  daily-done              touch this file when Daily-done is announced. Downloads wait for it every day.

Hand-off (Backend3, Bead aerobeat-web-assembly-qs9bc). The job runs:
  queue-range.sh DIGEST_FILE SHA256 EXCEPTIONS_FILE
  DIGEST_FILE has one JSON row per song, in catalog order: mapId, version, sha256, intermediateKey, order.
  EXCEPTIONS_FILE is {mapId: reason} for every other "missing" song of main.jsonl in this range.
  It writes catalog-queue/verified/catalog-verified-<first>-<last>.jsonl and prints the SHA-256 of that file. <first>
  and <last> are the first and last order in the digest file, so the name stays the same when it is called again.
  Exit 0:  finished, or stopped by its own time limits. Songs verified so far go to the Spark, then it is called again.
  Exit 75: put off by a memory guard. The next run calls it again.
  Other:   the job stops and alerts.
  When every row is handled it prints "finished <first>-<last> verified=N refused=M" and writes, next to the verified
  file, catalog-verified-<first>-<last>.done: {"first", "last", "verified", "refused": [{"order", "mapId", "reason"}],
  "finished_at"}. The refused songs are added to EXCEPTIONS_FILE when the batch is finished.
  The "spark" field in its rows is not used.

One batch is one unbroken order range for one Spark, left-out songs included. With its first list, the job commits
  {"first", "last", "spark"} to catalog-spark.json here, so that the upload reader takes the whole range from that
  Spark. Orders outside the listed ranges keep the old rule: odd on A, even on C. Backend3 creates the file.

Upload reader (Backend3, by hand). Hard rule: never extend a Spark with a song the installed upload reader does not
  know. One such song stops all uploads from that Spark. So each verified part gives an alert line, and the job waits
  until catalog-list/reader-installed.json covers the order of every song in the part, both in "ranges" and in
  "spark_ranges" for this Spark, and the file it names has every song. Backend3 replaces it after each install:
  {"ranges": [[first, last], ...], "spark_ranges": [[first, last, "a"], ...], "installed_rows_file": path of a file
  with one JSON row per song, with its mapId, ...}. A missing field or file means not installed.
"""
import fcntl
import hashlib
import http.client
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
STATE = Path(os.environ.get('STATE_DIR') or Path.home() / '.local/state/aerobeat')
PROJECT = Path('/home/derrick/.dsh/projects/aerobeat')  # "installed_rows_file" is relative to this
LIVE = 'https://api.aerobeat-workouts.com/v1/catalog/maps?provider=beatsaver'
UNIT = 'aero-next-dl'
ET = ZoneInfo('America/New_York')
A_DAY, BATCH = 1200, 2500  # songs one Spark converts in a day; most songs in a batch
ACTIVE = 'active in the ledger'  # not a "missing" row, so it needs no exception

# Runs on a Spark. Reads only. "quiet" is the number of minutes since the supervisor last wrote to its log.
# "fault" says why a phase with a STOP file did not end by a planned pause. The supervisor also writes STOP itself, when
# its 23-hour window ends and on some memory and host faults.
PROBE = '''
import json, sys, time
from datetime import datetime
from pathlib import Path
root = Path.home() / 'aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'
phase, pid = sys.argv[1:]
def ids(path):  # leaves out a last line that is still being written
    return [json.loads(l) for l in path.open() if l.endswith('\\n')] if path.exists() else []
phases = sorted((p for p in root.glob('p*') if p.name[1:].isdigit()), key=lambda p: int(p.name[1:]))
used = set()
for p in phases:
    used |= {r.name[:-6] for r in p.glob('*/*.ready')}
    used |= {r['mapId'] for r in ids(p / 'eligible.jsonl') + ids(p / 'pilot-0.jsonl')}
now, new = root / phase, phases[-1]
stop, alive, fault = (now / 'STOP').exists(), Path('/proc', pid).exists(), ''
if stop and not alive:
    log = [json.loads(l) for l in (now / 'supervise.log').open(errors='replace') if l.startswith('{"event": ') and l.endswith('}\\n')]
    fault = log[-1].get('reason', 'no reason in its log') if log else 'nothing in its log'
    if fault == 'intake-stop':
        began = next(datetime.fromisoformat(e['et']).timestamp() for e in log if e['event'] == 'intake-stop')
        late = began >= json.loads((now / 'window.json').read_text())['intake']
        fault = 'its time window ended' if late else ''
launched = (new / 'supervise.log').exists() and (new / 'supervise.pid').exists()
print(json.dumps(dict(
    left=len(ids(now / 'eligible.jsonl')) - len(ids(now / 'pilot-0.jsonl')), used=sorted(used),
    quiet=(time.time() - (now / 'supervise.log').stat().st_mtime) / 60,
    stop=stop, alive=alive, fault=fault,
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


def save(state, name='next-batch.json'):
    write(STATE / name, json.dumps(state) + '\n')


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


def watcher_active(spark, kinds=('chain', 'switch')):
    """tempo-switch.sh also watches a Spark, as aero-switch-<spark>, and starts its next phase."""
    return any(local('systemctl', '--user', 'is-active', '--quiet', f'aero-{kind}-{spark}').returncode == 0
               for kind in kinds)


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
        except (OSError, http.client.HTTPException, ValueError, KeyError, TypeError, AttributeError) as e:
            error = e
        time.sleep(5)
    raise Stop(f'the live song list is not usable: {error}')


def read_rows(path):
    return [json.loads(line) for line in Path(path).read_text().splitlines()]


def order_rows():
    return read_rows(STATE / 'catalog-list/main.jsonl')


alerts = []  # from this run


def alert(text):
    line = ' '.join(f"{now():%b %-d, %-I:%M %p} ET {text}".split())
    with (STATE / 'next-batch.alert').open('a') as f:
        f.write(line + '\n')
    print('ALERT', line)
    alerts.append(line)
    return line


def tell(state, key, text):
    """Alert once per problem. An empty text means that the problem is over."""
    told = state.setdefault('told', [])
    if bool(text) == (key in told):
        return
    if text:
        alert(text)
    state['told'] = told + [key] if text else [k for k in told if k != key]


def health(state):
    """Is a Spark running out, or has it stopped?"""
    for spark in 'ac':
        name, dark = f'Spark {spark.upper()}', state.setdefault('dark', {})
        try:
            p = probe(spark)
        except Wait as e:
            print(e)
            hours = (now().timestamp() - dark.setdefault(spark, now().timestamp())) / 3600
            tell(state, f'{spark} dark', hours >= 1 and f'{name} cannot be reached for over an hour')
            continue
        except Exception as e:
            tell(state, f'{spark} check', f'{name} cannot be checked: {type(e).__name__}: {e}')
            continue
        dark.pop(spark, None)
        tell(state, f'{spark} dark', '')
        tell(state, f'{spark} check', '')
        tell(state, f'{spark} low', p['left'] < A_DAY / 2 and f"{name} has under 12 hours left: {p['left']} songs")
        # Without a STOP file its watcher normally starts the next phase, but can wait 35 minutes for an extension of the
        # other Spark. With one it never does.
        why = p['fault'] if p['stop'] else 'no STOP file' if p['quiet'] > 45 or not watcher_active(spark) else ''
        tell(state, f'{spark} stopped', not p['alive'] and why and
             f'{name} has stopped after {watch(spark)[0]}, not by a planned pause: {why}')


def never_convert():
    return set(json.loads((HERE / 'never-convert.json').read_text()))


def select(after, count, used):
    """The next songs in order, as {mapId: order}, and the songs left out on the way, as {mapId: reason}."""
    leave = {'never convert': never_convert(), 'held': set(json.loads((HERE / 'stock-holds.json').read_text())),
             'already in a phase': used, 'already live': live_maps()}
    songs, left_out = {}, {}
    for row in order_rows():
        if row['order'] <= after:
            continue
        if len(songs) == count:
            break
        reason = ACTIVE if row['ledger'] == 'active' else next(
            (why for why, ids in leave.items() if row['mapId'] in ids), None)
        if reason:
            left_out[row['mapId']] = reason
        else:
            songs[row['mapId']] = row['order']
    return songs, left_out


def with_range(first, last, spark):
    """The entries of catalog-spark.json including this one. An overlap with any other entry is refused."""
    path = HERE / 'catalog-spark.json'
    if not path.exists():
        raise Stop('catalog-spark.json is missing. Backend3 creates it')
    entries, new = json.loads(path.read_text()), dict(first=first, last=last, spark=spark)
    for e in entries:
        if new.items() <= e.items():  # written by an earlier run or part of this batch
            return entries
        if e['first'] <= last and first <= e['last']:
            raise Stop(f"orders {first} to {last} overlap {e['first']} to {e['last']} in catalog-spark.json")
    return entries + [new]


def check(state, dry=False):
    sparks = {spark: probe(spark) for spark in 'ac'}
    for spark, p in sparks.items():
        print(f"Spark {spark.upper()}: {p['left']} songs left, {p['left'] / A_DAY:.1f} days"
              + (', paused' if p['stop'] or not watcher_active(spark) else ''))
        if not p['left'] and not p['alive']:
            raise Stop(f'the list on Spark {spark.upper()} ran out. extend-phase.sh cannot extend an empty list')
    spark = min(sparks, key=lambda s: sparks[s]['left'])
    due = sparks[spark]['left'] < 2 * A_DAY
    if not due and not dry:
        raise Wait('no Spark has under two days of songs left')
    songs, left_out = select(state['last_order'], BATCH, set(sparks['a']['used']) | set(sparks['c']['used']))
    if not songs:
        raise Wait(f"no songs to add after order {state['last_order']}")
    first, last = state['last_order'] + 1, max(songs.values())  # no gap after the batch before
    print(f"{'' if due else 'not due yet; '}next batch: Spark {spark.upper()}, {len(songs)} songs, orders {first} to {last}, "
          f'left out {dict(Counter(left_out.values()))}')
    if dry:
        print('first songs:', *list(songs)[:10], '| last songs:', *list(songs)[-5:])
    with_range(first, last, spark)  # refuse now, not after hours of downloading
    if dry:
        return
    with (STATE / 'catalog-list/active-songs.jsonl').open('a') as f:
        for row in order_rows():
            if left_out.get(row['mapId']) == ACTIVE and row['order'] <= last:
                f.write(json.dumps(dict(order=row['order'], mapId=row['mapId'])) + '\n')
    state['last_order'] = last
    state['batch'] = dict(step='download', spark=spark, name=f'{first}-{last}', range=[first, last], songs=songs, lists=[],
                          exceptions={i: why for i, why in left_out.items() if why != ACTIVE})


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
        batch['exceptions'] |= dict(re.findall(r'^EXCEPTION (\S+) (.*)$', text, re.M))
        batch['step'] = 'digest'
        return
    if batch.pop('started', False) and 'Result=timeout' not in status:  # timeout is the planned stop at 11:05 PM ET
        limited = re.search('HTTP Error (429|503)', text)
        if limited:
            raise Stop(f'BeatSaver answered {limited[1]}; the download is stopped')
        error, retries = (text.strip().splitlines() or ['no log'])[-1], batch.pop('retries', 0)
        if 'timed out' not in error or retries == 3:
            raise Stop(f'the download on Spark {spark.upper()} failed: {error}')
        batch['retries'] = retries + 1
        print(f'the download failed: {error}. Retry {retries + 1} of 3')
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
    if not rows:
        raise Stop(f"no song of batch {batch['name']} has a usable ZIP")
    batch.update(step='queue', digests=str(folder / f"digests-{batch['name']}.jsonl"),
                 left_out=str(folder / f"exceptions-{batch['name']}.json"),
                 sha256=hashlib.sha256(text.encode()).hexdigest())
    print(f"digest file ready: {len(rows)} songs, {len(batch['exceptions'])} exceptions")


def added(batch):
    """Songs of this batch that earlier parts already gave to the Spark."""
    return {i for name in batch['lists'] for i in json.loads((HERE / name).read_text())}


def queue(state, batch):
    command = config().get('handoff')
    if not command:
        raise Stop(f"the queue hand-off is not configured; {batch['digests']} is ready for it")
    run = local(*command, batch['digests'], batch['sha256'], batch['left_out'], stdout=subprocess.PIPE)
    if run.returncode == 75:
        raise Wait('the queue hand-off is put off by a memory guard')
    if run.returncode:
        raise Stop(f'the queue hand-off failed with exit {run.returncode}')
    digests = read_rows(batch['digests'])
    path = STATE / f"catalog-queue/verified/catalog-verified-{digests[0]['order']}-{digests[-1]['order']}.jsonl"
    data = path.read_bytes() if path.exists() else b''
    verified = [json.loads(line)['mapId'] for line in data.splitlines()]
    new = set(verified) - added(batch)
    printed = re.findall(r'^[0-9a-f]{64}\b', run.stdout, re.M)
    if (new or printed) and printed[-1:] != [hashlib.sha256(data).hexdigest()]:
        raise Stop(f'{path} is missing or does not have the SHA-256 that the queue hand-off printed')
    done = path.with_suffix('.done')
    batch['more'] = not done.exists()
    if batch['more'] and re.search(r'^finished ', run.stdout, re.M):
        raise Stop(f'the queue hand-off finished, but there is no {done}')
    if not batch['more']:
        refused = {r['mapId']: r['reason'] for r in json.loads(done.read_text())['refused']}
        if sorted([*verified, *refused]) != sorted(r['mapId'] for r in digests):
            raise Stop(f'the queue hand-off finished with {len(verified)} verified and {len(refused)} refused songs, '
                       f'which are not the {len(digests)} songs of {batch["digests"]}')
        batch['exceptions'] |= {i: f'refused: {reason}' for i, reason in refused.items()}
        print(f'queue jobs finished, refused {dict(Counter(refused.values()))}')
    if new:
        batch.update(step='list', verified=str(path))
    elif batch['more']:
        raise Wait('the queue hand-off has no new verified songs')
    else:
        batch['step'] = 'done'


def make_list(state, batch):
    spark, songs = batch['spark'], batch['songs']
    rows = read_rows(batch['verified'])
    ids = [r['mapId'] for r in rows]
    if len(set(ids)) != len(ids) or any(r['status'] != 'verified' for r in rows):
        raise Stop('the verified file has a song twice, or a song that is not verified')
    if ids != [i for i in songs if i in set(ids)] or any(r['order'] != songs[r['mapId']] for r in rows):
        raise Stop('the verified file does not match the songs and orders of this batch')
    before = added(batch)
    rows = [r for r in rows if r['mapId'] not in before]
    ids = [r['mapId'] for r in rows]
    if before and rows[0]['order'] < max(songs[i] for i in before):
        raise Stop(f"song {ids[0]} (order {rows[0]['order']}) was verified after later songs went to the Spark")
    saved = {r['mapId']: r for r in read_rows(batch['digests'])}
    bad = [r['mapId'] for r in rows
           if any(r[k] != saved.get(r['mapId'], {}).get(k) for k in ('version', 'sha256', 'intermediateKey'))]
    if bad:
        raise Stop(f'{len(bad)} verified songs do not match the digest file, first {bad[0]}')
    used = {i for other in 'ac' for i in probe(other)['used']} & set(ids)
    if used:
        raise Stop(f'{len(used)} songs of this batch are already in a phase, first {min(used)}')
    batch['orders'] = [rows[0]['order'], rows[-1]['order']]
    with open(Path(os.environ['XDG_RUNTIME_DIR'], 'aerobeat-relaunch.lock'), 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        local('git', 'pull', '-q', '--ff-only', check=True)
        entries = with_range(*batch['range'], spark)
        if 'list' not in batch:
            numbers = [int(p.name.split('-')[1]) for p in HERE.glob('catalog-[0-9]*-[ac].json')]
            batch['list'] = f'catalog-{max(numbers, default=0) + 1}-{spark}.json'
            save(state)
        name = batch['list']
        (HERE / name).write_text(json.dumps(ids))
        (HERE / 'catalog-spark.json').write_text(
            '[\n ' + ',\n '.join(json.dumps(e, ensure_ascii=False) for e in entries) + '\n]\n')
        files = name, 'catalog-spark.json'
        local('git', 'add', *files, check=True)
        if local('git', 'diff', '--quiet', 'HEAD', '--', *files).returncode:
            local('git', 'commit', '-qm', f"Catalog songs {batch['name']} for Spark {spark.upper()}", '--', *files, check=True)
        if local('git', 'push', '-q').returncode:  # as in extend-phase.sh
            if local('git', 'pull', '-q', '--rebase').returncode:
                local('git', 'rebase', '--abort')
                raise Stop(f'the push of {name} failed. Push it by hand, then resume')
            local('git', 'push', '-q', check=True)
    batch['step'] = 'extend'
    print(f"{name} pushed with {len(ids)} songs{', more to come' if batch['more'] else ''}")


def wait_for_reader(batch, songs):
    """Hard rule: the installed upload reader must know every song before the Spark gets it."""
    path = STATE / 'catalog-list/reader-installed.json'
    installed = json.loads(path.read_text()) if path.exists() else {}
    file = PROJECT / (installed.get('installed_rows_file') or '')
    known = {r['mapId'] for r in read_rows(file)} if file.is_file() else set()
    own = [r[:2] for r in installed.get('spark_ranges', []) if r[2] == batch['spark']]
    if songs <= known and all(any(first <= batch['songs'][i] <= last for first, last in ranges)
           for ranges in (installed.get('ranges', []), own) for i in songs):
        return
    text = (f"Backend3 must install the upload reader for orders {batch['orders'][0]} to {batch['orders'][1]} "
            f"({len(songs)} songs). Spark {batch['spark'].upper()} gets {batch['list']} after that")
    log = STATE / 'next-batch.alert'
    if not log.exists() or text not in log.read_text():
        alert(text)
    raise Wait(f"the upload reader is not installed for orders {batch['orders'][0]} to {batch['orders'][1]}")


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
    extended(batch)


def extended(batch):
    print(f"Spark {batch['spark'].upper()} extended with {batch['list']}")
    batch['lists'].append(batch.pop('list'))
    batch.pop('old', None)
    batch['step'] = 'queue' if batch['more'] else 'done'


def extend(state, batch):
    spark, name = batch['spark'], batch['list']
    p, active = probe(spark), watcher_active(spark)
    songs = set(json.loads((HERE / name).read_text()))
    used, held = set(p['used']), set(json.loads((HERE / 'stock-holds.json').read_text()))
    look = f'Spark {spark.upper()}: the extension did not finish. Follow the header of extend-phase.sh, then resume'
    if songs & used:  # an earlier run did not get to the end, or a person launched the list by hand
        if songs - used - held:
            raise Stop(f'only some songs of {name} are in a phase on Spark {spark.upper()}')
        if active:
            return extended(batch)
        if 'old' in batch and p['newest_pid']:
            return finish(batch, p['newest'], p['newest_pid'])
        raise Stop(look)
    if 'old' in batch and not active:
        raise Stop(look)
    wait_for_reader(batch, songs)
    # extend-phase.sh can take 35 minutes, so the 1:30 to 2:45 AM ET quiet time starts at 12:50 AM here.
    if '0050' <= now().strftime('%H%M') < '0245':
        raise Wait('no extension from 12:50 to 2:45 AM ET')
    if p['left'] < 3:  # extend-phase.sh needs songs left after the current one
        raise Stop(f'the list on Spark {spark.upper()} has run out, or nearly. Launch {name} by hand')
    if p['stop'] or not p['alive'] or not active:
        raise Wait(f'Spark {spark.upper()} is paused or between phases')
    if not watcher_active(spark, ['chain']):
        raise Wait(f'Spark {spark.upper()} is waiting for a converter switch')
    pin, tree = (STATE / f'watch-{spark}.pins').read_text().split()
    batch['old'] = watch(spark)[0]
    save(state)
    local('systemctl', '--user', 'stop', f'aero-chain-{spark}', check=True)
    phase, pid, _ = watch(spark)
    new = f'p{int(phase[1:]) + 1}'
    # Without keepalive a lost connection can hang for hours. These stand in front of the real ssh and scp, for this
    # call only. git uses the same ssh.
    with tempfile.TemporaryDirectory() as tools:
        for tool in 'ssh', 'scp':
            Path(tools, tool).write_text(f'#!/bin/sh\nexec {shutil.which(tool)} -o ServerAliveInterval=30 "$@"\n')
            Path(tools, tool).chmod(0o755)
        run = local('bash', str(HERE / 'extend-phase.sh'), spark, phase, pid, pin, tree, name, stdout=subprocess.PIPE,
                    env=os.environ | {'PATH': f"{tools}:{os.environ['PATH']}"})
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
    # With the refused songs. Not earlier, because the queue hand-off reads this file.
    write(batch['left_out'], json.dumps(batch['exceptions'], indent=1) + '\n')
    del state['batch']
    save(state)
    print(f"batch {batch['name']} finished")


def main(args):
    path = STATE / 'next-batch.json'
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
    if args not in ([], ['resume'], ['health']):
        print(__doc__)
        return 2
    name = 'next-batch-health' if args == ['health'] else 'next-batch'
    alerts.clear()
    with open(STATE / f'{name}.lock', 'w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print('another run is active')
            return 0
        crashed = STATE / f'{name}.crashed'  # so that a crash on every run alerts once
        try:
            code = {'': run, 'resume': resume, 'health': run_health}[''.join(args)](STATE / f'{name}.json')
        except Exception as e:
            text = f"{name} crashed: {e if isinstance(e, Stop) else f'{type(e).__name__}: {e}'}"
            if crashed.exists() and crashed.read_text() == text:
                print('still', text)
                return 1
            alert(text)
            crashed.write_text(text)
            return 3
        crashed.unlink(missing_ok=True)
        return code


def load(path):
    try:
        return json.loads(path.read_text())
    except (FileNotFoundError, ValueError) as e:
        raise Stop(f'the state file {path} is missing or broken: {e}. See the top of next_batch.py')


def run_health(path):
    try:
        state = load(path) if path.exists() else {}
    except Stop as e:  # it only holds what was already alerted, so start again
        alert(f'{e}. Started again with an empty one')
        state = {}
    health(state)
    save(state, path.name)
    return 3 if alerts else 1 if state['told'] else 0


def resume(path):
    state = load(path)
    state.pop('stopped', None)
    save(state)
    print('the next run carries on')
    return 0


def run(path):
    state = load(path)
    if 'stopped' in state:
        print('stopped:', state['stopped'])
    else:
        try:
            work(state)
        except Wait as e:
            print('waiting:', e)
        except Exception as e:
            text = str(e) if isinstance(e, Stop) else f'{type(e).__name__}: {e}'
            state['stopped'] = alert(f'next batch stopped: {text}')
    # Not in "health": during an extension the watcher is off on purpose. Needs no connection to the Spark.
    batch = state.get('batch', {})
    off = 'old' in batch and not watcher_active(batch['spark'])
    tell(state, 'watcher', off and f"Spark {batch['spark'].upper()} watcher is OFF since the extension of "
                                   f"{batch['old']}. Follow the header of extend-phase.sh")
    save(state)
    return 3 if alerts else 1 if 'stopped' in state else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
