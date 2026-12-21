import sqlite3
import unittest

from coverage import populate


class CoverageTest(unittest.TestCase):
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
