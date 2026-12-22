"""Offline plan only: python3 priority_manifest.py coverage.sqlite daily.json --today YYYY-MM-DD

Daily JSON maps ISO dates to lists of BeatSaver map IDs. Optional --holds takes a
JSON array of additional IDs. Drain each phase across ALL shards before the next;
read the original order by interleaving a,b,c,d. No queue or live status checks.
"""
import argparse
from contextlib import closing
from datetime import date
import json
from pathlib import Path
import re
import sqlite3
import sys


EXCLUDED = {'860', '56fc', '32b4b', '2b4e6'}
PILOT = {'6765', '4af05', '35d03', '3ec67', '33941', '23c80', '3921c'}


def map_id(value):
    if not isinstance(value, str) or not re.fullmatch('[0-9a-fA-F]+', value):
        raise ValueError('Expected a BeatSaver map ID')
    return value.lower()


def manifest(db, daily, today, holds=()):
    # Current and upcoming dates first, then previous dates newest first.
    dates = {}
    for day, ids in daily.items():
        delta = (date.fromisoformat(day) - today).days
        if not isinstance(ids, list):
            raise ValueError('Expected a list of Daily map IDs per date')
        for value in ids:
            song = map_id(value)
            dates[song] = min(dates.get(song, (2, 0)), (delta < 0, abs(delta)))

    excluded = EXCLUDED | PILOT | {map_id(i) for i in holds}
    phases = {(tier, kind): [] for tier in ('daily', 'popular', 'rest')
              for kind in ('cpu', 'gpu')}
    held = {}
    check_only = []
    seen = set()
    (target,), = db.execute('SELECT target_bsgen FROM snapshot')
    for value, priority, rank, state, analysis, bsgen in db.execute('''
            SELECT id, priority, popularity_rank, state, analysis, bsgen
            FROM song WHERE source='catalog' '''):
        song = map_id(value)
        if song in seen:
            raise ValueError(f'Conflicting catalog rows: {song}')
        seen.add(song)
        if song in excluded:
            held[song] = 'pilot' if song in PILOT else 'excluded'
            continue
        if state == 'ready' and analysis == 'unresolved' and (song in dates or priority == 'daily'):
            # The frozen ledger lacks metadata even for some hosted POTD bases.
            # Inspect in date order; never generate from this row alone.
            check_only.append(song)
            kind = 'cpu'
        elif state == 'ready' and analysis == 'analyzed' and bsgen in (None, target):
            # Completed ledger entries may lack a pending base record. Check
            # those on CPU too; missing metadata never justifies another GPU pass.
            kind = 'cpu'
        elif state in ('active', 'missing', 'queued') and analysis == 'unconfirmed':
            kind = 'gpu'
        else:
            held[song] = 'needs-reconciliation'
            continue
        if song in dates or priority == 'daily':
            tier, order = 'daily', dates.get(song, (2, 0))
        elif rank is not None and 1 <= rank <= 23539:
            tier, order = 'popular', rank
        else:
            tier, order = 'rest', 0
        phases[tier, kind].append((order, song))

    for song in dates.keys() - seen:
        held[song] = 'not-in-catalog'
    result = []
    for (tier, kind), rows in phases.items():
        ids = [song for _, song in sorted(rows)]
        shards = {key: ids[index::4] for index, key in enumerate('abcd')}
        result.append(dict(tier=tier, kind=kind, shards=shards))
    return dict(today=today.isoformat(), phases=result, checkOnly=sorted(check_only), held=dict(sorted(held.items())))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database', type=Path)
    parser.add_argument('daily', type=Path)
    parser.add_argument('--today', required=True, type=date.fromisoformat)
    parser.add_argument('--holds', type=Path)
    args = parser.parse_args()
    holds = json.loads(Path(__file__).with_name('ranked-holds.json').read_text())
    if args.holds:
        extra = json.loads(args.holds.read_text())
        if not isinstance(extra, list):
            parser.error('--holds must contain a JSON array')
        holds.extend(extra)
    uri = args.database.resolve().as_uri() + '?mode=ro'
    with closing(sqlite3.connect(uri, uri=True)) as db:
        json.dump(manifest(db, json.loads(args.daily.read_text()), args.today, holds), sys.stdout)


if __name__ == '__main__':
    main()
