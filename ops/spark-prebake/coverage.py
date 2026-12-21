"""Build a private, read-only planning projection of the scheduled Spark ledger."""
import argparse
import itertools
import json
import os
from pathlib import Path
import sqlite3
import tempfile

from cover_inventory import covers

PROFILES = tuple(itertools.product(('flow', 'boxing', 'mixed'), ('off', '90', '360'), (0, 1)))


def key(p):
    k = (p['mode'], p['lane'], int(p['knees']))
    if p['profile'] != 'selected-v1' or k not in PROFILES:
        raise ValueError('unknown selection')
    return k


def import_spark(db, root, pending):
    data = root / 'data'
    if not data.is_dir():
        raise ValueError('expected Spark receipt root containing data/')
    for path in data.glob('*/*/1.2.8-*.json'):
        receipt = json.loads(path.read_text())
        if receipt['status'] != 'staged':
            continue
        r = receipt['record']
        i = r['mapId']
        base = pending.get(i)
        if r['provider'] != 'beatsaver' or not base or base['chartKey'] != r['baseChartKey']:
            continue
        mode, lane, knees = key(r['selectedMusicalProfile'])
        if (path.parent.name != r['basePackageSha256'] or path.parent.parent.name != i or
                path.name != f'1.2.8-{mode}-{lane}-{knees}.json' or r.get('variantHeuristicVersion') != '1.2.8'):
            continue
        db.execute('INSERT INTO spark_stage VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', (
            i, mode, lane, knees, r['basePackageSha256'], r.get('bsgenVersion'), r['variantHeuristicVersion'],
            r['chartKey'], r['packageBlobKey'], r['packageSha256'], receipt['host'], receipt['path']))
    log = root / 'served.jsonl'
    if log.exists():
        # The last confirmed pointer wins. Upload retries never change it.
        with log.open() as stream:
            for entry in map(json.loads, stream):
                if entry['status'] == 'serving':
                    db.execute('INSERT OR REPLACE INTO spark_serving VALUES(?,?,?,?,?,?)', (
                        entry['chartKey'], entry['mapId'], entry['key'], entry['sha256'], entry['bytes'], entry['at']))


def populate(db, ledger, popular, playlists, charts, objects, uploads=(), target='1.5.3', spark_root=None):
    db.executescript(Path(__file__).with_name('coverage.sql').read_text())
    db.execute('INSERT INTO snapshot VALUES(?,?,?)', (ledger['asOf'], ledger['variantHeuristicVersion'], target))
    db.executemany('INSERT INTO selector VALUES(?,?,?)', PROFILES)
    ranks = {i: n for n, i in enumerate(dict.fromkeys(popular), 1)}
    daily, curated = set(), set()
    for p in playlists:
        group = daily if p['id'].startswith('daily-') else curated
        group.update(s['mapId'].lower() for s in p['songs'] if s['provider'] == 'beatsaver')
    unresolved = set(ledger['unresolvedBases'])
    pending = ledger['variantsPending']
    for i, state in ledger['statuses'].items():
        if state == 'takedown':
            continue
        priority = 'daily' if i in daily else 'curated' if i in curated else 'popular' if i in ranks else 'rest'
        base = pending.get(i, {})
        analysis = 'unresolved' if i in unresolved else 'analyzed' if state == 'ready' else 'unconfirmed'
        db.execute('INSERT INTO song VALUES(?,?,?,?,?,?,?,?,?,?,?)', (
            i, 'catalog', None, priority, ranks.get(i), state, analysis, base.get('bsgenVersion'),
            base.get('packageSha256'), base.get('createdAt'), '1.0.0' if analysis == 'analyzed' else None))
        if analysis == 'analyzed':
            # A pending entry with no remaining field needs all 18. Completed bases disappear.
            missing = set(map(key, base['remaining'])) if 'remaining' in base else set(PROFILES) if base else set()
            db.executemany('INSERT INTO current_selection VALUES(?,?,?,?,NULL)',
                           ((i, *k) for k in PROFILES if k not in missing))
    if spark_root is not None:
        import_spark(db, spark_root, pending)
    for u in uploads:
        db.execute('INSERT INTO song VALUES(?,?,?,?,?,?,?,?,?,?,?)', (
            'create:' + u['opaqueId'], 'create', u.get('sourceVersionHash'), 'create', None,
            u['state'], u['analysis'], u.get('bsgenVersion'), u.get('packageSha256'),
            u.get('createdAt'), u.get('musicalAnalysisVersion')))
    for r in charts:
        i = r['mapId'].lower()
        if r['provider'] == 'beatsaver':
            if ledger['statuses'].get(i) in (None, 'takedown'):
                continue
        elif r['provider'] == 'create':
            i = 'create:' + r['mapId']
        else:
            continue
        h = r.get('sourceVersionHash') or None
        p = r.get('selectedMusicalProfile') or r.get('recipe', {}).get('musicalVariants')
        if not p:
            base = pending.get(i, {})
            if base and base['chartKey'] == r['chartKey'] and base['packageSha256'] == r['packageSha256']:
                db.execute('UPDATE song SET source_hash=? WHERE id=?', (h, i))
            continue
        k = key(p)
        db.execute('INSERT OR IGNORE INTO observed VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', (
            i, *k, r.get('basePackageSha256'), r['packageSha256'], r.get('createdAt'), r.get('bsgenVersion'),
            r.get('variantHeuristicVersion'), p['profile'], r.get('converterVersion'), r.get('modeVersion'),
            r.get('laneVersion'), r.get('kneesVersion'), h))
    # Bind only a unique compatible package on the exact base. Never infer an older heuristic from dates.
    db.execute('''UPDATE current_selection AS c SET package_sha=(
        SELECT CASE WHEN count(*)=1 THEN min(o.package_sha) END FROM observed o
        JOIN song s ON s.id=o.id AND s.base_sha=o.base_sha CROSS JOIN snapshot t
        WHERE (o.id,o.mode,o.lane,o.knees)=(c.id,c.mode,c.lane,c.knees)
        AND (o.heuristic IS NULL OR o.heuristic=t.heuristic) AND (o.bsgen IS NULL OR o.bsgen=s.bsgen))''')
    db.execute('''INSERT INTO current_selection SELECT o.id,o.mode,o.lane,o.knees,min(o.package_sha)
        FROM observed o JOIN song s ON s.id=o.id AND s.base_sha=o.base_sha AND s.bsgen=o.bsgen
        CROSS JOIN snapshot t WHERE s.source='create' AND s.analysis='analyzed' AND o.heuristic=t.heuristic
        GROUP BY o.id,o.mode,o.lane,o.knees HAVING count(*)=1''')
    db.executemany('INSERT INTO cover_object VALUES(?,?,?,?,?,?,?,?)', objects)
    # Keep cover-only hashes distinct from chart metadata. Use one unambiguous observed version.
    db.execute('''UPDATE song AS s SET source_hash=(SELECT min(source_hash) FROM cover_object o
        WHERE o.id=s.id HAVING count(DISTINCT source_hash)=1) WHERE source_hash IS NULL
        AND id IN (SELECT id FROM cover_object)''')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('inventory', 'playlists', 'charts', 'covers', 'output'):
        parser.add_argument(name, type=Path)
    parser.add_argument('--uploads', type=Path)
    parser.add_argument('--spark-root', type=Path,
                        help='offline directory with data/ and optional served.jsonl; use a separate output from the frozen manifest snapshot')
    parser.add_argument('--target-bsgen', default='1.5.3')
    args = parser.parse_args()
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=args.output.parent) as work:
        path = Path(work) / 'coverage.sqlite'
        db = sqlite3.connect(path)
        try:
            db.execute('PRAGMA cache_size=-8192')
            with db, args.charts.open() as stream:
                populate(db, json.loads((args.inventory / 'ledger.json').read_text()),
                         (args.inventory / 'backfill-ids.txt').read_text().split(),
                         json.loads(args.playlists.read_text())['playlists'], map(json.loads, stream),
                         covers(args.covers), json.loads(args.uploads.read_text()) if args.uploads else (),
                         args.target_bsgen, args.spark_root)
        finally:
            db.close()
        os.replace(path, args.output)


if __name__ == '__main__':
    main()
