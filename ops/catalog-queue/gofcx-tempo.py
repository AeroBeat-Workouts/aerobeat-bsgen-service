"""Read D archive base charts only. Count each map once by its largest difficulty."""
import gzip
import hashlib
import json
from collections import Counter
from pathlib import Path


def count(folder):
    digest, body = (folder / 'manifest').read_bytes().split(b'\n', 1)
    if hashlib.sha256(body).hexdigest() != digest.decode():
        raise ValueError('manifest')
    data = json.loads(body)
    if data['pin']['mapId'] != folder.stem:
        raise ValueError('map')
    key = data['baseBlobKey']
    if not key.startswith('converted/') or not key.endswith('.json.gz'):
        raise ValueError('base key')
    (index, obj), = [(i, item) for i, item in enumerate(data['objects']) if item['key'] == key]
    raw = (folder / f'{index}.bin').read_bytes()
    if hashlib.sha256(raw).hexdigest() != obj['sha256']:
        raise ValueError('package')
    packages = json.loads(gzip.decompress(raw))['packages']
    counts = []
    for item in packages:
        segments = item['package']['song']['timing']['tempoSegments']
        if not isinstance(segments, list):
            raise ValueError('tempoSegments')
        counts.append(len(segments))
    return max(counts)


def main():
    folders = sorted(Path('archive').glob('*.ready'))
    if not folders:
        raise SystemExit('no archived maps')
    gaps = Counter()
    covered = over96 = over2048 = 0
    for folder in folders:
        try:
            peak = count(folder)
        except (ValueError, OSError, KeyError, TypeError, EOFError) as error:
            gaps[type(error).__name__] += 1
            continue
        covered += 1
        over96 += peak > 96
        over2048 += peak > 2048
    print(json.dumps(dict(listed=len(folders), covered=covered, over96=over96,
                          over2048=over2048, gaps=gaps)))


if __name__ == '__main__':
    main()
