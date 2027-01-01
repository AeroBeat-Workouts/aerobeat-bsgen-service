#!/usr/bin/env python3
# 2ggmz backfill (bb75 GO 9:28 PM ET Dec 30) copy of publish-batch.py. he4qe: opt-in step 6 SCORES=GO. argv: batch number, ids file (JSON [[id,hash],...]).
# Set = clean screen.jsonl rows (first==[] and hold==[]); stage = A backfill stage; A floor 90 GiB; Daily ids refused.
# Original header: z5u1d #2419, bb75 GO 2:44 PM ET Dec 29: publish one batch (~300 charts) of staged original bundles,
# same steps as the 2:20 PM canary. Stops (non-zero) on the first failure; nothing is retried.
#  1 pick staged songs (A .meta) not yet in the live index, in id order, until >= TARGET charts
#  2 pull them from A, check bytes/sha and that every package hash matches the publish set exactly
#  3 create-only PUT (If-None-Match *) with SHA-256 checksum, <= 1/s; read back length+checksum
#  4 back up the live index to S3 (create-only) and locally, then swap it with If-Match <etag>, old rows unchanged
#  5 wait 35 s, live-GET every non-Easy chart: 200, beatsaver, no fallback, same packageHash and level
# argv: batch number, set file (default z5u1d/publish-set-1.jsonl). TARGET env (default 300).
import json, os, sys, time, hashlib, base64, subprocess, tempfile, urllib.request, urllib.error
R = os.path.expanduser('~/.dsh/projects/aerobeat/.e5-recovery'); O = R + '/originals-publish'
n = int(sys.argv[1]); W = R + '/ubkg8-rescreen'; setfs = [W + '/screen.jsonl']  # ubkg8: converter 415faeb re-screen (bb75 GO 11:47 AM ET Jan 1); ONLY = {p[0] for p in json.load(open(sys.argv[2]))}
DAILY = set(open('/tmp/sv949-bulk/daily-ids.txt').read().split())
target = int(os.environ.get('TARGET', '300'))
B = 'aerobeat-charts-843645575621'; P = 'beatsaver-original/4e37959e4ead'; STAGE = 'aerobeat-originals-stage-ubkg8-20270101'
AWS = ['aws', '--profile', 'aerobeat', '--output', 'json']
NEVER = {'19496', '24550', '27b73', '453', '262f', '1ddf2', '11d08', '8f8f563e'}
LEVEL = {'Easy': 1, 'Normal': 2, 'Hard': 3, 'Expert': 4, 'ExpertPlus': 5, 'Expert+': 5}
NAMES = ['', 'Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus']
bd = f'{W}/batches'; os.makedirs(bd, exist_ok=True); tag = f'batch-{n:02d}'
logf = open(f'{bd}/{tag}.log', 'a')
def log(*a):
    s = time.strftime('%I:%M:%S %p') + ' ' + ' '.join(map(str, a)); print(s, flush=True); logf.write(s + '\n'); logf.flush()
def die(*a): log('STOP', *a); sys.exit(2)
def run(cmd, **k):
    p = subprocess.run(cmd, capture_output=True, text=True, **k)
    return p.returncode, p.stdout, p.stderr
def s3get(key, path):
    rc, out, err = run(AWS + ['s3api', 'get-object', '--bucket', B, '--key', key, path])
    if rc: die('get', key, err.strip()[:300])
    return json.loads(out)
sha = lambda b: hashlib.sha256(b).hexdigest()

if os.path.exists(f'{bd}/{tag}.done'): die(tag, 'already done')
# publish set: id -> {level number: packageHash}
want = {}
for l in (l for f in setfs for l in open(f)):  # both sets: a shared song's bundle carries levels from each
    r = json.loads(l)
    d2ok = os.environ.get('D2ALLOW') == '1' and r.get('status') == 'candidate' and not (set(r.get('first') or []) | set(r.get('hold') or [])) - {'timingReview', 'tempoReview'}  # decision 2, bb75 9:10 AM ET Dec 31; ids file = d2-clean only
    if r['id'] not in ONLY or r['status'] != 'candidate' or ((r['first'] or r['hold']) and not d2ok): continue
    lv = LEVEL[r['level']]
    want.setdefault(r['id'], {'hash': r['hash'], 'lv': {}})
    if r['hash'] != want[r['id']]['hash'] or lv in want[r['id']]['lv']: die('set conflict', r['id'])
    want[r['id']]['lv'][lv] = r['packageHash']
if (NEVER | DAILY) & set(want): die('never-upload or Daily id in set', (NEVER | DAILY) & set(want))

# 1 live index + staged rows
tmp = tempfile.mkdtemp(prefix=f'obp-{tag}-')
head = s3get(f'{P}/index.json', f'{tmp}/index.json'); etag = head['ETag']
old_bytes = open(f'{tmp}/index.json', 'rb').read(); live = json.loads(old_bytes)
log(tag, 'live index', len(live), 'rows sha', sha(old_bytes)[:16], 'etag', etag)
rc, out, err = run(['ssh', '-n', 'dgx-spark-a', f'find ~/{STAGE}.meta -maxdepth 1 -name "*.json" ! -name "*.fail.json" -exec cat {{}} +'])
if rc: die('A meta', err.strip()[:300])
staged = sorted((json.loads(x) for x in out.replace('}{', '}\n{').splitlines() if x.strip()), key=lambda r: r['id'])
pick, charts = [], 0
for r in staged:
    i = r['id']
    if i not in want: continue
    if i in live:
        if live[i]['hash'] != r['hash'] or live[i]['sha'] != r['sha']: die('live row differs', i)
        continue
    if charts >= target: break
    pick.append(r); charts += len(r['difficulties'])
if {r['id'] for r in pick} != set(want) - set(live): die('staged ids differ from batch', sorted((set(want) - set(live)) ^ {r['id'] for r in pick}))
if not pick: log(tag, 'SET-DONE nothing left to publish'); sys.exit(10)
log(tag, 'picked', len(pick), 'songs', charts, 'charts', pick[0]['id'], '..', pick[-1]['id'])
mf = f'{bd}/{tag}.jsonl'
with open(mf, 'w') as f:
    for r in pick: f.write(json.dumps(r) + '\n')

# 2 pull from A, check bytes, sha, packages vs set
rc, out, err = run(['ssh', '-n', 'dgx-spark-a', "awk '/MemAvailable/{print $2}' /proc/meminfo"])
if rc or int(out) < 94371840: log('A below 90 GiB or unreachable; deferring'); sys.exit(75)
files = ' '.join(f"{r['id']}/{r['hash']}.json.gz" for r in pick)
p = subprocess.run(f"ssh -n dgx-spark-a 'cd ~/{STAGE} && nice -n 19 ionice -c3 tar cf - {files}' | tar xf - -C {tmp}", shell=True)
if p.returncode: die('pull from A rc', p.returncode)
import gzip
for r in pick:
    b = open(f"{tmp}/{r['id']}/{r['hash']}.json.gz", 'rb').read()
    if len(b) != r['bytes'] or sha(b) != r['sha'] or r['key'] != f"{P}/{r['id']}/{r['hash']}.json.gz": die('stage bytes', r['id'])
    w = want[r['id']]
    if r['hash'] != w['hash'] or r['difficulties'] != sorted(w['lv']): die('levels differ from set', r['id'])
    pk = json.loads(gzip.decompress(b))['packages']
    got = {NAMES.index(x['difficulty']): x['packageHash'] for x in pk}
    if got != w['lv'] or [NAMES.index(x['difficulty']) for x in pk] != r['difficulties']: die('package hash differs from set', r['id'])
log(tag, 'pulled and checked', len(pick), 'bundles')

# 3 create-only PUT + read back
put = 0
for r in pick:
    t0 = time.time(); b64 = base64.b64encode(bytes.fromhex(r['sha'])).decode()
    rc, out, err = run(AWS + ['s3api', 'put-object', '--bucket', B, '--key', r['key'], '--body', f"{tmp}/{r['id']}/{r['hash']}.json.gz",
                              '--content-type', 'application/gzip', '--if-none-match', '*', '--checksum-sha256', b64])
    if rc and not ('PreconditionFailed' in err and os.environ.get('RESUME') == tag): die('PUT', r['id'], err.strip()[:300])
    if rc: logf.write(f"exists {r['id']} (resume: accepted only if length + sha256 match)\n")
    rc, out, err = run(AWS + ['s3api', 'head-object', '--bucket', B, '--key', r['key'], '--checksum-mode', 'ENABLED'])
    h = json.loads(out) if not rc else {}
    if h.get('ContentLength') != r['bytes'] or h.get('ChecksumSHA256') != b64: die('readback', r['id'], err.strip()[:200])
    put += 1; logf.write(f"put {r['id']} {r['hash']}\n"); logf.flush()
    time.sleep(max(0, 1 - (time.time() - t0)))
log(tag, 'PUT + read back', put)

# 4 back up index, swap with If-Match
new = dict(live)
for r in pick: new[r['id']] = {k: r[k] for k in ('hash', 'sha', 'difficulties', 'url', 'archiveSha256')}
nb = json.dumps(new, separators=(',', ':'), ensure_ascii=False).encode()
chk = json.loads(nb)
if any(chk[k] != v for k, v in live.items()) or len(chk) != len(live) + len(pick): die('index merge check')
open(f'{bd}/index-pre-{tag}.json', 'wb').write(old_bytes); open(f'{bd}/index-{tag}.json', 'wb').write(nb)
bk = f'{P}/index.backup-20270101-ubkg8-pre-{tag}.json'
rc, out, err = run(AWS + ['s3api', 'put-object', '--bucket', B, '--key', bk, '--body', f'{bd}/index-pre-{tag}.json', '--content-type', 'application/json', '--if-none-match', '*'])
if rc: die('index backup', err.strip()[:300])
s3get(bk, f'{tmp}/bk.json')
if open(f'{tmp}/bk.json', 'rb').read() != old_bytes: die('backup readback')
rc, out, err = run(AWS + ['s3api', 'put-object', '--bucket', B, '--key', f'{P}/index.json', '--body', f'{bd}/index-{tag}.json', '--content-type', 'application/json', '--if-match', etag])
if rc: die('index swap', err.strip()[:300])
s3get(f'{P}/index.json', f'{tmp}/index2.json')
if open(f'{tmp}/index2.json', 'rb').read() != nb: die('index readback')
log(tag, 'index', len(live), '->', len(new), 'sha', sha(nb)[:16], 'backup', bk)

# 5 live serve check
time.sleep(35)
ok = bad = easy = 0
for r in pick:
    for d in r['difficulties']:
        if d == 1: easy += 1; continue
        u = f"https://api.aerobeat-workouts.com/v1/maps/beatsaver/{r['id']}/package?charts=beatsaver&difficulty={d}"
        try:
            raw = urllib.request.urlopen(u, timeout=60).read()
            j = json.loads(gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw)  # API gzips large bodies unasked
            pk = j['packages']
            good = (j['chartOrigin'] == 'beatsaver' and j['chartFallback'] is False and len(pk) == 1
                    and pk[0]['difficulty'] == NAMES[d] and pk[0]['packageHash'] == want[r['id']]['lv'][d])
        except Exception as e:
            good = False; log('GET error', r['id'], d, repr(e)[:200])
        if good: ok += 1
        else: bad += 1; log('BAD', r['id'], d)
res = dict(batch=n, songs=len(pick), charts=charts, served=ok, bad=bad, easyNotServed=easy, indexRows=len(new), indexSha=sha(nb), backup=bk, manifestSha=sha(open(mf, 'rb').read()))
log(tag, 'RESULT', json.dumps(res))
subprocess.run(['rm', '-rf', tmp])
if bad: die('serve check bad', bad)
open(f'{bd}/{tag}.done', 'w').write(json.dumps(res) + '\n')

# 6 score counts (he4qe, opt-in SCORES=GO; review B1-B3). Runs only after the batch is live and .done is written.
# Computes the service's packageScores from each published bundle (re-downloaded, sha checked by .oscores-gen.mjs),
# create-only PUT song-scores/v1/<sha>.json.gz with SHA-256 at <=1/s, then checks the stored checksum.
# Any failure only logs: this step never changes the exit code. oscores.py backfills any gap later.
if os.environ.get('SCORES') == 'GO':
    sd = None; wrote = failed = 0
    try:
        sd = tempfile.mkdtemp(prefix=f'scores-{tag}-'); lines = []
        for r in pick:
            f = f"{sd}/{r['id']}.json.gz"
            try: rc, out, err = run(AWS + ['s3api', 'get-object', '--bucket', B, '--key', r['key'], f], timeout=120)
            except Exception as e: rc, err = 1, repr(e)
            if rc: failed += 1; log('score bundle get', r['id'], err.strip()[:160]); continue
            lines.append(f"{r['id']} {r['hash']} {r['sha']} {f}")
        svc = os.path.expanduser('~/.dsh/projects/aerobeat/.e5-song-service')
        g = subprocess.run(['node', '--preserve-symlinks', '--max-old-space-size=768', svc + '/.oscores-gen.mjs', sd],
                           input='\n'.join(lines) + '\n', capture_output=True, text=True, cwd=svc, timeout=1200)
        gen = []
        for l in g.stdout.splitlines():
            try: gen.append(json.loads(l))
            except ValueError: pass
        if g.returncode or len(gen) != len(lines): log('score gen rc', g.returncode, 'sent', len(lines), 'got', len(gen), g.stderr[-200:])
        failed += len(lines) - len(gen)
        for x in gen:
            if 'error' in x: failed += 1; log('score gen', x['id'], x['error']); continue
            t0 = time.time(); b64 = base64.b64encode(bytes.fromhex(x['sha256'])).decode()
            rc, out, err = run(AWS + ['s3api', 'put-object', '--bucket', B, '--key', x['key'], '--body', x['file'],
                                      '--content-type', 'application/gzip', '--if-none-match', '*', '--checksum-sha256', b64], timeout=120)
            if rc and 'PreconditionFailed' not in err: failed += 1; log('score PUT', x['id'], err.strip()[:160])
            else:
                rc, out, err = run(AWS + ['s3api', 'head-object', '--bucket', B, '--key', x['key'], '--checksum-mode', 'ENABLED'], timeout=60)
                hd = json.loads(out) if not rc else {}
                if hd.get('ChecksumSHA256') == b64: wrote += 1
                else: failed += 1; log('score readback', x['id'])
            time.sleep(max(0, 1 - (time.time() - t0)))
    except Exception as e:
        log(tag, 'SCORES-ERROR', repr(e)[:200])
    finally:
        if sd: subprocess.run(['rm', '-rf', sd])
    log(tag, 'SCORES', json.dumps(dict(written=wrote, failed=failed)))
