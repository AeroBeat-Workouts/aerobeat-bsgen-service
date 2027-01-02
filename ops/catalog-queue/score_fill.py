"""Repair missed D score writes inside the alternating runner's existing park."""
import json
from pathlib import Path
import re
import subprocess
import time
from datetime import datetime
from zoneinfo import ZoneInfo

from score_requests import pace, read_package

STANDING = Path('../standing55')
DONE = Path('score-fill.done-batches')
REMOTE = '~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/upload-f17ce7a/gpu-1933b98'
NEVER = set('19496 24550 27b73 8f8f563e 262f 1ddf2 453 11d08 56631'.split())
ET = ZoneInfo('America/New_York')


def pending(log, done):
    # Only batches from the approved repair window, not the entire upload history.
    if not done:
        raise ValueError('missing repair history')
    seen = set(done)
    for batch in re.findall(r'BATCH-DONE (gpu\d+) archived=[1-9]\d* recon=0$', log, re.M):
        if batch >= done[0] and batch not in seen:
            seen.add(batch)
            yield batch


def stop(*reason):
    raise SystemExit(' '.join(map(str, reason)))


def guard():
    now = datetime.now(ET)
    if not 545 <= now.hour * 100 + now.minute < 2320 or any(
            Path(name).exists() for name in ('score-fill.stop', 'os-alt.stop')):
        print('Deferred remaining score repairs', flush=True)
        raise SystemExit(0)
    if not all((STANDING / name).exists() for name in ('c-hold', 'sv949.pause', 'sv949.pause.parked')):
        stop('D not held and parked')


def present(key):
    pace()
    guard()
    result = subprocess.run(['aws', '--profile', 'aerobeat', '--region', 'us-east-1',
                             's3api', 'head-object', '--bucket', 'aerobeat-charts-843645575621',
                             '--key', key, '--output', 'json'], text=True, capture_output=True, timeout=60)
    if result.returncode:
        if '(404) when calling the HeadObject operation' in result.stderr:
            return False
        stop('HEAD failed', result.stderr[:200])
    if json.loads(result.stdout)['ContentLength'] <= 0:
        stop('empty score', key)
    return True


def repair(rows, excluded):
    filled = 0
    for mid, key in rows:
        if not re.fullmatch('[0-9a-f]{1,16}', mid) or not re.fullmatch(r'song-scores/v1/[0-9a-f]{64}\.json\.gz', key):
            stop('invalid score row')
        if mid in excluded:
            print('excluded', mid, flush=True)
            continue
        if present(key):
            continue
        guard()
        read_package(f'https://api.aerobeat-workouts.com/v1/maps/beatsaver/{mid}/package?difficulty=4', stop)
        time.sleep(2)
        if not present(key):
            stop('score still missing', mid, key)
        filled += 1
        print('verified repair', mid, flush=True)
    return filled


def main():
    guard()
    daily = set(Path('/tmp/sv949-bulk/daily-ids.txt').read_text().split())
    schedule = Path('../../.paired-014-recordings-service/ops/potd/coverage.json')
    playlists = json.loads(schedule.read_text())['playlists']
    if not daily or not playlists:
        stop('empty Daily list')
    daily.update(mid for playlist in playlists for mid in playlist['mapIds'])
    log = (STANDING / 'idle-c-batches.log').read_text()
    total = 0
    for batch in pending(log, DONE.read_text().splitlines()):
        guard()
        command = f'''jq -c 'select(.status=="score-failure") | [.mapId,.key]' {REMOTE}/{batch}.log'''
        out = subprocess.check_output(['ssh', '-n', '-o', 'ConnectTimeout=10', 'dgx-spark-d', command],
                                      text=True, timeout=60)
        rows = [json.loads(line) for line in out.splitlines()]
        if total + len(rows) > 100:
            if not total:
                stop('oversized batch', batch)
            break
        total += len(rows)
        filled = repair(rows, NEVER | daily)
        with DONE.open('a') as file:
            print(batch, file=file)
        print(datetime.now(ET).strftime('%I:%M:%S %p'), batch, 'failures=', len(rows), 'filled=', filled, flush=True)


if __name__ == '__main__':
    main()
