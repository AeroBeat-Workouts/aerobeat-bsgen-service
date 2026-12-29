"""Add a prepared list to the end of a prepared, unlaunched phase, or to its front.

python3 append-list.py <continuous-64> <new phase> <holds.json> <list.json>
A list file named front-... goes to the front, in its own order. Use that only for a few priority songs.
Run after next-suffix.py and before launch. It changes only the new phase's two list files.
With "check" as the phase, it only checks the list and changes nothing. Do that before stopping a phase.
The current songs keep their order, so approved reruns stay first (after a front-... list). New songs follow in the list's own order.
Later phases inherit the longer list through next-suffix.py.
"""
import json
import re
import sys
from pathlib import Path


def check(root, ids):
    if not ids or len(set(ids)) != len(ids) or not all(re.fullmatch('[0-9a-f]{1,16}', i) for i in ids):
        raise ValueError('bad list')
    # Refuse rather than skip: any overlap means the list is stale and must be rebuilt.
    used = {json.loads(line)['mapId'] for name in ('eligible.jsonl', 'pilot-0.jsonl')
            for path in root.glob(f'p*/{name}') for line in path.read_text().splitlines()}
    used |= {path.name[:-6] for path in root.glob('p*/*/*.ready')}
    if used & set(ids):
        raise ValueError(f'{len(used & set(ids))} songs already used here')


def append(root, new, holds, ids, front=False):
    root = Path(root)
    check(root, ids)
    held = [i for i in ids if i in holds]
    if new == 'check':
        return dict(checked=len(ids), held=held)
    new = root / new
    if any((new / name).exists() for name in ('supervise.pid', 'supervise.log', 'pilot-0.jsonl', 'spool')):
        raise ValueError('new phase already launched')
    rows = [json.loads(line) for line in (new / 'eligible.jsonl').read_text().splitlines()]
    assigned = json.loads((new / 'assigned.json').read_text())
    if [row['mapId'] for row in rows] != assigned['mapIds']:
        raise ValueError('assignment mismatch')
    more = [{'mapId': i, 'status': 'active'} for i in ids if i not in holds]
    rows = more + rows if front else rows + more
    (new / 'eligible.jsonl').write_text(''.join(json.dumps(row) + '\n' for row in rows))
    (new / 'assigned.json').write_text(
        json.dumps({'spark': assigned['spark'], 'mapIds': [row['mapId'] for row in rows]}) + '\n')
    return dict(phase=new.name, added=len(more), front=front, held=held, rows=len(rows))


if __name__ == '__main__':
    root, new, *files = sys.argv[1:]
    holds, ids = (json.loads(Path(name).read_text()) for name in files)
    print(json.dumps(append(root, new, set(holds), ids, Path(files[1]).name.startswith('front-'))))
