"""Offline only: python3 -B test_supervise.py. Never runs the real pilot."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

DUMMY = '''
import fs from 'node:fs';
import {spawn} from 'node:child_process';
const i = process.argv[2];
if (fs.existsSync('held') || fs.existsSync('later')) {
  if (!fs.existsSync('first-ok') && i !== '0' && !fs.existsSync('exit'+(Number(i)-1))) process.exit(8);
  fs.appendFileSync('starts',i);
  if (i === '1' && fs.existsSync('later')) fs.writeFileSync('first-ok','');
  process.on('exit',()=>fs.writeFileSync('exit'+i,''));
  setTimeout(()=>process.exit(0),250);
} else {
if (i !== '0' && !fs.existsSync('first-ok')) process.exit(8);
fs.appendFileSync('starts', i);
if (fs.existsSync('fail')) process.exit(3);
if (fs.existsSync('isolated')) {
  if (i === '0') {
    fs.writeFileSync('first-ok', '');
    const waiting = setInterval(() => {
      if (!fs.existsSync('exit3')) return;
      clearInterval(waiting);
      fs.writeFileSync('finished', i);
    }, 20);
  } else if (i === '1') process.exit(3);
  else fs.writeFileSync('exit'+i, '');
} else if (fs.existsSync('finish')) {
  if (i === '0') fs.writeFileSync('first-ok', '');
} else if (['drain','emergency','fatal','drain-deadline'].some(name => fs.existsSync(name))) {
  if (i === '0') {
    fs.writeFileSync('first-ok', '');
    const waiting = setInterval(() => {
      if (!fs.existsSync('STOP')) return;
      clearInterval(waiting);
      if (fs.existsSync('emergency')) {
        const supervisor = process.ppid;
        setTimeout(() => process.kill(supervisor, 'SIGTERM'), 500);
      }
      setTimeout(() => fs.writeFileSync('finished', i), fs.existsSync('drain') || fs.existsSync('fatal') ? 700 : 6000);
    }, 20);
  } else {
    fs.writeFileSync('STOP', 'stop intake');
    if (fs.existsSync('fatal')) process.exit(1);
  }
} else {
  for (const detached of [false,true]) {
    const child = spawn('/bin/sh',['-c',"trap '' TERM; exec sleep 12"],{detached,stdio:'ignore'});
    fs.appendFileSync('children', child.pid + ' ');
  }
  if (i === '0') setTimeout(()=>fs.writeFileSync('first-ok',''),350);
  setTimeout(()=>process.exit(0),12000);
}
}
'''
RUN = '''
import supervise as s, time, sys
mode = sys.argv[1]
if mode in ('stage-one', 'stage-batch'):
    s.os.environ['IQ566_STAGE_ONE' if mode == 'stage-one' else 'IQ566_STAGE_BATCH'] = 'a'
    s.Path('finish').touch()
s.refresh_window = lambda now: None  # accelerated synthetic deadlines below
if mode in ('b-precheck','b-low','b-kill'):
    s.SPARK = 'b'
    s.available = lambda: {'b-precheck':100,'b-low':20,'b-kill':18}[mode] * s.GIB_KB
    if mode == 'b-precheck': s.Path('APEX-PRECHECK').touch()
t = time.time()
s.START = t + 5 if mode=='early' else t - 1
s.INTAKE = t + {'late':-1, 'cutoff':0.3}.get(mode, 4)
s.TERM, s.KILL = t + 1.8, t + 7.2
if mode in ('drain','emergency','fatal','held','later','isolated'):
    s.TERM, s.KILL = t + 5, t + 11
if mode in ('memory', 'grace'):
    trip = t + (0.35 if mode == 'memory' else 2.1)
    if mode == 'grace':
        s.KILL = t + 15  # test times out unless memory shortens grace
    s.available = lambda: (100 if time.time() < trip else 52) * s.GIB_KB
sys.exit(s.main())
'''

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    shutil.copy(Path(__file__).with_name('supervise.py'), root)
    subprocess.run([sys.executable, '-B', '-c', '''
import supervise as s, json
window = s.Path('window.json')
for intake in (200, 300):
    window.write_text(json.dumps(dict(start=100, intake=intake, spark='b')))
    s.refresh_window(150)
    assert (s.INTAKE, s.TERM, s.KILL) == (intake, intake+900, intake+960)
window.write_text(json.dumps(dict(start=100, intake=90000, spark='b')))
try: s.refresh_window(160)
except ValueError: pass
else: raise AssertionError('unbounded renewal')
window.write_text(json.dumps(dict(start=100, intake=400, spark='b')))
s.refresh_window(300)
assert s.INTAKE == 300
'''], cwd=root, check=True)
    print('finite renewal PASS')

with tempfile.TemporaryDirectory() as directory:
    root = Path(directory)
    shutil.copy(Path(__file__).with_name('supervise.py'), root)
    (root/'cpu.mjs').write_text('''
import fs from 'node:fs';
if (process.argv.slice(2).join(' ') !== 'repair daily') process.exit(8);
fs.writeFileSync('cpu-start', 'single', {flag:'wx'});
''')
    r = subprocess.run([sys.executable, '-B', '-c', RUN.replace('s.main()',
                        "s.main(['repair', 'daily'])"), 'cpu'], cwd=root,
                       capture_output=True, text=True, timeout=10, check=True)
    assert (root/'cpu-start').exists() and not (root/'first-ok').exists()
    assert json.loads(r.stdout.splitlines()[-1])['reason'] == 'complete'
    print('single CPU runner PASS')

for spark in ('a', 'd'):
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        shutil.copy(Path(__file__).with_name('supervise.py'), root)
        (root/'cpu.mjs').write_text('''
import fs from 'node:fs';
fs.writeFileSync('started', process.argv.slice(2).join(' '), {flag:'wx'});
''')
        r = subprocess.run([sys.executable, '-B', '-c', '''
import supervise as s, time, sys, json
now = int(time.time())
s.Path('window.json').write_text(json.dumps(dict(start=now-1,intake=now+30,spark=sys.argv[1])))
sys.exit(s.main(['family','player']))
''', spark], cwd=root, capture_output=True, text=True, timeout=10)
        if spark == 'a':
            assert 'player family requires Spark D' in r.stderr and not (root/'started').exists(), r
        else:
            assert r.returncode == 0 and (root/'started').read_text() == 'family player', r
        print('family', spark, 'PASS')

for mode, expected, reason in [('early','','outside'), ('late','','outside'),
                               ('b-precheck','','intake-stop'), ('b-low','','intake-stop'), ('b-kill','','memory'),
                               ('stale','','stale'), ('supervise.pid','','FileExistsError'),
                               ('fail','0','worker-failure'), ('fatal','01','worker-failure'),
                               ('isolated','0123','worker-failure'),
                               ('drain','01','intake-stop'), ('emergency','01','stop'),
                               ('drain-deadline','01','deadline'),
                               ('memory','0','memory'), ('cutoff','0','deadline'),
                               ('grace','0123','deadline'), ('deadline','0123','deadline'),
                               ('held','0123','no-first-ok'), ('later','0123','complete'),
                               ('stage-one','0','complete'), ('stage-batch','0','complete'), ('finish','0123','complete')]:
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        shutil.copy(Path(__file__).with_name('supervise.py'), root)
        (root/'pilot.mjs').write_text(DUMMY)
        (root/('first-ok' if mode == 'stale' else mode)).touch()
        r = subprocess.run(['nohup', sys.executable, '-B', '-c', RUN, mode], cwd=root,
                           capture_output=True, text=True, timeout=10)
        assert r.returncode == (0 if mode in ('finish','later','stage-one','stage-batch') else 1), r
        if not expected:
            assert reason in (r.stdout if mode.startswith('b-') else r.stderr) and not (root/'starts').exists(), r
        else:
            assert (root/'starts').read_text() == expected, r
            events = [json.loads(line) for line in r.stdout.splitlines()]
            done = events[-1]
            assert done['reason'] == reason, r
            if mode in ('drain', 'fatal', 'emergency', 'drain-deadline'):
                assert any(e['event'] == 'intake-stop' for e in events), r
            if mode in ('drain', 'fatal', 'isolated'):
                assert (root/'finished').read_text() == '0', r
                codes = sorted(e['code'] for e in events if e['event'] == 'exit')
                assert codes == {'drain': [0, 0], 'fatal': [0, 1], 'isolated': [0, 0, 0, 3]}[mode], r
            elif mode in ('emergency', 'drain-deadline'):
                assert not (root/'finished').exists(), r
                assert any(e['event'] == 'exit' and e['code'] == -15 for e in events), r
            if mode in ('memory','grace'):
                assert done['peak_kib'] == 48 * 1024**2, r
            if mode in ('memory','grace','cutoff','deadline'):
                children = (root/'children').read_text().split()
                assert len(children) == 2 * len(expected)
                assert not any(Path('/proc', pid).exists() for pid in children), children
        print(mode, 'PASS')
