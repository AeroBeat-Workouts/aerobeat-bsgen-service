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


def receive(root, song, stream, max_bytes=MAX_BYTES, max_songs=MAX_SONGS):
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
            if not member.isfile() or not re.fullmatch(r'manifest|(?:[0-9]|1[0-9]|2[01])\.bin', member.name):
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
                    "import {verifyTransfer} from './cpu-spool.mjs'; await verifyTransfer(...process.argv.slice(1))",
                    str(tmp), song], check=True)
    tmp.rename(ready)


if __name__ == '__main__':
    if subprocess.check_output(['tailscale', 'ip', '-4'], text=True).strip() != '100.106.162.35':
        raise SystemExit('Only Spark D receives uploads')
    os.umask(0o077)
    with open('/tmp/aerobeat-cpu-upload.lock', 'a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        receive(Path('inbox'), sys.argv[1], sys.stdin.buffer)
