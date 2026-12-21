"""Read the frozen popular ranking and scheduled ledger; emit one private staging manifest."""
import json
import sqlite3
import sys
from pathlib import Path


def manifest(db, ledger, offset, count):
    if offset < 0 or not 1 <= count <= 1000:
        raise ValueError('Invalid batch range')
    # Keep this ordering stable. Later validation failures occupy their original
    # slots; removing them here would shift every subsequent batch boundary.
    rows = db.execute("""
        SELECT id, base_sha FROM song
        WHERE priority='popular' AND analysis='analyzed' AND popularity_rank<=23539
          AND id NOT IN ('860','32b4b','66e6','567','238a','56fc')
        ORDER BY popularity_rank LIMIT ? OFFSET ?
    """, (count, offset))
    jobs = []
    for song, sha in rows:
        parent = ledger['variantsPending'][song]
        if (ledger['statuses'][song] != 'ready' or parent['packageSha256'] != sha
                or parent['bsgenVersion'] != '1.5.3'):
            raise ValueError(f'Parent changed: {song}')
        targets = [dict(profile=p, mode=m, lane=l, knees=bool(k)) for p, m, l, k in db.execute(
            "SELECT profile,mode,lane,knees FROM variants WHERE id=? AND status='pending' AND target_heuristic='1.2.8'", (song,))]
        if len(targets) != 18:
            raise ValueError(f'Unexpected selector inventory: {song}')
        jobs.append(dict(mapId=song, chartKey=parent['chartKey'], packageSha256=sha, targets=targets))
    if len(jobs) != count:
        raise ValueError('Incomplete batch')
    return jobs


if __name__ == '__main__':
    database, inventory, start, size = sys.argv[1:]
    conn = sqlite3.connect(Path(database).resolve().as_uri() + '?mode=ro', uri=True)
    with open(inventory) as source:
        json.dump(manifest(conn, json.load(source), int(start), int(size)), sys.stdout)
