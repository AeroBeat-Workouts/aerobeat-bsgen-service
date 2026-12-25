"""Merge a prepared list into a prepared, unlaunched phase, in popularity order.

python3 append-list.py <continuous-64> <new phase> <holds.json> <next-list.json> <popular-order.json>
Run after next-suffix.py and before launch. It changes only the new phase's two list files.
Later phases inherit the longer list through next-suffix.py.
"""
import json
import re
import sys
from pathlib import Path


def append(root, new, holds, ids, order):
    root = Path(root)
    new = root / new
    if any((new / name).exists() for name in ('supervise.pid', 'supervise.log', 'pilot-0.jsonl', 'spool')):
        raise ValueError('new phase already launched')
    if not ids or len(set(ids)) != len(ids) or not all(re.fullmatch('[0-9a-f]{1,16}', i) for i in ids):
        raise ValueError('bad list')
    rows = [json.loads(line) for line in (new / 'eligible.jsonl').read_text().splitlines()]
    assigned = json.loads((new / 'assigned.json').read_text())
    if [row['mapId'] for row in rows] != assigned['mapIds']:
        raise ValueError('assignment mismatch')
    # Refuse rather than skip: any overlap means the list is stale and must be rebuilt.
    used = {json.loads(line)['mapId'] for name in ('eligible.jsonl', 'pilot-0.jsonl')
            for path in root.glob(f'p*/{name}') for line in path.read_text().splitlines()}
    used |= {path.name[:-6] for path in root.glob('p*/*/*.ready')}
    if used & set(ids):
        raise ValueError(f'{len(used & set(ids))} songs already used here')
    more = [{'mapId': i, 'status': 'active'} for i in ids if i not in holds]
    place = {i: n for n, i in enumerate(order)}
    rows = sorted(rows + more, key=lambda row: place[row['mapId']])  # an unranked song stops here
    (new / 'eligible.jsonl').write_text(''.join(json.dumps(row) + '\n' for row in rows))
    (new / 'assigned.json').write_text(
        json.dumps({'spark': assigned['spark'], 'mapIds': [row['mapId'] for row in rows]}) + '\n')
    return dict(phase=new.name, added=len(more), rows=len(rows))


if __name__ == '__main__':
    root, new, *files = sys.argv[1:]
    holds, ids, order = (json.loads(Path(name).read_text()) for name in files)
    print(json.dumps(append(root, new, set(holds), ids, order)))
