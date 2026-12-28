"""Create the next stock GPU phase from the rows its drained predecessor never started.

python3 next-suffix.py <continuous-64> <old phase> <new phase> <holds.json>
Prepares files only. It never launches, and it never changes the old phase.
"""
import json
import shutil
import sys
import time
from pathlib import Path

RUNTIME = shutil.ignore_patterns(
    'STOP', 'first-ok', 'supervise.pid', 'supervise.log', 'pilot-*.jsonl', 'spool', 'archive', 'scratch-*',
    'window.json', 'assigned.json', 'eligible.jsonl', '__pycache__')


def remaining(rows, seen, holds):
    ids = [row['mapId'] for row in rows]
    if len(set(ids)) != len(ids) or ids[:len(seen)] != seen:
        raise ValueError('processed rows are not the start of the old assignment')
    return [row for row in rows[len(seen):] if row['mapId'] not in holds]


def prepare(root, old, new, holds):
    old, new = Path(root, old), Path(root, new)
    assigned = json.loads((old / 'assigned.json').read_text())
    rows = [json.loads(line) for line in (old / 'eligible.jsonl').read_text().splitlines()]
    if [row['mapId'] for row in rows] != assigned['mapIds']:
        raise ValueError('old assignment mismatch')
    if json.loads((old / 'supervise.log').read_text().splitlines()[-1]).get('event') != 'done':
        raise ValueError('old phase has not finished')
    seen = [json.loads(line)['mapId'] for line in (old / 'pilot-0.jsonl').read_text().splitlines()]
    left = remaining(rows, seen, holds)
    if not left:
        raise ValueError('nothing left')
    shutil.copytree(old, new, ignore=RUNTIME)  # refuses an existing phase
    (new / 'eligible.jsonl').write_text(''.join(json.dumps(row) + '\n' for row in left))
    (new / 'assigned.json').write_text(
        json.dumps({'spark': assigned['spark'], 'mapIds': [row['mapId'] for row in left]}) + '\n')
    start = int(time.time())
    (new / 'window.json').write_text(
        json.dumps({'spark': assigned['spark'], 'start': start, 'intake': start + 82800}, separators=(',', ':')) + '\n')
    return dict(phase=new.name, seen=len(seen), held=len(rows) - len(seen) - len(left), rows=len(left), first=left[0]['mapId'])


if __name__ == '__main__':
    print(json.dumps(prepare(*sys.argv[1:4], set(json.loads(Path(sys.argv[4]).read_text())))))
