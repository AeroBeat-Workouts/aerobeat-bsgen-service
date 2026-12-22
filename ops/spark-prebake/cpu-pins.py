"""Project frozen public CPU candidates into read-only pins, not a write assignment."""
import json
from pathlib import Path
import re
import sqlite3
import sys


def project(db, ledger):
    pins = {}
    for song, version, digest in db.execute("""
        SELECT id, source_hash, base_sha FROM song
        WHERE source='catalog' AND state='ready' AND analysis='analyzed'
    """):
        base = ledger['variantsPending'].get(song, {})
        if (ledger['statuses'].get(song) != 'ready' or base.get('bsgenVersion') != '1.5.3'
                or base.get('packageSha256') != digest or not re.fullmatch('[0-9a-f]{1,16}', song)
                or not re.fullmatch('[0-9a-f]{40}', version or '')
                or not re.fullmatch('[0-9a-f]{64}', digest or '')
                or not re.fullmatch('[0-9a-f]{64}', base.get('chartKey') or '')):
            continue
        pins[song] = dict(provider='beatsaver', mapId=song, sourceVersionHash=version,
                          chartKey=base['chartKey'], packageSha256=digest, checkOnly=True)
    return pins


def partition(plan, pins):
    seen = set(plan['held'])
    inspect = set(plan['checkOnly'])
    for phase in plan['phases']:
        for host, songs in phase['shards'].items():
            for song in songs:
                if song in seen:
                    raise ValueError('Repeated or held assignment')
                seen.add(song)
                if phase['kind'] != 'cpu':
                    continue
                pin = None if song in inspect else pins.get(song)
                yield dict(tier=phase['tier'], spark=host, mapId=song, pin=pin)


if __name__ == '__main__':
    database, ledger_path, manifest = map(Path, sys.argv[1:])
    db = sqlite3.connect(database.resolve().as_uri() + '?mode=ro', uri=True)
    rows = partition(json.loads(manifest.read_text()), project(db, json.loads(ledger_path.read_text())))
    for row in rows:
        print(json.dumps(row))
