"""Offline Linux integration: temp HOME, synthetic memory, inert Node workers."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest

HERE = Path(__file__).resolve().parent
HOST = '''
import host_supervisor as h
root = h.Path.home()
h.available = lambda: int((root/'free').read_text()) * h.GIB_KB
h.guard('d', root/'cpu' if (root/'legacy').exists() else None, root/'old.lock')
'''
PHASE = '''
import supervise as s, sys
s.available = lambda: int((s.Path.home()/'free').read_text()) * s.GIB_KB
clock = s.Path.home()/'clock'
if clock.exists():
    import time, types
    now = lambda: int(clock.read_text())
    s.time = types.SimpleNamespace(time=now, monotonic=now, sleep=time.sleep)
    send = s.signal_groups
    def trace(groups, sig):
        if sig and groups:
            with open('signals','a') as stream:
                print(int(sig), now(), time.monotonic_ns(), file=stream)
        send(groups, sig)
    s.signal_groups = trace
sys.exit(s.main(sys.argv[1:], managed=True))
'''
WORK = '''
import fs from 'node:fs';
fs.appendFileSync('started', process.argv[2] ?? 'v');
if (process.argv[2] === '0') fs.writeFileSync('first-ok','');
const timer = setInterval(() => {
  if (fs.existsSync('STOP')) clearInterval(timer);
}, 25);
'''
LEGACY = '''
import json, os, time
from pathlib import Path
Path('supervise.pid').write_text(str(os.getpid()))
Path('supervise.log').write_text(json.dumps(dict(event='start',pid=os.getpid(),baseline_kib=120*1024**2,trip_kib=48*1024**2)))
while not Path('STOP').exists(): time.sleep(.02)
'''


class HostTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir='/tmp')
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.control = self.root / 'aerobeat-prebake/host-d'
        self.memory(110)

    def memory(self, value):
        pending = self.root / 'pending'
        pending.write_text(str(value))
        pending.replace(self.root / 'free')

    def run_process(self, cwd, args):
        env = dict(os.environ, HOME=str(self.root), SPARK='d', PYTHONPATH=str(HERE))
        with (cwd / 'output').open('w') as out:
            p = subprocess.Popen(args, cwd=cwd, env=env, stdout=out, stderr=out)

        def cleanup():
            if p.poll() is None:
                p.terminate()
                p.wait(timeout=6)
        self.addCleanup(cleanup)
        return p

    def wait_file(self, file, process):
        deadline = time.monotonic() + 5
        while not file.exists():
            if process.poll() is not None or time.monotonic() >= deadline:
                self.fail(str(file) + '\n' + '\n'.join(p.read_text() for p in self.root.rglob('output')))
            time.sleep(.02)

    def start_host(self):
        p = self.run_process(self.root, [sys.executable, '-Bu', '-c', HOST])
        self.wait_file(self.control / 'guard.sock', p)
        return p

    def phase(self, kind, name=None, reject=False):
        cwd = self.root / (name or kind)
        cwd.mkdir()
        now = getattr(self, 'epoch', int(time.time()))
        (cwd / 'window.json').write_text(json.dumps(dict(start=now-1, intake=now+60, spark='d')))
        if (self.root / 'legacy').exists() and kind == 'cpu' and not name:
            (cwd / 'supervise.py').write_text(LEGACY)
            p = self.run_process(cwd, ['bash', '-ec', 'exec 8>>../old.lock; flock -n 8; exec python3 -Bu supervise.py repair popular'])
            self.wait_file(cwd / 'supervise.log', p)
            return p
        worker = WORK
        if hasattr(self, 'epoch'):
            worker = "process.on('SIGTERM', () => {});\n" + WORK.replace("clearInterval(timer)", "void 0")
        (cwd / ('pilot.mjs' if kind == 'gpu' else kind + '.mjs')).write_text(worker)
        args = {'cpu': ['repair', 'popular'], 'gpu': [], 'verifier': ['verifier']}[kind]
        p = self.run_process(cwd, [sys.executable, '-Bu', '-c', PHASE, *args])
        if reject:
            self.assertNotEqual(p.wait(timeout=5), 0)
            self.assertFalse((cwd / 'started').exists())
        else:
            self.wait_file(cwd / 'started', p)
        return p

    def test_concurrent_admission_and_trip(self):
        self.phase('gpu', 'unguarded', reject=True)
        host = self.start_host()
        cpu = self.phase('cpu')
        self.phase('cpu', 'duplicate', reject=True)
        self.memory(99)
        self.phase('verifier', 'low', reject=True)
        self.memory(100)
        gpu = self.phase('gpu')
        verifier = self.phase('verifier')
        self.memory(63)  # 47 GiB aggregate delta, not a trip
        time.sleep(.6)
        self.assertEqual((self.root / 'gpu/started').read_text(), '0')
        for p in (cpu, gpu, verifier, host):
            self.assertIsNone(p.poll())
        self.memory(62)
        for p in (host, cpu, gpu, verifier):
            self.assertNotEqual(p.wait(timeout=6), 0)
        for phase in ('cpu', 'gpu', 'verifier'):
            self.assertTrue((self.root / phase / 'STOP').exists())
        self.assertTrue((self.control / 'STOP').exists())

    def test_adopt_live_cpu_before_gpu(self):
        (self.root / 'legacy').touch()
        cpu = self.phase('cpu')
        host = self.start_host()
        self.phase('cpu', 'duplicate', reject=True)
        gpu = self.phase('gpu')
        self.memory(72)  # existing 120 baseline, not current 110
        self.assertNotEqual(host.wait(timeout=5), 0)
        self.assertEqual(cpu.wait(timeout=5), 0)
        self.assertNotEqual(gpu.wait(timeout=5), 0)
        self.assertTrue((self.root / 'cpu/STOP').exists())

    def test_host_stop_drains_and_latches(self):
        host = self.start_host()
        verifier = self.phase('verifier')
        (self.control / 'STOP').touch()
        self.assertEqual(verifier.wait(timeout=5), 1)
        self.assertIn('intake-stop', (self.root / 'verifier/output').read_text())
        self.assertEqual(host.wait(timeout=5), 0)
        self.phase('cpu', reject=True)

    def timed_stop(self, mode):
        self.epoch = int(time.time())
        def advance(value):
            tmp = self.root / 'next-clock'
            tmp.write_text(str(value))
            tmp.replace(self.root / 'clock')
        advance(self.epoch)
        host = self.start_host()
        phases = {self.root / k: self.phase(k) for k in ('cpu', 'gpu', 'verifier')}
        start = time.monotonic_ns()
        cutoff = self.epoch
        if mode == 'trip':
            self.memory(62)
        elif mode == 'operator':
            (self.control / 'STOP').touch()
        else:
            cutoff += 60
            advance(cutoff)
        for path, p in phases.items():
            self.wait_file(path / 'STOP', p)
        if mode != 'trip':
            time.sleep(.5)
            advance(cutoff + 899)
            time.sleep(.5)
            for path in phases:
                self.assertFalse((path / 'signals').exists())
            advance(cutoff + 900)
            for path, p in phases.items():
                self.wait_file(path / 'signals', p)
            advance(cutoff + 945)
        for path, p in phases.items():
            self.assertEqual(p.wait(timeout=5), 1)
            signals = [list(map(int, line.split())) for line in (path / 'signals').read_text().splitlines()]
            term, kill = signals[:2]
            self.assertEqual([term[0], kill[0]], [15, 9])
            self.assertEqual(term[1]-cutoff, 0 if mode == 'trip' else 900)
            self.assertLess(kill[1]-cutoff, 960)
            output = (path / 'output').read_text()
            self.assertEqual(output.count('"launch"'), 1)
            self.assertIn('"code": -9', output)
            if mode == 'trip':
                self.assertLess(kill[2]-start, 1_000_000_000)
                print(mode, path.name, 'TERM and KILL ns from trigger', term[2]-start, kill[2]-start)
            else:
                print(mode, path.name, 'virtual TERM/KILL seconds', term[1]-cutoff, kill[1]-cutoff)
        if mode == 'scheduled':
            (self.control / 'STOP').touch()
        self.assertEqual(host.wait(timeout=5), int(mode == 'trip'))

    def test_combined_emergency_timing(self):
        self.timed_stop('trip')

    def test_combined_operator_timing(self):
        self.timed_stop('operator')

    def test_combined_scheduled_timing(self):
        self.timed_stop('scheduled')

    def test_guard_loss(self):
        host = self.start_host()
        cpu = self.phase('cpu')
        host.kill()
        host.wait(timeout=5)
        self.assertEqual(cpu.wait(timeout=5), 1)
        self.assertTrue((self.root / 'cpu/STOP').exists())


if __name__ == '__main__':
    unittest.main(verbosity=2)
