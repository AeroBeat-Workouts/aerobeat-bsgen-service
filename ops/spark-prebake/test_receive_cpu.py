import io
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from receive_cpu import receive


class Receiver(unittest.TestCase):
    def test_combined_quota_and_partial_copy(self):
        with TemporaryDirectory() as d:
            inbox = Path(d) / 'inbox'
            subprocess.run(['node', '--input-type=module', '-e', '''
                import {writeReady} from './cpu-spool.mjs';
                for(const mapId of ['a','b']) await writeReady(process.argv[1],
                  {pin:{mapId},records:[],previous:[],objects:[{key:'a',body:Buffer.alloc(256),args:[]}]},
                  {maxBytes:4096,maxSongs:2});''', d], check=True)
            def stream(song):
                return io.BytesIO(subprocess.check_output(['tar','cf','-','0.bin','manifest'],cwd=Path(d)/(song+'.ready')))
            with self.assertRaises(subprocess.CalledProcessError):
                receive(Path(d) / 'new', 'a', stream('a'), new_family=True)
            self.assertFalse((Path(d) / 'new/a.ready').exists())
            receive(inbox, 'a', stream('a'))
            size = sum(p.stat().st_size for p in (inbox/'a.ready').iterdir())
            with self.assertRaisesRegex(ValueError, 'byte quota'):
                receive(inbox, 'b', stream('b'), max_bytes=2*size-1)
            self.assertEqual((inbox/'b.tmp/0.bin').stat().st_size, 256)
            self.assertFalse((inbox/'b.ready').exists())
            with self.assertRaisesRegex(ValueError, 'song quota'):
                receive(inbox, 'c', stream('b'), max_songs=2)
            with self.assertRaisesRegex(ValueError, 'byte quota'):
                receive(inbox, 'c', stream('b'), max_bytes=2*size)
