import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

from coverage import populate


class CoverageTest(unittest.TestCase):
    def test_spark_overlay(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        base = dict(chartKey='parent', packageSha256='base', bsgenVersion='1.5.3')
        ledger = dict(asOf='frozen', variantHeuristicVersion='1.2.8', unresolvedBases=[],
                      statuses={'a': 'ready'}, variantsPending={'a': base})

        def stage(mode, lane='off', sha='base', bsgen='1.5.3'):
            selection = dict(profile='selected-v1', mode=mode, lane=lane, knees=False)
            chart = f'{mode}-{lane}'
            blob = f'converted/{chart}/same.json.gz'
            record = dict(provider='beatsaver', mapId='a', baseChartKey='parent', basePackageSha256=sha,
                          chartKey=chart, selectedMusicalProfile=selection, packageBlobKey=blob,
                          packageSha256='same', variantHeuristicVersion='1.2.8', bsgenVersion=bsgen)
            path = root / 'data' / 'a' / sha / f'1.2.8-{chart}-0.json'
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(dict(status='staged', host='spark', path=str(path)+'.gz', record=record)))
            return dict(status='serving', mapId='a', chartKey=chart, key=blob, sha256='same', bytes=30, at='now')

        def project():
            db = sqlite3.connect(':memory:')
            self.addCleanup(db.close)
            populate(db, ledger, ['a'], [], [], [], spark_root=root)
            return db

        live = stage('flow')
        upload = dict(stage('boxing'), status='uploaded')
        stage('mixed')
        self.assertEqual(project().execute('SELECT DISTINCT status FROM spark_coverage').fetchall(), [('staged',)])
        changed = stage('flow', '90')
        entries = [live, live, upload, upload, stage('boxing', '90', sha='old'),
                   stage('mixed', '90', bsgen='old'), changed, dict(changed, sha256='new'),
                   dict(stage('flow', '360'), key='other'), dict(stage('boxing', '360'), mapId='b')]
        (root / 'served.jsonl').write_text(''.join(json.dumps(e)+'\n' for e in entries))
        db = project()
        self.assertEqual(db.execute('SELECT status,count(*),sum(size_bytes) FROM spark_coverage '
                                    'GROUP BY status ORDER BY status').fetchall(),
                         [('hosted', 1, 30), ('staged', 5, None)])
        self.assertEqual(db.execute("SELECT chart_key FROM spark_coverage WHERE status='hosted'").fetchone(),
                         ('flow-off',))
        self.assertEqual(db.execute("SELECT count(*) FROM variants WHERE status='pending'").fetchone(), (18,))
        ledger['variantHeuristicVersion'] = 'next'
        self.assertEqual(project().execute('SELECT count(*) FROM spark_coverage').fetchone(), (0,))

    def test_snapshot(self):
        profile = dict(profile='selected-v1', mode='mixed', lane='90', knees=True)
        ledger = dict(asOf='snapshot', variantHeuristicVersion='1.2.8', unresolvedBases=['c'],
                      statuses=dict(a='ready', b='ready', c='ready', d='takedown', e='active'),
                      variantsPending={'a': dict(chartKey='key', packageSha256='base', bsgenVersion='1.5.3',
                                                 remaining=[profile])})
        playlist = dict(id='daily-1', songs=[dict(provider='beatsaver', mapId='a')])
        base = dict(provider='beatsaver', mapId='a', packageSha256='base', chartKey='key', sourceVersionHash='hash')
        old = dict(base, packageSha256='old', selectedMusicalProfile=profile, basePackageSha256='base',
                   variantHeuristicVersion='1.2.5', bsgenVersion='1.5.3')
        upload = dict(opaqueId='private', state='ready', analysis='analyzed', bsgenVersion='1.5.3', packageSha256='raw')
        selected = dict(old, provider='create', mapId='private', basePackageSha256='raw', variantHeuristicVersion='1.2.8')
        objects = [('a', 'other', 128, 'wrong', None, 12, None, None), ('a', 'hash', 256, 'right', None, 35, None, None)]
        db = sqlite3.connect(':memory:')
        populate(db, ledger, ['a', 'c'], [playlist], [base, old, selected], objects, [upload])
        def one(query):
            return db.execute(query).fetchone()
        self.assertEqual(one('SELECT count(*) FROM variants'), (90,))
        self.assertEqual(one('SELECT count(*) FROM covers'), (15,))
        self.assertEqual(one("SELECT remaining FROM remaining_by_priority WHERE priority='daily'"), (1,))
        self.assertEqual(one("SELECT count(*) FROM variants WHERE id='b' AND status='ledger-only'"), (18,))
        self.assertEqual(one("SELECT count(*) FROM variants WHERE status='unconfirmed-base'"), (36,))
        self.assertEqual(one("SELECT comparison FROM version_gaps WHERE id='a'"), ('other heuristic',))
        self.assertEqual(one("SELECT count(*) FROM variants WHERE source='create' AND status='recorded'"), (1,))
        self.assertEqual(one("SELECT count(*),min(object_key) FROM covers WHERE status='listed'"), (1, 'right'))
        db.close()


if __name__ == '__main__':
    unittest.main()
