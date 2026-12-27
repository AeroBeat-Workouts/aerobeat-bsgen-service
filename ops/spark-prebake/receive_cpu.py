"""Receive one ready directory from a tar stream; never extract caller paths."""
import fcntl
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile

MAX_BYTES = 4 * 1024**3
MAX_SONGS = 256


def receive(root, song, stream, max_bytes=MAX_BYTES, max_songs=MAX_SONGS, *, new_family=False, replacement=False):
    if new_family and replacement:
        raise ValueError('Conflicting family modes')
    mode = 'replacement' if replacement else 'new' if new_family else 'cpu'
    # Full families include the base and raw ZIP. The live CPU CLI stays at 22.
    allowed = {'manifest'} | {f'{i}.bin' for i in range(22 if mode == 'cpu' else 24)}
    if not re.fullmatch('[0-9a-f]{1,16}', song):
        raise ValueError('Invalid song')
    root.mkdir(mode=0o700, exist_ok=True)
    entries = list(root.iterdir())
    if len(entries) >= max_songs:
        raise ValueError('Inbox song quota exceeded')
    remaining = max_bytes - sum(p.stat().st_size for entry in entries for p in entry.iterdir())
    tmp, ready = root / (song + '.tmp'), root / (song + '.ready')
    if ready.exists():
        raise FileExistsError(song)
    tmp.mkdir(mode=0o700)
    with tarfile.open(fileobj=stream, mode='r|') as archive:
        for member in archive:
            if not member.isfile() or member.name not in allowed:
                raise ValueError('Unexpected object')
            if not 0 <= member.size <= remaining:
                raise ValueError('Inbox byte quota exceeded')
            remaining -= member.size
            with archive.extractfile(member) as source, (tmp / member.name).open('xb') as dest:
                shutil.copyfileobj(source, dest)
                dest.flush()
                os.fsync(dest.fileno())
    # Use the same checksum and map ID checks as the uploader before exposing it.
    subprocess.run(['node', '--input-type=module', '-e',
                    """import {verifyTransfer} from './cpu-spool.mjs';
                    const [dir,id,mode] = process.argv.slice(1);
                    const family = await verifyTransfer(dir,id);
                    if (mode !== 'cpu' && (family.objects.length !== 24 || family.records.length !== 19 ||
                        family.covers?.length !== 4 || family.previous.length !== 19 ||
                        family.previous.some((row,i) => mode === 'new' ? row !== null :
                          !row || row.mapId !== id || row.chartKey !== family.records[i].chartKey)))
                      throw Error(`Incomplete ${mode} family`);""",
                    str(tmp), song, mode], check=True)
    tmp.rename(ready)


if __name__ == '__main__':
    if subprocess.check_output(['tailscale', 'ip', '-4'], text=True).strip() != '100.106.162.35':
        raise SystemExit('Only Spark D receives uploads')
    os.umask(0o077)
    with open('/tmp/aerobeat-cpu-upload.lock', 'a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        receive(Path('inbox'), sys.argv[1], sys.stdin.buffer)
