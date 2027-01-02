"""python3 -B test-gpu-ready.py rendered-reader.py popular-gpu.jsonl next-a.json next-c.json"""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


DIAGNOSTIC_ONLY = ('19496', '24550', '27b73')


def check(root, reader, spark, ids, rows, reject=False, held=False):
    with TemporaryDirectory(dir=root) as phase:
        cwd = Path(phase)
        (cwd / 'stage-batch').write_text(spark + '\n')
        (cwd / 'assigned.json').write_text(json.dumps(dict(spark=spark, mapIds=ids)))
        expected = []
        with (cwd / 'pilot-0.jsonl').open('w') as pilot:
            for key in ids:
                print(json.dumps(dict(mapId=key, status='staged')), file=pilot)
                ready = cwd / 'spool' / (key + '.ready')
                ready.mkdir(parents=True)
                pin = dict(mapId=key, id='fixture-' + key, status='eligible')
                body = json.dumps(dict(pin=pin))
                digest = hashlib.sha256(body.encode()).hexdigest()
                (ready / 'manifest').write_text(digest + '\n' + body)
                if key in {'1ddf2', '3a6c8', '37526', '36be1', '44544', '4dcd4', '2aa9c', '2972c', '3f635', '29cae', '42b85', '42a1d', '30d94', '4da55', '4b093', 'ce0f', '1cfb3', '3b02e', 'c189', '3d119'}:
                    continue
                if key in DIAGNOSTIC_ONLY:
                    continue
                expected.append((str(rows[key]['rank']), spark, key,
                                 dict(spark=spark, manifest=digest, pin=pin)))
        result = subprocess.run([sys.executable, '-B', '-', spark], cwd=cwd,
                                input=reader, text=True, capture_output=True)
        if held:
            # A catalog song on a Spark that does not own its order is skipped with a clear line, not fatal.
            if result.returncode or result.stdout or f'{ids[0]} held: catalog order' not in result.stderr:
                raise AssertionError(('held', spark, ids, result))
            print('held', spark, ids[0])
            return
        if reject:
            if not result.returncode or result.stdout or not result.stderr.rstrip().endswith(f'KeyError: {ids[0]!r}'):
                raise AssertionError((spark, ids, result))
            print('rejected', spark, ids[0])
            return
        if result.returncode or result.stderr:
            raise AssertionError((spark, ids, result.stderr))
        actual = [(rank, host, key, json.loads(payload)) for rank, host, key, payload in
                  (line.split(maxsplit=3) for line in result.stdout.splitlines())]
        if actual != expected:
            raise AssertionError((actual, expected))
        print('verified rank, producer, manifest and pin', spark, [(r, k) for r, _, k, _ in actual])


if __name__ == '__main__':
    rendered, popular, a, c, *verified = map(Path, sys.argv[1:])
    reader = rendered.read_text()
    spark_map = json.loads(next(l for l in reader.splitlines() if l.startswith('catalog_spark='))[len('catalog_spark='):])
    # Pin the expected ownership independently of the rendered map (review follow-up).
    assert [r for r in spark_map if r[0] <= 8501 <= r[1]] == [[8501, 11002, 'a']], spark_map
    def owner(order):
        return next((sp for lo, hi, sp in spark_map if lo <= order <= hi), 'a' if order % 2 else 'c')
    lists = {'a': json.loads(a.read_text()), 'c': json.loads(c.read_text())}
    listed = set(lists['a'] + lists['c'])
    with TemporaryDirectory() as root:
        frozen = Path(root) / 'popular-gpu.jsonl'
        frozen.write_bytes(popular.read_bytes())
        with frozen.open() as source:
            rows = {r['mapId']: r for r in map(json.loads, source) if r['tier'] == 'popular'}
        for batch in verified:
            sample = {'a': [], 'c': []}
            with batch.open() as source:
                for job in map(json.loads, source):
                    key = job['mapId']
                    assert key not in rows and key not in listed
                    assert job['spark'] == ('a' if job['order'] % 2 else 'c')  # queue label stays parity
                    host = owner(job['order'])
                    o = job['order']
                    rows[key] = dict(rank=(o - 950000) if o >= 950001 else 23539 + o, spark=host)
                    sample[host].append(key)
            for host, ids in sample.items():
                if ids:
                    check(root, reader, host, ids, rows)
                    for other in {'a', 'c', 'd'} - {host}:
                        check(root, reader, other, ids[:1], rows, held=True)
            # Mapped ranges: an even order inside an A-only range must be accepted on A.
            evens = [k for k in sample['a'] if rows[k]['rank'] % 2 == 1 and owner(rows[k]['rank'] - 23539) == 'a' and (rows[k]['rank'] - 23539) % 2 == 0]
            if evens:
                check(root, reader, 'a', evens[:5], rows)
                print('mapped range: even orders accepted on A', len(evens))
        # Avoid unrelated special-case replay and hold rules.
        skip = {'7232', '349b3', '262f', '560f', '6e83', '1ddf2', *DIAGNOSTIC_ONLY}
        skip.update({'3a6c8', '37526', '36be1', '44544', '4dcd4', '2aa9c', '2972c', '3f635', '29cae', '42b85', '42a1d', '30d94', '4da55', '4b093', 'ce0f', '1cfb3', '3b02e', 'c189', '3d119'})
        check(root, reader, 'a', ['1ddf2', '3a6c8', '44544', '4dcd4', '2aa9c', '2972c', '29cae', '42b85', '42a1d', '30d94', '4da55', '4b093', next(k for k in lists['a'] if k not in skip)], rows)
        check(root, reader, 'c', ['37526', '36be1', '3f635', 'ce0f', '1cfb3', '3b02e', 'c189', '3d119', next(k for k in lists['c'] if k not in skip)], rows)
        with frozen.open('a') as target:
            for rank in (23539, 23540):
                key = f'feed{rank}'
                assert key not in rows
                rows[key] = dict(mapId=key, rank=rank, tier='popular', spark='a')
                print(json.dumps(rows[key]), file=target)
                skip.add(key)
        check(root, reader, 'a', ['feed23539', 'feed23540'], rows)
        pool = [k for k in rows if k not in skip and re.fullmatch('[a-f0-9]{1,16}', k)]
        foreign = next(k for k in pool if rows[k]['spark'] in ('b', 'd') and k not in listed)
        for spark in 'acd':
            ids = [k for k in pool if rows[k]['spark'] == spark][:3]
            if len(ids) != 3:
                raise ValueError(f'missing native samples for {spark}')
            if spark in lists:
                wrong = 'c' if spark == 'a' else 'a'
                for origin in 'bd':
                    sample = [k for k in lists[spark] if k not in skip and rows[k]['spark'] == origin][:3]
                    # The frozen split sends all D rows to A. The swapped-host
                    # check for D -> A above exercises rejection on C.
                    if origin == 'd' and spark == 'c' and not sample:
                        continue
                    if len(sample) != 3:
                        raise ValueError(f'missing samples for {origin} -> {spark}')
                    ids.extend(sample)
                    check(root, reader, wrong, sample[:1], rows, reject=True)
                check(root, reader, spark, [foreign], rows, reject=True)
            check(root, reader, spark, [*DIAGNOSTIC_ONLY, *ids], rows)
