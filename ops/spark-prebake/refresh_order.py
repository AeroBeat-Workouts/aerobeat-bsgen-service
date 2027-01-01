#!/usr/bin/env python3
"""Pico: propose a new song order with maps published or updated on BeatSaver since a stored date.

  python3 -B refresh_order.py

Reads from ~/.local/state/aerobeat:
  catalog-list/refresh-since.txt  the stored date, for example 2026-12-26T00:00:00Z
  next-batch.json                 last_order: songs up to here are used and keep their place
  catalog-list/main.jsonl, short-under-60s.jsonl and used-now.txt
Writes three new files in catalog-list and changes none of the old ones:
  main-<time>.jsonl, short-under-60s-<time>.jsonl and refresh-<time>.json (the summary).

To use a proposal: check that last_order in next-batch.json still equals "kept_through" in the summary, otherwise
run this again. Keep a copy of main.jsonl and short-under-60s.jsonl, then put the two new files in their place, and put
"next_since" from the summary in refresh-since.txt. Do this between batches, together with Backend3: queue-range.sh and
extension.sh contain the SHA-256 of main.jsonl, and refuse every batch until it is changed there too.
Votes change only for maps that BeatSaver lists as updated. Other songs keep their old vote count.
Songs of 20 seconds or more go in main, by votes. Shorter ones are held in short-under-60s.jsonl, which keeps its old name
(bb75, January 1, 2027; songs of 10 to 19 seconds wait for a generator fix, and Derrick may still add the shorter ones). The 50 test songs of short-sample-50.json are held there too, because
they already have queue jobs and are converted: they are published on their own.
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime

import next_batch as nb

API = 'https://api.beatsaver.com/maps/latest'
SHORTEST = 20  # seconds


def get(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'AeroBeat-Catalog/1.0'})
    return json.load(urllib.request.urlopen(request, timeout=60))


def changed(since):
    """Every map updated after the date, newest first, at most one request a second."""
    when = datetime.fromisoformat
    maps, before = {}, None
    while True:
        query = dict(sort='UPDATED', automapper='true', pageSize=100) | ({'before': before} if before else {})
        docs = get(f'{API}?{urllib.parse.urlencode(query)}')['docs']
        for d in docs:
            if when(d['updatedAt']) > when(since):
                maps.setdefault(d['id'].lower(), d)
        if not docs or when(docs[-1]['updatedAt']) <= when(since):
            return maps
        # Repeat the oldest time of a full page, so maps that share it are not lost (as in inventory.mjs).
        oldest = docs[-1]['updatedAt']
        cursor = oldest if len(docs) < 100 else next((d['updatedAt'] for d in reversed(docs) if d['updatedAt'] != oldest), None)
        if not cursor or (before and when(cursor) >= when(before)):
            raise nb.Stop(f'BeatSaver pages do not move past {oldest}')
        before = cursor
        time.sleep(1)


def eligible(d):
    """The same rule as inventory.mjs."""
    return (not d.get('deletedAt') and not d.get('nsfw') and 1 <= (d['metadata'].get('duration') or 0) <= 480
            and any(v['state'] == 'Published' for v in d['versions']))


def merge(main, short, maps, done, last, hold=frozenset()):
    """Songs up to order `last` stay exactly as they are. The rest is sorted by votes again.
    A later song that is already converted keeps its old votes, so it keeps its place among the others."""
    kept = [r for r in main if r['order'] <= last]
    done = done | {r['mapId'] for r in kept}
    rest = {r['mapId']: r for r in main[len(kept):] + short}
    new, updated, removed, already = [], [], [], []
    for i, d in maps.items():
        if i in done:
            already.append(i)
        elif eligible(d):
            (updated if i in rest else new).append(i)
            rest[i] = dict(mapId=i, votes=d['stats']['upvotes'] - d['stats']['downvotes'],
                           ledger=rest.get(i, {}).get('ledger', 'missing'), seconds=d['metadata']['duration'])
        elif rest.pop(i, None):
            removed.append(i)
    rows = sorted(rest.values(), key=lambda r: (-r['votes'], int(r['mapId'], 16)))
    number = lambda part, start: [{'order': n} | {k: r[k] for k in ('mapId', 'votes', 'ledger', 'seconds')}
                                  for n, r in enumerate(part, start)]
    held = lambda r: r['seconds'] < SHORTEST or r['mapId'] in hold
    return (kept + number([r for r in rows if not held(r)], last + 1),
            number([r for r in rows if held(r)], 1),
            dict(new=len(new), updated=len(updated), removed=removed, updated_but_already_used=already))


def main():
    folder = nb.STATE / 'catalog-list'
    since = (folder / 'refresh-since.txt').read_text().strip()
    last = json.loads((nb.STATE / 'next-batch.json').read_text())['last_order']
    try:
        done = nb.live_maps() | set((folder / 'used-now.txt').read_text().split())
        maps = changed(since)
    except (OSError, nb.Stop) as e:  # includes HTTP 429 and 503
        print(f'stopped: {e}. Nothing was written')
        return 1
    old = nb.order_rows()
    old_short = nb.read_rows(folder / 'short-under-60s.jsonl')
    hold = set(json.loads((folder / 'short-sample-50.json').read_text()))
    rows, short, counts = merge(old, old_short, maps, done, last, hold)
    latest = max((d['updatedAt'] for d in maps.values()), key=datetime.fromisoformat, default=since)
    summary = dict(since=since, next_since=latest, kept_through=last, songs_before=len(old), songs_after=len(rows),
                   short_before=len(old_short), short_after=len(short)) | counts
    stamp = f'{nb.now():%Y%m%d-%H%M%S}'
    for name, part in ((f'main-{stamp}.jsonl', rows), (f'short-under-60s-{stamp}.jsonl', short)):
        with (folder / name).open('x') as f:
            f.writelines(json.dumps(r) + '\n' for r in part)
    with (folder / f'refresh-{stamp}.json').open('x') as f:
        json.dump(summary, f, indent=1)
    print(f'proposal main-{stamp}.jsonl:', json.dumps(summary | {k: len(v) for k, v in counts.items() if isinstance(v, list)}))
    return 0


if __name__ == '__main__':
    sys.exit(main())
