import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import claims
import idle


class Scheduling(unittest.TestCase):
    def test_only_assigned_claim(self):
        for host, claim_id in claims.ASSIGNED.items():
            own = dict(claim_id=claim_id, owner_state='reachable')
            foreign = dict(claim_id='other', owner_state='reachable', gpu=False)
            for rows in [[], [foreign], [own, foreign], [dict(own, owner_state='unknown')]]:
                self.assertFalse(claims.allowed(dict(machine=host, claims=rows)))
            self.assertTrue(claims.allowed(dict(machine=host, claims=[own])))

    def test_approved_b_sharing_only(self):
        own = dict(claim_id=claims.ASSIGNED['spark-b'], owner_state='reachable')
        shared = dict(claim_id=claims.DEEPSEEK_B, owner_state='reachable')
        for rows in ([own, shared], [shared, own]):
            self.assertTrue(claims.allowed(dict(machine='spark-b', claims=rows)))
        for rows in ([shared], [own, own], [own, shared, own],
                     [own, dict(shared, owner_state='unknown')]):
            self.assertFalse(claims.allowed(dict(machine='spark-b', claims=rows)))
        blender = dict(claim_id='c829358244bf431aa576abb374a5ab9b', owner_state='reachable')
        self.assertFalse(claims.allowed(dict(machine='spark-c', claims=[blender])))

    def test_lock_and_lost_registry(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(idle, 'ROOT', Path(temp)):
            self.assertFalse(idle.permitted())
            marker = Path(temp, 'claim-ok')
            marker.touch()
            self.assertTrue(idle.permitted())
            lock = Path(temp, 'busy')
            lock.touch()
            self.assertFalse(idle.permitted())
            lock.unlink()
            os.utime(marker, (0, 0))
            self.assertFalse(idle.permitted())

    def test_gpu_outside_catalog(self):
        with patch.object(idle.subprocess, 'check_output', return_value='123456789\n'):
            self.assertEqual(idle.foreign_load(), 'foreign GPU')
