"""Request pacing for the single active he4qe score batch."""
import json
import os
from pathlib import Path
import time
import urllib.error
import urllib.request

# A CLI retry could hide the refusal that should stop this batch.
os.environ['AWS_MAX_ATTEMPTS'] = '1'
_next = 0.0


def excluded_maps():
    daily = set(Path('/tmp/sv949-bulk/daily-ids.txt').read_text().split())
    schedule = Path(__file__).resolve().parents[3] / '.paired-014-recordings-service/ops/potd/coverage.json'
    playlists = json.loads(schedule.read_text())['playlists']
    if not daily or not playlists:
        raise ValueError('empty Daily list')
    daily.update(mid for playlist in playlists for mid in playlist['mapIds'])
    return daily | set('19496 24550 27b73 8f8f563e 262f 1ddf2 453 11d08 56631'.split())


def pace():
    global _next
    time.sleep(max(0, _next - time.monotonic()))
    _next = time.monotonic() + 1


def read_package(url, die):
    pace()
    try:
        with urllib.request.urlopen(url, timeout=60) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        if error.code in (429, 503):
            die('live GET refused', error.code)
        raise
