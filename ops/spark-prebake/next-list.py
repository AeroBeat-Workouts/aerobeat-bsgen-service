"""Split the unused Spark B and D shares of the frozen popular list between A and C.

python3 next-list.py <popular-gpu.jsonl> <ledger.json> <holds.json> <used.txt> <out-dir>
used.txt holds every map ID already tried, staged or assigned on A, C or D.
Keeps only songs the ledger calls active: queued, nothing published, no takedown.
Writes next-a.json and next-c.json in popularity order, alternating songs.
"""
import json
import sys
from pathlib import Path


def split(rows, statuses, skip):
    ranks = [row['rank'] for row in rows]
    if ranks != sorted(set(ranks)) or len({row['mapId'] for row in rows}) != len(rows):
        raise ValueError('frozen list is not in unique popularity order')
    ids = [row['mapId'] for row in rows if row['spark'] in 'bd' and row['mapId'] not in skip
           and statuses.get(row['mapId']) == 'active']
    return ids[::2], ids[1::2]


if __name__ == '__main__':
    popular, ledger, holds, used, out = map(Path, sys.argv[1:])
    skip = set(json.loads(holds.read_text())) | set(used.read_text().split())
    rows = [json.loads(line) for line in popular.read_text().splitlines()]
    for name, ids in zip('ac', split(rows, json.loads(ledger.read_text())['statuses'], skip)):
        (out / f'next-{name}.json').write_text(json.dumps(ids) + '\n')
        print(name, len(ids), ids[:3])
