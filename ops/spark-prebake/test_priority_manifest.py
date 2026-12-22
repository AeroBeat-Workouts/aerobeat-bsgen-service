from datetime import date
from pathlib import Path
import sqlite3
import unittest

from priority_manifest import manifest


TODAY = date(2026, 12, 21)


class PriorityManifestTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.executescript(Path(__file__).with_name('coverage.sql').read_text())
        self.db.execute("INSERT INTO snapshot VALUES('frozen', '1.2.8', '1.5.3')")

    def add(self, song, rank=None, priority='rest', state='active', analysis='unconfirmed',
            bsgen=None, source='catalog'):
        self.db.execute('''INSERT INTO song(id,source,priority,popularity_rank,state,analysis,bsgen)
                           VALUES(?,?,?,?,?,?,?)''', (song, source, priority, rank, state, analysis, bsgen))

    def test_global_barriers_and_rank(self):
        self.add('a', 1, 'popular')
        self.add('b', 23539, 'curated', 'ready', 'analyzed', '1.5.3')
        self.add('c', 5, 'popular', 'ready', 'analyzed', '1.5.3')
        self.add('d', 23540, 'popular')
        self.add('e', state='ready', analysis='analyzed')
        self.add('f', 3, 'popular', 'ready', 'analyzed', '1.5.3')
        self.add('10', 4, 'popular')
        self.db.execute('PRAGMA query_only=ON')
        phases = manifest(self.db, {'2026-12-21': ['A', 'f']}, TODAY)['phases']
        self.assertEqual([(p['tier'], p['kind']) for p in phases], [
            ('daily', 'cpu'), ('daily', 'gpu'), ('popular', 'cpu'),
            ('popular', 'gpu'), ('rest', 'cpu'), ('rest', 'gpu')])
        self.assertEqual([p['shards']['a'] for p in phases], [['f'], ['a'], ['c'], ['10'], ['e'], ['d']])
        self.assertEqual(phases[2]['shards']['b'], ['b'])

    def test_nearest_daily_wins_and_shards_are_disjoint(self):
        for song in 'abcdef':
            self.add(song, priority='daily' if song == 'a' else 'rest')
        daily = {'2026-12-20': ['b', 'f'], '2026-12-25': ['c', 'D'],
                 '2026-12-22': ['d'], '2026-12-21': ['F', 'f'], '2026-12-19': ['e']}
        result = manifest(self.db, daily, TODAY)
        self.assertEqual(result['phases'][1]['shards'],
                         {'a': ['f', 'e'], 'b': ['d', 'a'], 'c': ['c'], 'd': ['b']})
        ids = [i for p in result['phases'] for shard in p['shards'].values() for i in shard]
        self.assertCountEqual(ids, list('abcdef'))

    def test_holds_and_private_exclusion(self):
        locked = '860 56fc 32b4b 2b4e6 6765 4af05 35d03 3ec67 33941 23c80 3921c ab'.split()
        for song in locked:
            self.add(song)
        self.add('create:private', source='create')
        self.add('c', state='failed')
        self.add('d', state='ready', analysis='unresolved')
        self.add('e', state='ready', analysis='analyzed', bsgen='old')
        result = manifest(self.db, {'2026-12-21': locked + ['ff']}, TODAY, ['AB'])
        self.assertEqual(set(result['held']), set(locked + ['c', 'd', 'e', 'ff']))
        self.assertEqual(result['held']['ff'], 'not-in-catalog')
        self.assertFalse(any(ids for p in result['phases'] for ids in p['shards'].values()))

    def test_unresolved_daily_inspection_precedes_later_repairs(self):
        self.add('a', state='ready', analysis='unresolved')
        self.add('b', state='ready', analysis='analyzed')
        result = manifest(self.db, {'2026-12-21': ['a'], '2026-12-22': ['b']}, TODAY)
        self.assertEqual(result['checkOnly'], ['a'])
        self.assertEqual(result['phases'][0]['shards']['a'], ['a'])
        self.assertFalse(any(result['phases'][1]['shards'].values()))

    def test_reject_malformed_daily(self):
        for daily in ({'invalid': ['a']}, {'2026-12-21': 'abc'}, {'2026-12-21': ['create:1']}):
            with self.assertRaises(ValueError):
                manifest(self.db, daily, TODAY)
