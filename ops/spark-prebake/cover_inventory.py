"""Local inventory of versioned BeatSaver KTX2 covers, including private 128s."""

import base64
import hashlib
import json
from pathlib import Path
import re


_KEY = re.compile(r'playlist-covers/([a-f0-9]+)-([a-f0-9]{40})\.(128|256|512)\.ktx2')
_WRITER = re.compile(rb'KTXwriter\0ktx create v?(\d+\.\d+\.\d+)')


def _textures(directory):
    # Staging can include retries and unuploaded files. Only use metadata by digest.
    for path in directory.glob('*/*.ktx2'):
        with path.open('rb') as stream:
            header = stream.read(4096)
            writer = _WRITER.search(header)
            digest = hashlib.sha256(header)
            while chunk := stream.read(65536):
                digest.update(chunk)
            yield digest.hexdigest(), (stream.tell(), writer[1].decode() if writer else None)


def covers(directory):
    """Yield map ID, source hash, pixels, key, SHA-256 hex, bytes, receipt time, KTX version."""
    directory = Path(directory)
    receipts = {}
    with (directory / 'new-only.jsonl').open(encoding='utf-8') as stream:
        for line in stream:
            record = json.loads(line)
            key = record['Key']
            if not _KEY.fullmatch(key):
                continue
            digest = base64.b64decode(record['ChecksumSHA256'], validate=True)
            if len(digest) != 32:
                raise ValueError('Invalid cover SHA-256 length')
            receipts[key] = digest.hex(), record.get('time')

    # The sorted snapshot includes the pilots. Enrich them rather than emitting twice.
    textures = dict(_textures(directory))
    previous = None
    with (directory / 'postpilot.tsv').open(encoding='utf-8') as stream:
        for line in stream:
            key, size, _etag = line.rstrip('\n').split('\t')
            match = _KEY.fullmatch(key)
            if not match or key == previous:
                continue
            previous = key
            digest, created = receipts.pop(key, (None, None))
            _, version = textures.get(digest, (None, None))
            yield match[1], match[2], int(match[3]), key, digest, int(size), created, version

    for key, (digest, created) in receipts.items():
        match = _KEY.fullmatch(key)
        size, version = textures.get(digest, (None, None))
        yield match[1], match[2], int(match[3]), key, digest, size, created, version
