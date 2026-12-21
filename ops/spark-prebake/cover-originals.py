"""Read exact public cover pins, retaining only normalized artwork and dimensions."""
import hashlib
import io
import json
import re
import runpy
import sys
import time
from collections import Counter
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import boto3

artwork = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'src/pipeline/bake-cover.py'))['artwork']
held = {'860', '32b4b', '66e6', '567', '238a', '56fc'}


def fetch(db, row, cache):
    song, version, digest, tier = row
    if song in held or not re.fullmatch('[a-f0-9]{1,16}', song) or not re.fullmatch('[a-f0-9]{40}', version):
        raise ValueError('Invalid public pin')
    if not re.fullmatch('[a-f0-9]{64}', digest):
        raise ValueError('Missing original archive digest')
    target = cache / f'{song}-{version}.png'
    receipt = target.with_suffix('.json')
    if receipt.exists():
        return json.loads(receipt.read_text())['status']
    key = {'mapRef': {'S': 'beatsaver#' + song}, 'sk': {'S': 'tombstone'}}
    if db.get_item(TableName='aerobeat-takedowns', Key=key, ConsistentRead=True, ProjectionExpression='mapRef').get('Item'):
        return 'takedown'
    if target.exists():
        raise ValueError('Unreconciled cached image')
    local = {'120': 'pilot.zip', '2eac6': '2eac6.zip'}.get(song)
    if local and Path(local).exists():
        data = Path(local).read_bytes()
    else:
        request = Request(f'https://r2cdn.beatsaver.com/{version}.zip', headers={'User-Agent': 'AeroBeat/1.0 (cover inventory)'})
        time.sleep(0.5)
        try:
            with urlopen(request, timeout=40) as response:
                data = response.read(100_000_001)
        except HTTPError as error:
            if error.code != 404:
                raise
            receipt.write_text(json.dumps({'status': 'missing', 'tier': tier}))
            return 'missing'
    if len(data) > 100_000_000 or hashlib.sha256(data).hexdigest() != digest:
        raise ValueError('Archive mismatch')
    image = artwork(io.BytesIO(data))
    image.save(target, format='PNG')
    status = 'square' if image.width == image.height else 'portrait' if image.width < image.height else 'landscape'
    receipt.write_text(json.dumps(dict(status=status, tier=tier, width=image.width, height=image.height)))
    return status


if __name__ == '__main__':
    rows = json.loads(Path(sys.argv[1]).read_text())
    if not 1 <= len(rows) <= 250:
        raise ValueError('Expected 1–250 pinned public covers')
    cache = Path('originals')
    cache.mkdir(mode=0o700, exist_ok=True)
    db = boto3.client('dynamodb', region_name='us-east-1')
    counts = Counter()
    for row in rows:
        mem = {line.split(':')[0]: int(line.split()[1]) for line in Path('/proc/meminfo').read_text().splitlines()}
        if mem['MemAvailable'] < mem['MemTotal'] * .11:
            raise RuntimeError('Yield for memory')
        counts[row[3], fetch(db, row, cache)] += 1
    print(counts)
