"""Exercise the swap script only against temporary catalog and script copies."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().with_name('swap-main.sh')


def row(n, mid, seconds=90, ledger='missing'):
    return dict(order=n, mapId=mid, votes=3, ledger=ledger, seconds=seconds)


def emit(path, rows):
    data = ''.join(json.dumps(r) + '\n' for r in rows).encode()
    path.write_bytes(data)
    return hashlib.sha256(data).hexdigest()


class SwapTest(unittest.TestCase):
    def setUp(self):
        self.home = Path(self.enterContext(tempfile.TemporaryDirectory()))
        root = self.home / '.dsh/projects/aerobeat'
        self.live = root / '.e5-recovery/queue-range'
        self.repo = root / '.e5-song-service/ops/catalog-queue'
        self.catalog = self.home / '.local/state/aerobeat/catalog-list'
        for d in (self.live / 'next-main', self.live / 'work/1-1', self.repo,
                  self.repo.parent / 'spark-prebake', self.catalog):
            d.mkdir(parents=True)
        (self.repo.parent / 'spark-prebake/catalog-spark.json').write_text('[{"first":1,"last":1}]')
        self.main = self.catalog / 'main.jsonl'
        self.old = emit(self.main, [row(1, 'a'), row(2, 'b')])
        for d in (self.repo, self.live):
            for name in ('queue-range.sh', 'extension.sh'):
                (d / name).write_text(f'# main.jsonl.lock\n# {self.old} "$l/main.jsonl"\n# $r.seconds>=10 and\n')
        # Suppress only the remote pull, never run against a real checkout.
        (self.home / 'git').write_text('#!/bin/sh\ntest "$*" = "pull -q --rebase"\n')
        (self.home / 'git').chmod(0o700)

    def swap(self, rows, removed, error=None):
        proposal = self.catalog / 'proposal'
        sha = emit(proposal, rows)
        summary = self.catalog / 'summary'
        before = len(self.main.read_bytes().splitlines())
        summary.write_text(json.dumps(dict(songs_before=before, songs_after=len(rows), removed=removed)))
        result = subprocess.run(['bash', SCRIPT, proposal, sha, '1', summary], capture_output=True,
                                text=True, env=dict(HOME=str(self.home), PATH=f'{self.home}:/usr/bin:/bin'))
        if error:
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(error, result.stdout + result.stderr)
            self.assertEqual(hashlib.sha256(self.main.read_bytes()).hexdigest(), self.old)
            return
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(self.main.read_bytes(), proposal.read_bytes())
        for name in ('queue-range.sh', 'extension.sh'):
            self.assertEqual((self.repo / name).read_bytes(), (self.live / name).read_bytes())
            self.assertIn(sha, (self.live / name).read_text())

    def test_catalog_claim_without_work_dirs(self):
        (self.live / 'work/1-1').rmdir()
        self.swap([row(1, 'a'), row(2, 'd')], ['b'])

    def test_mixed_refresh(self):
        self.swap([row(1, 'a'), row(2, 'c', 60), row(3, 'd')], ['b', 'f'])

    def test_removal_only(self):
        self.swap([row(1, 'a')], ['b'])
        self.swap([row(1, 'a'), row(2, 'd', 1, 'active')], [])
        self.assertIn('seconds>=1 and', (self.live / 'extension.sh').read_text())

    def test_rejections(self):
        self.swap([row(1, 'a')], [], 'unlisted removals')
        self.swap([row(1, 'a')], 'b', 'invalid removed list')
        self.swap([row(1, 'b')], ['a'], 'already claimed')
        self.swap([row(1, 'a'), row(2, 'c', 0)], ['b'], 'below 1')
        self.swap([row(1, 'a'), row(2, 'c', 90, 'unknown')], ['b'], 'bad ledger')
