import subprocess
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import score_fill as fill


class RepairTest(unittest.TestCase):
    def test_restart(self):
        log = '\n'.join(f'BATCH-DONE gpu{n} archived=98 recon=0' for n in range(10, 17))
        log += '\nBATCH-DONE gpu17 archived=1 recon=1\nBATCH-DONE gpu18 archived=0 recon=0'
        self.assertEqual(list(fill.pending(log, ['gpu11', 'gpu15'])),
                         ['gpu12', 'gpu13', 'gpu14', 'gpu16'])

    def setUp(self):
        self.row = ['123', 'song-scores/v1/' + 'a' * 64 + '.json.gz']
        self.head = self.enterContext(patch('subprocess.run'))
        self.get = self.enterContext(patch('urllib.request.urlopen'))
        self.enterContext(patch.object(fill, 'guard'))
        self.enterContext(patch('time.sleep'))
        self.missing = subprocess.CompletedProcess([], 1, '', '(404) when calling the HeadObject operation')

    def test_head_errors_never_start_repair(self):
        for code in (403, 429, 503):
            self.head.return_value = subprocess.CompletedProcess([], 1, '', f'error ({code})')
            with self.assertRaises(SystemExit):
                fill.repair([self.row], set())
        self.get.assert_not_called()

    def test_refusal_stops_before_next_row(self):
        self.head.return_value = self.missing
        for code in (429, 503):
            self.get.reset_mock()
            self.get.side_effect = HTTPError('', code, '', {}, None)
            with self.assertRaises(SystemExit):
                fill.repair([self.row, self.row], set())
            self.get.assert_called_once()

    def test_requires_nonempty_readback(self):
        self.head.side_effect = [self.missing, self.missing]
        with self.assertRaises(SystemExit):
            fill.repair([self.row], set())
        self.head.side_effect = [self.missing, subprocess.CompletedProcess([], 0, '{"ContentLength":12}', '')]
        self.assertEqual(fill.repair([self.row], set()), 1)

    def test_protects_historical_and_superseded_dailies(self):
        schedule = '{"playlists":[{"mapIds":["155"]},{"mapIds":["1a0b9"]}]}'
        with patch('pathlib.Path.read_text', side_effect=['abc\n1a0b9', schedule]):
            self.assertTrue({'155', 'abc', '1a0b9', '56631', '11d08'} <= fill.excluded_maps())

    def test_exclusions(self):
        self.assertEqual(fill.repair([self.row], {'123'}), 0)
        self.head.assert_not_called()
        self.get.assert_not_called()
