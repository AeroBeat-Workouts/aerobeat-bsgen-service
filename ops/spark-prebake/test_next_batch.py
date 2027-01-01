"""Offline only: python3 -B test_next_batch.py. Fake Sparks, a temporary Git repository and stubbed commands."""
import contextlib
import http.client
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import urllib.error
from datetime import datetime, timedelta
from pathlib import Path

sys.dont_write_bytecode = True
SOURCE = Path(__file__).resolve().parent
ROOT = 'aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64'

STUBS = {
    # Runs the command in a fake Spark's home folder.
    'ssh': '''#!/bin/bash
[[ $* != *keepalive-test* ]] || echo "ssh $*" >>"$FAKE/calls"
while [[ $1 == -* ]]; do if [[ $1 == -o ]]; then shift 2; else shift; fi; done
[[ ! -e $FAKE/unreachable && ! -e $FAKE/unreachable-${1: -1} ]] || exit 255
export HOME=$FAKE/$1 ON_SPARK=1; cd; exec bash -c "$2"
''',
    'scp': '#!/bin/bash\necho "scp $*" >>"$FAKE/calls"\n',
    'systemctl': '''#!/bin/bash
echo "systemctl $*" >>"$FAKE/calls"
case "$*" in
 *is-active*) test -e "$FAKE/${@: -1}";;
 *" stop "*) rm "$FAKE/${@: -1}";;
 *" show "*) cat "$HOME/unit" 2>/dev/null || printf 'Result=success\\nActiveState=inactive\\n';;
esac
''',
    # On Pico it only marks the watcher as active. On a Spark it runs the fake downloader at once.
    'systemd-run': '''#!/bin/bash
echo "systemd-run $*" >>"$FAKE/calls"
for a; do case $a in --unit=*) unit=${a#--unit=};; StandardOutput=truncate:*) log=${a#*:};; esac; done
if [[ -z $ON_SPARK ]]; then touch "$FAKE/$unit"; exit; fi
while [[ $1 != /usr/bin/python3 ]]; do shift; done
if "$@" >"$log" 2>&1; then r=success; else r=exit-code; fi
[[ ! -e $FAKE/timeout ]] || r=timeout
printf 'Result=%s\\nActiveState=inactive\\n' $r >"$HOME/unit"
''',
    'pgrep': '#!/bin/bash\ntest -e "$FAKE/other-download" && echo 1\n',
}

DIGEST = '''
import hashlib, json, os, sys
from pathlib import Path
out = Path(sys.argv[2]); out.mkdir(exist_ok=True); index = out / 'index.jsonl'
done = {json.loads(l)['mapId'] for l in index.open()} if index.exists() else set()
if Path(os.environ['FAKE'], 'limit').exists():
    sys.exit(Path(os.environ['FAKE'], 'limit').read_text() or 'urllib.error.HTTPError: HTTP Error 429: Too Many Requests')
bad = 0; todo = [i for i in json.load(open(sys.argv[1])) if i not in done]
for i in todo:
    if i == '103': print('EXCEPTION', i, 'not a zip'); bad += 1; continue
    data = ('no audio ' if i == '104' else 'zip ').encode() + i.encode(); version = hashlib.sha1(data).hexdigest()
    (out / (version + '.zip')).write_bytes(data)
    with index.open('a') as f: f.write(json.dumps(dict(mapId=i, version=version, sha256=hashlib.sha256(data).hexdigest())) + '\\n')
print('done', len(todo) - bad, 'exceptions', bad)
'''

# Stands in for "node keys.mjs <folder>".
NODE = '''#!/usr/bin/env python3
import hashlib, json, sys
from pathlib import Path
d = Path(sys.argv[2])
for r in map(json.loads, (d / 'index.jsonl').open()):
    data = (d / (r['version'] + '.zip')).read_bytes()
    if data.startswith(b'no audio'): print('FAULT', r['mapId'], 'declared audio missing or ambiguous', file=sys.stderr); continue
    sha = hashlib.sha256(data).hexdigest()
    print(json.dumps(dict(mapId=r['mapId'], version=r['version'], sha256=sha, intermediateKey=hashlib.sha256(('key' + sha).encode()).hexdigest())))
'''

# Uses the real list scripts, but no real launch.
EXTEND = '''#!/bin/bash
set -eu; cd "$(dirname "$0")"; L=$1 O=$2 PID=$3 LIST=$6 N=p$(( ${2#p} + 1 )) C=$FAKE/dgx-spark-$1/%s
echo "extend $*" >>"$FAKE/calls"
test ! -e "$FAKE/aero-chain-$L"; flock -n "$XDG_RUNTIME_DIR/aerobeat-relaunch.lock" true
git ls-files --error-unmatch $LIST >/dev/null; git diff --quiet HEAD -- .; test "$(git rev-parse HEAD)" = "$(git rev-parse @{u})"
ssh dgx-spark-$L 'true keepalive-test'; scp -q list dgx-spark-$L:/tmp/
[[ ! -e $FAKE/refuse ]]
if [[ -e $FAKE/watcher-first ]]; then mkdir "$C/$N"; touch "$C/$N/supervise.log"; echo $PID >"$C/$N/supervise.pid"; exit 1; fi
python3 -B append-list.py "$C" check stock-holds.json $LIST
touch "$C/$O/STOP"; echo '{"event": "done", "reason": "intake-stop"}' >>"$C/$O/supervise.log"
[[ ! -e $FAKE/extend-dies ]]
if [[ -e $FAKE/connection-lost ]]; then touch "$FAKE/unreachable-$L"; exit 255; fi
python3 -B next-suffix.py "$C" $O $N stock-holds.json; python3 -B append-list.py "$C" $N stock-holds.json $LIST
echo start >"$C/$N/supervise.log"; echo $PID >"$C/$N/supervise.pid"
[[ ! -e $FAKE/connection-drops ]] || exit 255
echo "started supervisor $PID"
''' % ROOT

# Follows ops/catalog-queue/queue-range.sh: its checks, exit codes, output and files, with groups of 3 instead of 100.
# With a "partial" file it stops after that many groups, as at a time limit.
HANDOFF = '''
import hashlib, json, os, sys
from pathlib import Path
first, last, file, sha, left_out = sys.argv[1:]; first, last = int(first), int(last); fake = Path(os.environ['FAKE'])
def stop(code, text): print(text); sys.exit(code)
def digest(path): return hashlib.sha256(Path(path).read_bytes()).hexdigest()
digests = {r['mapId']: r for r in map(json.loads, open(file))}; skip = json.load(open(left_out))
if digest(file) != sha or not all(isinstance(v, str) and v for v in skip.values()): stop(5, 'bad input')
block = [r for r in map(json.loads, (fake / 'state/catalog-list/main.jsonl').open()) if first <= r['order'] <= last]
if digests.keys() - {r['mapId'] for r in block}: stop(5, 'REFUSED: digest has rows outside the block')
wanted = [r['mapId'] for r in block if r['ledger'] == 'missing' and r['mapId'] not in skip]
if set(wanted) - digests.keys(): stop(5, 'REFUSED: a missing row is in neither the digest nor the exceptions')
work = fake / f'work-{first}-{last}'; text = json.dumps([digests[i] for i in wanted])
if work.exists() and work.read_text() != text: stop(6, 'REFUSED: digest changed')
work.write_text(text)
groups = [wanted[n:n + 3] for n in range(0, len(wanted), 3)]
count = int((fake / 'partial').read_text()) if (fake / 'partial').exists() else len(groups)
bad = ['105'] + ((fake / 'refused').read_text().split() if (fake / 'refused').exists() else [])
rows = []; name = f'catalog-verified-{first}-{last}'; out = fake / 'state/catalog-queue/verified' / f'{name}.jsonl'
for group in groups[:count]:
    rows += [digests[i] | dict(spark='c', status='verified', enqueuedAt='now') for i in group if i not in bad]
    print(hashlib.sha256(str(group).encode()).hexdigest(), ' pins.verified')  # one line per group
if count < len(groups): print('cutoff before the next group; partial')
# change here
out.write_text(''.join(json.dumps(r) + chr(10) for r in rows))
print(f'verified {len(rows)} in {count}/{len(groups)} groups; {digest(out)}  {out}')
if count == len(groups):
    refused = [dict(order=digests[i]['order'], mapId=i, reason='busy') for i in wanted if i in bad]
    out.with_suffix('.done').write_text(json.dumps(dict(
        first=first, last=last, verified=len(rows), refused=refused, finished_at='now')))
    print(json.dumps(dict(refused=len(refused))))
    print(f'finished {first}-{last} verified={len(rows)} refused={len(refused)}')
'''


BY_HAND = dict(first=1, last=1, spark='a', note='by hand')
ENTRY = dict(first=2, last=18, spark='a')  # 101 to 117, with the left-out songs


def lines(path, rows):
    path.write_text(''.join(json.dumps(r) + '\n' for r in rows))


class NextBatch(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.fake = fake = Path(temp.name)
        self.state, self.repo = fake / 'state', fake / 'repo/ops/spark-prebake'
        for folder in ('bin', 'run', 'state/catalog-queue/verified', 'state/catalog-list', 'repo/ops/spark-prebake'):
            (fake / folder).mkdir(parents=True)
        for name, text in STUBS.items():
            (fake / 'bin' / name).write_text(text)
            (fake / 'bin' / name).chmod(0o755)
        for name in ('next_batch.py', 'refresh_order.py', 'append-list.py', 'next-suffix.py'):
            shutil.copy(SOURCE / name, self.repo)
        (self.repo / 'extend-phase.sh').write_text(EXTEND)
        (self.repo / 'stock-holds.json').write_text('["101"]')
        (self.repo / 'never-convert.json').write_text('["102"]')
        (self.repo / 'catalog-3-a.json').write_text('[]')
        self.ranges(BY_HAND)
        environment = dict(FAKE=str(fake), STATE_DIR=str(self.state), XDG_RUNTIME_DIR=str(fake / 'run'),
                           HOME=str(fake), PATH=f"{fake}/bin:{os.environ['PATH']}", GIT_CONFIG_GLOBAL='/dev/null')
        old = dict(os.environ)
        self.addCleanup(lambda: (os.environ.clear(), os.environ.update(old)))
        os.environ.update(environment)
        self.git('init', '-qb', 'main')
        self.git('config', 'user.email', 'test@example.com')
        self.git('config', 'user.name', 'Test')
        self.git('init', '-q', '--bare', str(fake / 'origin'))
        self.git('remote', 'add', 'origin', str(fake / 'origin'))
        self.git('add', '.')
        self.git('commit', '-qm', 'start')
        self.git('push', '-qu', 'origin', 'main')
        # Stands in for the supervisor on both Sparks.
        supervisor = subprocess.Popen(['sleep', '600'])
        self.addCleanup(lambda: (supervisor.kill(), supervisor.wait()))
        self.pid = supervisor.pid
        for spark, left in ('a', 3), ('c', 20):
            self.spark(spark, left)
        # Orders 1 to 30 are songs 100 to 129. 106 is live, 107 is in a phase on C, 108 is active in the ledger.
        lines(self.state / 'catalog-list/main.jsonl', [
            dict(order=n, mapId=str(99 + n), votes=1000 - n, ledger='active' if n == 9 else 'missing', seconds=90)
            for n in range(1, 31)])
        (self.state / 'next-batch.json').write_text('{"last_order": 1}')
        (fake / 'handoff.py').write_text(HANDOFF)
        self.config_handoff()
        self.reader((1, 100))
        (fake / 'live.json').write_text('{"count": 2, "maps": ["beatsaver:106", "beatsaver:5E"]}')
        sys.path.insert(0, str(self.repo))
        self.addCleanup(sys.path.remove, str(self.repo))
        for name in ('next_batch', 'refresh_order'):
            sys.modules.pop(name, None)
        import next_batch
        self.nb = next_batch
        self.nb.A_DAY, self.nb.BATCH = 4, 12  # so two days are 8 songs and 12 hours are 2
        self.nb.PROJECT = fake
        self.nb.LIVE = (fake / 'live.json').as_uri()
        self.nb.time = type('NoWait', (), {'sleep': staticmethod(lambda seconds: None)})
        self.at(12)

    def git(self, *args):
        return subprocess.run(['git', '-C', self.fake / 'repo', *args], check=True, capture_output=True, text=True).stdout

    def spark(self, spark, left):
        """Phase p5 with four songs converted and `left` songs to go."""
        home = self.fake / f'dgx-spark-{spark}'
        phase = home / ROOT / 'p5'
        phase.mkdir(parents=True)
        (home / ROOT / 'popular-gpu.jsonl').write_text('')
        done = [f'{spark}{n}' for n in range(4)]
        rest = [f'{spark}f{n}' for n in range(left)] + (['107'] if spark == 'c' else [])
        for song in done:
            (phase / 'spool' / f'{song}.ready').mkdir(parents=True)
        lines(phase / 'pilot-0.jsonl', [dict(mapId=i, status='staged') for i in done])
        lines(phase / 'eligible.jsonl', [dict(mapId=i, status='active') for i in done + rest])
        (phase / 'assigned.json').write_text(json.dumps(dict(spark=spark, mapIds=done + rest)))
        (phase / 'supervise.log').write_text('start\n')
        (phase / 'window.json').write_text('{"intake": 2000}')
        (phase / 'supervise.pid').write_text(str(self.pid))
        (home / 'aerobeat-scratch').mkdir()
        (home / 'aerobeat-scratch/digest.py').write_text(DIGEST)
        node = home / 'aerobeat-worker/node/bin/node'
        node.parent.mkdir(parents=True)
        node.write_text(NODE)
        node.chmod(0o755)
        (self.state / f'watch-{spark}').write_text(f'p5 {self.pid} abc=p4:network\n')
        (self.state / f'watch-{spark}.pins').write_text(f"{'1' * 64} {'2' * 64}\n")
        (self.fake / f'aero-chain-{spark}').touch()

    def config(self, **values):
        (self.state / 'next-batch.config.json').write_text(json.dumps(values))

    def ranges(self, *entries):
        (self.repo / 'catalog-spark.json').write_text('[\n ' + ',\n '.join(map(json.dumps, entries)) + '\n]\n')

    def pushed_ranges(self):
        return json.loads(self.git('show', '@{u}:ops/spark-prebake/catalog-spark.json'))

    def config_handoff(self, *command):
        self.config(handoff=list(command) or [sys.executable, str(self.fake / 'handoff.py')])

    def reader(self, *ranges, own=((1, 100, 'a'),), songs=range(100, 130), **more):
        lines(self.fake / 'installed.jsonl', [dict(mapId=str(n)) for n in songs])
        (self.state / 'catalog-list/reader-installed.json').write_text(json.dumps(dict(
            reader_sha256='0' * 64, installed_at='now', ranges=ranges, spark_ranges=own, accepts_even_on_a=[1, 100],
            mapIds_sha256='0' * 64, count=1) | dict(installed_rows_file='installed.jsonl') | more))

    def at(self, hour, minute=0, daily_done=True):
        """Set the clock. Daily-done was announced an hour before, or not since last night."""
        t = datetime.now(self.nb.ET).replace(hour=hour, minute=minute, second=0, microsecond=0)
        self.nb.now = lambda: t
        (self.state / 'daily-done').mkdir(exist_ok=True)
        mark = (t - timedelta(hours=1 if daily_done else 30)).timestamp()
        os.utime(self.state / 'daily-done', (mark, mark))

    def run_job(self, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.code = self.nb.main(list(args))
        return out.getvalue()

    def saved(self):
        """The state file, without an empty list of alerts."""
        state = json.loads((self.state / 'next-batch.json').read_text())
        return {k: v for k, v in state.items() if v or k != 'told'}

    def alerts(self):
        path = self.state / 'next-batch.alert'
        return path.read_text() if path.exists() else ''

    def calls(self):
        path = self.fake / 'calls'
        return path.read_text() if path.exists() else ''

    def flag(self, name, on=True):
        (self.fake / name).touch() if on else (self.fake / name).unlink()

    def phase_ids(self, phase):
        return json.loads((self.fake / 'dgx-spark-a' / ROOT / phase / 'assigned.json').read_text())['mapIds']

    def assert_extended(self):
        # A batch of 12: 103 to 105 and 109 to 117. The first three turn out unusable.
        expected = [str(n) for n in range(109, 118)]
        self.assertEqual(self.phase_ids('p6'), ['af0', 'af1', 'af2'] + expected)
        self.assertEqual(json.loads((self.repo / 'catalog-4-a.json').read_text()), expected)
        self.assertEqual(self.saved(), {'last_order': 18})
        self.assertEqual(self.pushed_ranges(), [BY_HAND, ENTRY])
        self.assertEqual((self.state / 'watch-a').read_text(), f'p6 {self.pid} abc=p4:network\n')
        self.assertTrue((self.fake / 'aero-chain-a').exists())
        self.assertEqual(self.git('rev-parse', 'HEAD'), self.git('rev-parse', '@{u}'))
        self.assertEqual(self.git('status', '--short'), '')
        self.assertEqual(self.git('rev-list', '--count', 'HEAD').strip(), '2')

    def assert_alert(self, out, text):
        self.assertIn('ALERT', out)
        self.assertIn(text, out)
        self.assertIn(text, self.alerts())
        self.assertEqual(self.code, 3)
        before, work = self.alerts(), self.nb.work
        self.nb.work = None  # stays stopped until "resume"
        self.assertIn('stopped:', self.run_job())
        self.nb.work = work
        self.assertEqual((self.code, self.alerts()), (1, before))

    def test_nothing_to_do(self):
        lines(self.fake / 'dgx-spark-a' / ROOT / 'p5/eligible.jsonl', [dict(mapId=f'a{n}') for n in range(12)])
        self.assertIn('waiting: no Spark has under two days', self.run_job())
        self.assertEqual(self.saved(), {'last_order': 1})
        self.assertNotIn('systemd-run', self.calls())

    def test_normal_batch(self):
        self.assertIn('download of 12 songs started', self.run_job())
        self.assertIn('RuntimeMaxSec=39900', self.calls())  # 12:00 PM to 11:05 PM ET
        self.assertIn('Spark A extended', self.run_job())
        self.assert_extended()
        self.assertFalse((self.state / 'next-batch.alert').exists())
        self.assertEqual(json.loads((self.state / 'catalog-list/exceptions-2-18.json').read_text()), {
            '101': 'held', '102': 'never convert', '103': 'not a zip', '104': 'declared audio missing or ambiguous',
            '106': 'already live', '107': 'already in a phase', '105': 'refused: busy'})
        active = (self.state / 'catalog-list/active-songs.jsonl').read_text()
        self.assertEqual(active, '{"order": 9, "mapId": "108"}\n')

    def test_dry_run_changes_nothing(self):
        self.assertIn('next batch: Spark A, 12 songs, orders 2 to 18', self.run_job('dry-run'))
        self.assertEqual(self.saved(), {'last_order': 1})
        self.assertNotIn('systemd-run', self.calls())

    def test_restart_between_steps(self):
        self.run_job()
        for step in ('digest', 'queue', 'list', 'extend'):
            real = self.nb.STEPS[step]
            def killed(state, batch):
                raise KeyboardInterrupt
            self.nb.STEPS[step] = killed
            with self.assertRaises(KeyboardInterrupt):
                self.run_job()
            self.assertEqual(self.saved()['batch']['step'], step)
            self.nb.STEPS[step] = real
        self.run_job()
        self.assert_extended()

    def test_list_does_not_read_the_zips_again(self):
        self.run_job()
        real = self.nb.STEPS['list']
        def without_zips(state, batch):
            shutil.rmtree(self.fake / 'dgx-spark-a/aerobeat-scratch/catalog-zips')
            real(state, batch)
        self.nb.STEPS['list'] = without_zips
        self.run_job()
        self.assert_extended()

    def test_restart_after_commit(self):
        self.run_job()
        real = self.nb.STEPS['list']
        def killed(state, batch):
            real(state, batch)
            raise KeyboardInterrupt
        self.nb.STEPS['list'] = killed
        with self.assertRaises(KeyboardInterrupt):
            self.run_job()
        self.nb.STEPS['list'] = real
        self.run_job()
        self.assert_extended()

    def test_restart_after_launch(self):
        self.run_job()
        real = self.nb.finish
        def killed(*args):
            raise KeyboardInterrupt
        self.nb.finish = killed
        with self.assertRaises(KeyboardInterrupt):
            self.run_job()
        self.assertFalse((self.fake / 'aero-chain-a').exists())
        self.nb.finish = real
        self.run_job()
        self.assert_extended()
        self.assertEqual(self.calls().count('extend a'), 1)

    def test_running_out(self):
        """Heard once, and again after it was over in between. A normal run does not look."""
        low = self.fake / 'dgx-spark-c' / ROOT / 'p5/eligible.jsonl'
        full = low.read_text()
        self.config_handoff('bash', '-c', 'exit 75')
        for _ in range(2):
            lines(low, [dict(mapId=f'c{n}') for n in range(5)])
            self.assertIn('Spark C has under 12 hours left: 1 songs', self.run_job('health'))
            self.assertEqual(self.code, 3)
            self.assertNotIn('ALERT', self.run_job('health'))
            self.assertEqual(self.code, 1)
            self.assertNotIn('ALERT', self.run_job())
            self.assertEqual(self.code, 0)
            low.write_text(full)
            self.run_job('health')
            self.assertEqual(self.code, 0)

    def test_stopped_without_stop_file(self):
        log, text = self.fake / 'dgx-spark-c' / ROOT / 'p5/supervise.log', 'Spark C has stopped after p5, not by a planned'
        (self.state / 'watch-c').write_text('p5 999999999\n')
        self.assertNotIn(text, self.run_job('health'))  # its watcher is starting the next phase
        os.utime(log, (1, 1))
        self.assertIn(text, self.run_job('health'))
        self.assertNotIn(text, self.run_job('health'))
        log.touch()
        self.run_job('health')
        self.flag('aero-chain-c', False)
        self.assertIn(text, self.run_job('health'))  # nothing will start the next phase

    def test_unplanned_stop_file(self):
        """The supervisor writes STOP too: at the end of its time window and after some faults."""
        phase, log = self.fake / 'dgx-spark-c' / ROOT / 'p5', []
        (self.state / 'watch-c').write_text('p5 999999999\n')
        (phase / 'STOP').touch()
        def event(seconds, **more):  # the window ends at 2000
            return dict(event='intake-stop', et=datetime.fromtimestamp(seconds, self.nb.ET).isoformat()) | more
        def done(reason):
            return dict(event='done', et='now', reason=reason)
        for rows, why in (([event(1999), done('intake-stop')], ''),
                          ([event(2000), done('intake-stop')], 'its time window ended'),
                          ([event(1999), done('worker-failure')], 'worker-failure'),
                          ([event(1999), done('memory')], 'memory'),
                          ([event(1999), dict(event='memory')], 'no reason in its log'),
                          ([], 'nothing in its log')):
            with self.subTest(why):
                lines(phase / 'supervise.log', rows)
                with (phase / 'supervise.log').open('a') as f:
                    f.write('{"event": "mem')
                out = self.run_job('health')
                self.assertEqual(self.code, 3 if why else 0)
                self.assertIn(f'Spark C has stopped after p5, not by a planned pause: {why}' if why else '', out)
                (self.state / 'next-batch-health.json').unlink()

    def test_converter_switch_is_a_watcher(self):
        (self.state / 'watch-a').write_text('p5 999999999\n')
        self.flag('aero-chain-a', False)
        self.flag('aero-switch-a')
        self.assertNotIn('ALERT', self.run_job('health'))
        self.flag('aero-switch-a', False)
        self.assertIn('Spark A has stopped after p5', self.run_job('health'))
        (self.state / 'watch-a').write_text(f'p5 {self.pid} abc=p4:network\n')
        self.flag('aero-switch-a')
        self.run_job()
        self.assertIn('waiting: Spark A is waiting for a converter switch', self.run_job())  # leaves it alone
        self.assertNotIn('extend a', self.calls())
        self.flag('aero-switch-a', False)
        self.flag('aero-chain-a')
        self.run_job()
        self.assert_extended()

    def test_health_while_the_job_is_busy(self):
        """A second process looks at the Sparks while the queue command runs."""
        lines(self.fake / 'dgx-spark-c' / ROOT / 'p5/eligible.jsonl', [dict(mapId=f'c{n}') for n in range(5)])
        self.run_job()
        out = self.fake / 'health.out'
        job = f'{sys.executable} -B {self.repo}/next_batch.py'
        self.config_handoff('bash', '-c', f'{job} >{out}; {job} health >>{out}; echo "exit $?" >>{out}; exit 75')
        self.assertIn('the queue hand-off is put off', self.run_job())
        self.assertIn('another run is active', out.read_text())
        self.assertIn('Spark C has under 12 hours left: 1 songs', out.read_text())
        self.assertIn('exit 3', out.read_text())
        self.assertNotIn('told', self.saved())

    def test_state_file_missing_or_broken(self):
        path = self.state / 'next-batch.json'
        for text in '', '{"last_order": ', None:
            with self.subTest(text):
                (self.state / 'next-batch.crashed').unlink(missing_ok=True)
                path.unlink() if text is None else path.write_text(text)
                self.assertIn('next-batch.json is missing or broken', self.run_job())
                self.assertEqual(self.code, 3)
                before = self.alerts()
                self.run_job()
                self.assertEqual((self.code, self.alerts()), (1, before))  # not on every run
        path.write_text('{"last_order": 1}')
        self.assertIn('started on Spark A', self.run_job())
        self.assertFalse((self.state / 'next-batch.crashed').exists())
        (self.state / 'next-batch-health.json').write_text('{')
        self.assertIn('next-batch-health.json is missing or broken', self.run_job('health'))
        self.assertEqual(self.code, 3)
        self.run_job('health')
        self.assertEqual(self.code, 0)

    def test_crash(self):
        self.nb.save = None
        self.assertIn("ALERT", self.run_job())
        self.assertIn('next-batch crashed: TypeError', self.alerts())
        self.assertEqual(self.code, 3)

    def test_connection_drops_after_launch(self):
        self.flag('connection-drops')
        self.run_job()
        self.run_job()
        self.assert_extended()

    def test_429(self):
        self.flag('limit')
        self.run_job()
        self.assert_alert(self.run_job(), 'BeatSaver answered 429')
        self.assertEqual(self.calls().count('systemd-run'), 1)
        self.flag('limit', False)
        self.run_job('resume')
        self.run_job()
        self.run_job()
        self.assert_extended()

    def test_download_timeout(self):
        """Three retries after a network timeout or a failed name lookup. None after 503, or for any other fault."""
        limit = self.fake / 'limit'
        limit.write_text('urllib.error.URLError: <urlopen error timed out>')
        self.run_job()
        for n in 1, 2, 3:
            self.assertIn(f'Retry {n} of 3', self.run_job())
        self.assert_alert(self.run_job(), 'the download on Spark A failed: urllib.error.URLError')
        self.assertEqual(self.calls().count('systemd-run'), 4)
        for text, alert in (('HTTP Error 503: timed out', 'BeatSaver answered 503'), ('OSError: disk full', 'disk full')):
            limit.write_text(text)
            self.run_job('resume')
            self.run_job()
            self.assert_alert(self.run_job(), alert)
        self.assertEqual(self.calls().count('systemd-run'), 6)
        limit.write_text('urllib.error.URLError: <urlopen error [Errno -3] Temporary failure in name resolution>')
        self.run_job('resume')
        self.run_job()
        limit.unlink()
        self.run_job()
        self.run_job()
        self.assert_extended()

    def test_download_hours(self):
        for hour, minute, daily_done in (23, 2, True), (23, 30, True), (3, 0, False):
            self.at(hour, minute, daily_done)
            self.assertIn('waiting: downloads run only', self.run_job())
        self.nb.now = lambda: datetime.now(self.nb.ET).replace(hour=12)
        (self.state / 'daily-done/2027-01-01').touch()  # the marker in it is enough, as it changes the folder's time
        self.assertTrue(self.nb.downloads_allowed())
        self.at(6)
        self.flag('other-download')
        self.assertIn('waiting: another download', self.run_job())
        self.assertNotIn('systemd-run', self.calls())
        # The planned stop at 11:05 PM ET is not a fault: the download carries on after the next Daily-done.
        self.flag('other-download', False)
        self.flag('limit')
        self.flag('timeout')
        self.run_job()
        self.at(23, 10)
        self.assertIn('waiting: downloads run only', self.run_job())
        self.flag('limit', False)
        self.flag('timeout', False)
        self.at(6)
        self.assertIn('started', self.run_job())
        self.run_job()
        self.assert_extended()

    def test_handoff_not_configured(self):
        self.config()
        self.run_job()
        self.assert_alert(self.run_job(), 'hand-off is not configured')
        self.config_handoff()
        self.run_job('resume')
        self.run_job()
        self.assert_extended()

    def test_handoff_failed(self):
        self.run_job()
        self.config_handoff('bash', '-c', 'echo first line; echo "STOP pins-001 uncertain rows"; exit 6')
        self.assert_alert(self.run_job(), 'hand-off failed with exit 6: STOP pins-001 uncertain rows')
        (self.fake / 'handoff.py').write_text(HANDOFF.replace('{digest(out)}', '{"0" * 64}'))
        self.config_handoff()
        self.run_job('resume')
        self.assert_alert(self.run_job(), 'does not have the SHA-256')

    def test_handoff_gets_the_whole_range(self):
        """Order 2 is held and order 18 is refused, but the range is 2 to 18, as in catalog-spark.json."""
        self.run_job()
        script = 'echo "$@" >"$FAKE/arguments"; exit 75'
        self.config_handoff('bash', '-c', script, 'queue-range.sh')
        self.run_job()
        folder = self.state / 'catalog-list'
        self.assertEqual((self.fake / 'arguments').read_text().split(), [
            '2', '18', f'{folder}/digests-2-18.jsonl', self.saved()['batch']['sha256'], f'{folder}/exceptions-2-18.json'])

    def test_handoff_put_off(self):
        self.run_job()
        self.config_handoff('bash', '-c', 'echo "deferred: D guard"; exit 75')
        self.assertIn('waiting: the queue hand-off is put off: deferred: D guard', self.run_job())
        self.assertFalse((self.state / 'next-batch.alert').exists())
        self.config_handoff()
        self.run_job()
        self.assert_extended()

    def test_finished_without_done_file(self):
        (self.fake / 'handoff.py').write_text(HANDOFF.replace("with_suffix('.done')", "with_suffix('.other')"))
        self.run_job()
        self.assert_alert(self.run_job(), 'catalog-verified-2-18.done')
        self.assertNotIn('extend a', self.calls())

    def test_done_file_does_not_add_up(self):
        for old, new in (('for i in wanted if i in bad]', 'for i in []]'),
                         ('for i in wanted if i in bad]', "for i in ['105', '109']]")):
            with self.subTest(new):
                (self.fake / 'handoff.py').write_text(HANDOFF.replace(old, new))
                if 'batch' in self.saved():
                    self.run_job('resume')
                else:
                    self.run_job()
                self.assert_alert(self.run_job(), 'which are not the 10 songs')
                self.assertNotIn('extend a', self.calls())

    def test_rejected_push(self):
        """Somebody else pushes between our pull and our push."""
        self.run_job()
        other, real = self.fake / 'other', self.nb.local
        def local(*args, **options):
            if args[:2] == ('git', 'push') and not other.exists():
                self.git('clone', '-qb', 'main', str(self.fake / 'origin'), str(other))
                for command in (['config', 'user.email', 'other@example.com'], ['config', 'user.name', 'Other'],
                                ['commit', '-q', '--allow-empty', '-m', 'other work'], ['push', '-q']):
                    subprocess.run(['git', '-C', other, *command], check=True)
            return real(*args, **options, **({'stderr': subprocess.DEVNULL} if args[:2] == ('git', 'push') else {}))
        self.nb.local = local
        self.assertIn('Spark A extended', self.run_job())
        self.assertEqual(self.git('log', '--format=%s', '@{u}').splitlines(),
                         ['Catalog songs 2-18 for Spark A', 'other work', 'start'])

    def test_partial_results(self):
        """The upload reader takes only finished batches, so nothing goes to the Spark before that."""
        self.run_job()
        for groups in 0, 1, 3:
            (self.fake / 'partial').write_text(str(groups))
            out = self.run_job()
            self.assertIn('waiting: the queue hand-off is not finished: verified', out)
            self.assertIn(f'in {groups}/4 groups', out)
            self.assertEqual((self.code, self.saved()['batch']['step']), (0, 'queue'))
        self.assertEqual(self.pushed_ranges(), [BY_HAND])
        (self.fake / 'partial').unlink()
        self.assertIn('batch 2-18 finished', self.run_job())
        self.assert_extended()

    def test_last_songs_refused(self):
        (self.fake / 'refused').write_text('116 117')
        self.run_job()
        out = self.run_job()
        self.assertIn("queue jobs finished, refused {'busy': 3}", out)
        self.assertIn('batch 2-18 finished', out)
        self.assertEqual(self.phase_ids('p6')[-1], '115')
        self.assertEqual(self.pushed_ranges(), [BY_HAND, ENTRY])  # still the whole range
        self.assertEqual(self.saved(), {'last_order': 18})

    def test_all_songs_refused(self):
        (self.fake / 'refused').write_text(' '.join(str(n) for n in range(100, 130)))
        self.run_job()
        self.assertIn('batch 2-18 finished', self.run_job())
        self.assertNotIn('extend a', self.calls())

    def test_upload_reader_comes_first(self):
        """No extension until the installed reader covers every song of the list, orders 10 to 18."""
        log = self.state / 'next-batch.alert'
        text = ('Backend3 must install the upload reader: reader-batch.sh render 2 18, then install. '
                'Spark A gets catalog-4-a.json (9 songs) after that')

        def waits():
            told = log.exists()
            self.assertIn('waiting: the upload reader is not installed for 2-18', self.run_job())
            self.assertEqual(self.code, 0 if told else 3)
            self.assertEqual(log.read_text().count(text), 1)  # kept, and not repeated
            self.assertEqual(self.pushed_ranges(), [BY_HAND, ENTRY])  # Backend3 needs it for the install
            self.assertNotIn('extend a', self.calls())
            self.assertTrue((self.fake / 'aero-chain-a').exists())
            self.assertEqual(self.saved()['batch']['step'], 'extend')

        self.run_job()
        (self.state / 'catalog-list/reader-installed.json').unlink()
        waits()
        for ranges in [], [(1, 9)], [(1, 17)], [(11, 18)], [(1, 12), (14, 18)]:
            with self.subTest(ranges):
                self.reader(*ranges)
                waits()
        for own in [], [(1, 100, 'c')], [(1, 17, 'a')], [(1, 9, 'a'), (11, 18, 'a'), (10, 10, 'c')]:
            with self.subTest(own):
                self.reader((1, 100), own=own)
                waits()
        for name, more in (('a song missing', dict(songs=[*range(100, 113), *range(114, 130)])),
                           ('no field', dict(installed_rows_file=None)), ('no file', dict(installed_rows_file='other'))):
            with self.subTest(name):
                self.reader((1, 100), **more)
                waits()
        log.unlink()  # a lost alert comes back
        waits()
        self.reader((1, 9), (10, 18), installed_rows_file=str(self.fake / 'installed.jsonl'))  # a full path works too
        self.run_job()
        self.assert_extended()

    def test_range_refused_before_download(self):
        for entries, text in (([dict(first=18, last=30, spark='c')], 'orders 2 to 18 overlap 18 to 30'),
                              ([BY_HAND, dict(first=1, last=2, spark='a')], 'overlap 1 to 2'),
                              ([dict(first=5, last=6, spark='a')], 'overlap 5 to 6'),
                              ([ENTRY | dict(spark='c')], 'overlap 2 to 18'),
                              (None, 'catalog-spark.json is missing')):
            with self.subTest(text):
                self.ranges(*entries or [])
                if entries is None:
                    (self.repo / 'catalog-spark.json').unlink()
                self.assert_alert(self.run_job(), text)
                self.assertEqual({k: v for k, v in self.saved().items() if k != 'stopped'}, {'last_order': 1})
                self.assertFalse((self.state / 'catalog-list/active-songs.jsonl').exists())
                self.run_job('resume')
        self.assertNotIn('systemd-run', self.calls())
        self.ranges(BY_HAND)
        self.run_job()
        self.run_job()
        self.assert_extended()

    def test_range_taken_during_the_batch(self):
        self.run_job()
        other = dict(first=10, last=40, spark='c')
        self.ranges(BY_HAND, other)
        self.git('commit', '-qam', 'another entry')
        self.git('push', '-q')
        self.assert_alert(self.run_job(), 'orders 2 to 18 overlap 10 to 40')
        self.assertEqual(self.pushed_ranges(), [BY_HAND, other])
        self.assertFalse((self.repo / 'catalog-4-a.json').exists())
        self.assertNotIn('extend a', self.calls())

    def test_list_launched_by_hand(self):
        self.reader((1, 1))
        self.run_job()
        self.run_job()
        other = self.fake / 'dgx-spark-a' / ROOT / 'p5/eligible.jsonl'
        other.write_text(other.read_text() + ''.join(json.dumps(dict(mapId=str(n))) + '\n' for n in range(109, 118)))
        self.assertIn('batch 2-18 finished', self.run_job())
        self.assertNotIn('extend a', self.calls())

    def test_verified_file_does_not_match(self):
        self.run_job()
        start = self.saved()
        for change, text in (("rows[1]['sha256'] = '0' * 64", 'do not match the digest file'),
                             ("rows[1]['order'] = 99", 'does not match the songs and orders'),
                             ("rows[1]['status'] = 'created'", 'not verified'),
                             ('rows.append(rows[1])', 'which are not the 10 songs')):
            with self.subTest(text):
                (self.fake / 'handoff.py').write_text(HANDOFF.replace('# change here', change))
                (self.state / 'next-batch.json').write_text(json.dumps(start))
                self.assert_alert(self.run_job(), text)
        self.assertEqual(self.git('rev-list', '--count', 'HEAD').strip(), '1')

    def test_paused_spark(self):
        stop = self.fake / 'dgx-spark-a' / ROOT / 'p5/STOP'
        self.run_job()
        stop.touch()
        self.assertIn('waiting: Spark A is paused', self.run_job())
        stop.unlink()
        self.flag('aero-chain-a', False)
        self.assertIn('waiting: Spark A is paused', self.run_job())
        self.assertNotIn('extend a', self.calls())
        self.flag('aero-chain-a')
        self.run_job()
        self.assert_extended()

    def test_quiet_time(self):
        self.run_job()
        for hour, minute in (0, 50), (1, 30), (2, 44):
            self.at(hour, minute)
            self.assertIn('waiting: no extension', self.run_job())
        self.at(2, 45)
        self.run_job()
        self.assert_extended()

    def test_unreachable(self):
        self.flag('unreachable')
        self.assertIn('waiting: Spark A cannot be reached', self.run_job())
        self.assertFalse((self.state / 'next-batch.alert').exists())
        t = self.nb.now() + timedelta(hours=1)
        self.assertNotIn('ALERT', self.run_job('health'))
        self.assertEqual(self.code, 0)
        self.nb.now = lambda: t
        self.assertIn('Spark C cannot be reached for over an hour', self.run_job('health'))
        self.assertEqual(self.code, 3)
        self.assertNotIn('ALERT', self.run_job('health'))
        self.assertEqual(self.code, 1)
        self.flag('unreachable', False)
        self.run_job('health')
        self.assertEqual(self.code, 0)

    def test_overlapping_list(self):
        self.run_job()
        other = self.fake / 'dgx-spark-c' / ROOT / 'p5/eligible.jsonl'
        other.write_text(other.read_text() + '{"mapId": "110", "status": "active"}\n')
        self.assert_alert(self.run_job(), '1 songs of this batch are already in a phase, first 110')
        self.assertEqual(self.git('rev-list', '--count', 'HEAD').strip(), '1')
        self.assertNotIn('extend a', self.calls())

    def test_extend_refuses(self):
        self.flag('refuse')
        self.run_job()
        self.assert_alert(self.run_job(), 'extend-phase.sh refused')
        self.assertTrue((self.fake / 'aero-chain-a').exists())
        self.flag('refuse', False)
        self.run_job('resume')
        self.run_job()
        self.assert_extended()

    def test_extend_dies_after_stop(self):
        self.flag('extend-dies')
        self.run_job()
        self.assert_alert(self.run_job(), 'Follow the header of extend-phase.sh')
        self.assertFalse((self.fake / 'aero-chain-a').exists())
        self.assertEqual((self.state / 'watch-a').read_text(), f'p5 {self.pid} abc=p4:network\n')
        self.assertIn('Spark A watcher is OFF', self.alerts())

    def test_connection_lost_during_extension(self):
        """The Spark cannot be reached afterwards, so only the watcher alert tells anybody."""
        self.flag('connection-lost')
        self.run_job()
        out = self.run_job()
        self.assertIn('Spark A watcher is OFF since the extension of p5', out)
        self.assertIn('waiting: Spark A cannot be reached', out)
        self.assertEqual(self.code, 3)
        self.assertNotIn('ALERT', self.run_job())  # once
        self.assertEqual(self.code, 0)
        self.flag('unreachable-a', False)
        self.assert_alert(self.run_job(), 'the extension did not finish')
        self.flag('aero-chain-a')
        self.run_job()
        self.assertNotIn('told', self.saved())

    def test_extension_keepalive(self):
        self.run_job()
        self.run_job()
        self.assert_extended()
        self.assertIn('ssh -o ServerAliveInterval=30 dgx-spark-a true keepalive-test', self.calls())
        self.assertIn('scp -o ServerAliveInterval=30 -q list dgx-spark-a:/tmp/', self.calls())

    def test_pins_missing(self):
        """Read before the watcher is stopped, so the watcher stays on."""
        (self.state / 'watch-a.pins').unlink()
        self.run_job()
        self.assert_alert(self.run_job(), 'watch-a.pins')
        self.assertTrue((self.fake / 'aero-chain-a').exists())
        self.assertNotIn('old', self.saved()['batch'])

    def test_watcher_launched_first(self):
        """The phase changed just before the watcher stopped, so the new phase does not have our songs."""
        self.flag('watcher-first')
        self.run_job()
        self.assert_alert(self.run_job(), 'Follow the header of extend-phase.sh')
        self.assertEqual(self.saved()['batch']['step'], 'extend')

    def test_list_nearly_out(self):
        self.run_job()
        lines(self.fake / 'dgx-spark-a' / ROOT / 'p5/eligible.jsonl', [dict(mapId=f'a{n}') for n in range(6)])
        self.assert_alert(self.run_job(), 'has run out, or nearly')
        self.assertNotIn('extend a', self.calls())

    def test_list_ran_out(self):
        phase = self.fake / 'dgx-spark-a' / ROOT / 'p5/eligible.jsonl'
        lines(phase, [dict(mapId=f'a{n}') for n in range(4)])
        (self.state / 'watch-a').write_text('p5 999999999\n')
        self.assert_alert(self.run_job(), 'the list on Spark A ran out')

    def test_probe_while_files_change(self):
        before = self.nb.probe('a') | dict(quiet=0)
        phase = self.fake / 'dgx-spark-a' / ROOT / 'p5'
        (phase / 'spool/a0.ready').rmdir()
        (phase / 'spool/a0.ready').symlink_to('moved-by-the-uploader')
        with (phase / 'pilot-0.jsonl').open('a') as f:
            f.write('{"mapId": "af0", "sta')
        self.assertEqual(self.nb.probe('a') | dict(quiet=0), before)

    def test_live_list_cut_off_once(self):
        real, replies = self.nb.urllib.request.urlopen, [http.client.IncompleteRead(b'')]
        self.addCleanup(setattr, self.nb.urllib.request, 'urlopen', real)
        def urlopen(*args, **options):
            if replies:
                raise replies.pop()
            return real(*args, **options)
        self.nb.urllib.request.urlopen = urlopen
        self.assertEqual(self.nb.live_maps(), {'106', '5e'})

    def test_live_list_unusable(self):
        for text in ('{"maps": []}', '{"count": 9, "maps": ["beatsaver:1"]}', 'oops', '{"maps": ["x"]}', '[]'):
            (self.fake / 'live.json').write_text(text)
            with self.assertRaises(self.nb.Stop):
                self.nb.live_maps()
        (self.fake / 'live.json').write_text('{"maps": ["beatsaver:5E"]}')
        self.assertEqual(self.nb.live_maps(), {'5e'})

    def refresh(self, pages):
        """Run the refresh on made-up BeatSaver pages."""
        import refresh_order
        self.asked, self.sleeps, pages = [], [], list(pages)
        def get(url):
            self.asked.append(url)
            page = pages.pop(0)
            if isinstance(page, Exception):
                raise page
            return {'docs': page}
        refresh_order.get = get
        refresh_order.time = type('NoWait', (), {'sleep': staticmethod(self.sleeps.append)})
        folder = self.state / 'catalog-list'
        (folder / 'refresh-since.txt').write_text('2026-12-26T00:00:00Z\n')
        (folder / 'used-now.txt').write_text('120\n')
        lines(folder / 'short-under-60s.jsonl', [
            dict(order=n, mapId=i, votes=v, ledger='missing', seconds=s) for n, (i, v, s) in enumerate(
                [('e1', 6500, 30), ('e2', 6400, 20), ('e3', 6300, 19), ('900', 5, 30)], 1)])
        (folder / 'short-sample-50.json').write_text('["e1"]')
        (self.state / 'next-batch.json').write_text('{"last_order": 18}')
        self.old = {p.name: p.read_bytes() for p in folder.iterdir()}
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = refresh_order.main()
        for name, data in self.old.items():
            self.assertEqual((folder / name).read_bytes(), data, name)
        return code, out.getvalue(), sorted(p for p in folder.iterdir() if p.name not in self.old)

    @staticmethod
    def doc(song, updated, votes=0, seconds=90, **more):
        return dict(id=song, updatedAt=updated, stats=dict(upvotes=votes + 1, downvotes=1), metadata=dict(duration=seconds),
                    versions=[dict(state='Published')]) | more

    def test_refresh(self):
        day = '2026-12-{:02}T00:00:00.5Z'.format
        code, out, new = self.refresh([
            [self.doc('ABC', day(31), 5000), self.doc('110', day(31), 9000), self.doc('120', day(31), 9000),
             self.doc('125', day(30), 4000), self.doc('126', day(30), deletedAt='today')],
            [self.doc('126', day(30), deletedAt='today'), self.doc('dd', day(29), 7000, seconds=9),
             self.doc('900', day(28), 8000, seconds=61), self.doc('ee', day(27), 1, seconds=481), self.doc('ff', day(25), 9999)]])
        self.assertEqual(code, 0, out)
        self.assertEqual(self.sleeps, [1])
        self.assertIn('sort=UPDATED', self.asked[0])
        self.assertIn('before=2026-12-30', self.asked[1])
        main = [json.loads(l) for l in next(p for p in new if p.name.startswith('main-')).read_text().splitlines()]
        old = [json.loads(l) for l in (self.state / 'catalog-list/main.jsonl').read_text().splitlines()]
        self.assertEqual(main[:18], old[:18])  # 110 is updated but already used
        self.assertEqual([r['order'] for r in main], list(range(1, 33)))
        # e2 has 20 seconds. e1 is a test song and stays out. 900 gained votes, abc is new, 125 gained votes, 120 is converted and keeps its votes, 126 is gone.
        self.assertEqual([r['mapId'] for r in main[18:]],
                         ['900', 'e2', 'abc', '125', '118', '119', '120', '121', '122', '123', '124', '127', '128', '129'])
        short = [json.loads(l) for l in next(p for p in new if p.name.startswith('short-')).read_text().splitlines()]
        self.assertEqual([(r['order'], r['mapId'], r['seconds']) for r in short], [(1, 'dd', 9), (2, 'e1', 30), (3, 'e3', 19)])
        summary = json.loads(next(p for p in new if p.name.startswith('refresh-')).read_text())
        self.assertEqual((summary['new'], summary['updated'], summary['removed'], summary['updated_but_already_used'],
                          summary['next_since'], summary['kept_through']), (2, 2, ['126'], ['110', '120'], day(31), 18))

    def test_refresh_stops_on_429_and_503(self):
        for status in 429, 503:
            code, out, new = self.refresh([[self.doc('abc', '2026-12-31T00:00:00Z')],
                                           urllib.error.HTTPError('u', status, 'slow down', {}, None)])
            self.assertEqual((code, new, len(self.asked)), (1, [], 2))
            self.assertIn(str(status), out)


if __name__ == '__main__':
    unittest.main()
