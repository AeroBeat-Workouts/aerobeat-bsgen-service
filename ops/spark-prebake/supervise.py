"""One-shot Linux supervisor. Requires separate launch approval.
Atomic window.json updates may extend intake before expiry, never after STOP.
Workers check STOP and the same intake cutoff before each claim.
"""
import ctypes
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import time

ET = timezone(timedelta(hours=-5))  # winter ET
START = INTAKE = TERM = KILL = 0
SPARK = None


def refresh_window(now):
    global START, INTAKE, TERM, KILL, SPARK
    if INTAKE and now >= INTAKE:
        return  # expired windows cannot be revived
    window = json.loads(Path('window.json').read_text())
    start, intake, spark = window['start'], window['intake'], window['spark']
    if (type(start) is not int or type(intake) is not int or spark not in ('a', 'b', 'c', 'd')
            or not 0 < start < intake <= now + 24 * 3600
            or (SPARK and (spark != SPARK or start != START))):
        raise ValueError('invalid launch window')
    START, SPARK = start, spark
    if intake != INTAKE:
        INTAKE, TERM, KILL = intake, intake + 900, intake + 960
        log('intake-deadline', spark=spark, epoch=intake)

GIB_KB = 1024 ** 2
TRIP_KB = 48 * GIB_KB  # leave 16 GiB for bursts between samples and shutdown


def available():
    with open('/proc/meminfo') as info:
        for line in info:
            if line.startswith('MemAvailable:'):
                _, value, units = line.split()
                if units == 'kB' and int(value) > 0:
                    return int(value)
    raise RuntimeError('MemAvailable unavailable')


def log(event, **fields):
    try:
        print(json.dumps(dict(event=event, et=datetime.now(ET).isoformat(), **fields)), flush=True)
    except OSError:
        pass  # a full log volume must not interrupt cleanup


def signal_groups(groups, sig):
    for pgid in groups.copy():
        try:
            os.killpg(pgid, sig)
        except ProcessLookupError:
            groups.remove(pgid)


def reap(workers):
    # Subreaper collects grandchildren even if node exits before its children.
    while True:
        try:
            pid, status = os.waitpid(-1, os.WNOHANG)
        except ChildProcessError:
            return False
        if not pid:
            return True
        if pid in workers:
            workers[pid].returncode = os.waitstatus_to_exitcode(status)
            log('exit', pid=pid, code=workers[pid].returncode)


def cleanup(workers, groups, grace, memory_trip):
    signal_groups(groups, signal.SIGTERM)
    deadline = time.monotonic() + grace
    while reap(workers):
        signal_groups(groups, 0)
        if time.monotonic() >= deadline or time.time() >= KILL - 5:
            break
        try:
            if memory_trip():
                break
        except (OSError, RuntimeError, ValueError):
            break  # no reliable memory reading: skip the grace period
        time.sleep(0.1)
    else:
        return
    # Also kill direct adoptees that started their own session. Re-scan as
    # intermediate parents die; unreaped child PIDs cannot be reused.
    until = time.monotonic() + 4
    while reap(workers):
        signal_groups(groups, signal.SIGKILL)
        children = Path('/proc/thread-self/children').read_text().split()
        for pid in children:
            try:
                os.kill(int(pid), signal.SIGKILL)
            except ProcessLookupError:
                pass
        if time.monotonic() >= until:
            raise RuntimeError(f'cleanup incomplete: {children}')
        time.sleep(0.05)


def main(cpu_args=(), *, managed=False):
    global TERM, KILL
    verifier = list(cpu_args) == ['verifier']
    family = list(cpu_args) == ['family', 'player']
    if not verifier and not family and cpu_args and (len(cpu_args) != 2 or cpu_args[0] not in ('inspect', 'repair', 'stage', 'upload')
                     or cpu_args[1] not in ('daily', 'popular', 'rest')):
        raise SystemExit('invalid CPU arguments')
    stopped = False

    def stop(*_):
        nonlocal stopped
        stopped = True

    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, stop)
    refresh_window(time.time())
    if family and SPARK != 'd':
        raise SystemExit('player family requires Spark D')
    if not START <= time.time() < INTAKE:
        raise SystemExit('outside launch window')
    marker = Path('first-ok')
    if marker.exists():
        raise SystemExit('stale first-ok')
    if ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0):  # PR_SET_CHILD_SUBREAPER
        raise OSError(ctypes.get_errno(), 'cannot adopt descendants')
    host = None
    if managed:
        from host_supervisor import register
        kind = 'verifier' if verifier or cpu_args[:1] == ['upload'] else 'cpu' if cpu_args else 'gpu'
        host, baseline = register(SPARK, kind)
    else:
        baseline = available()  # imported offline runner only
    with open('supervise.pid', 'x') as f:  # persistent one-shot latch
        print(os.getpid(), file=f)
    log('start', pid=os.getpid(), baseline_kib=baseline, trip_kib=TRIP_KB)
    workers, groups = {}, set()
    peak = next_log = 0

    def memory_trip():
        nonlocal peak, next_log
        try:
            free = available()
            if host:
                host.sendall(b'trip' if baseline - free >= TRIP_KB else b'poll')
                if host.recv(16) != b'ok':
                    raise RuntimeError('lost host supervisor')
        except (OSError, RuntimeError, ValueError):
            if host:
                Path('STOP').touch()
                try:
                    host.sendall(b'trip')
                except OSError:
                    pass
            return True
        delta = baseline - free
        peak = max(peak, delta)
        if time.monotonic() >= next_log or delta >= TRIP_KB:
            log('memory', available_kib=free, delta_kib=delta, peak_kib=peak)
            next_log = time.monotonic() + 10
        if SPARK == 'b':
            if free <= 18 * GIB_KB:
                return True
            if free <= 20 * GIB_KB or Path('APEX-PRECHECK').exists():
                Path('STOP').touch(exist_ok=True)
        return delta >= TRIP_KB

    reason = 'error'
    draining = failed = False
    index = 0
    try:
        while True:
            if memory_trip():
                reason = 'memory'
                break
            alive = reap(workers)
            signal_groups(groups, 0)
            failed = failed or any(p.returncode not in (None, 0) for p in workers.values())
            proven = not cpu_args and marker.is_file()
            if failed and cpu_args:
                reason = 'worker-failure'
                break
            # Before first-ok only a clean all-held exit can pass the slot onward.
            ready = index == 0 if cpu_args else index < 4 and (proven or (not alive and not failed))
            if not cpu_args and (os.environ.get('IQ566_STAGE_ONE') == 'a' or 'IQ566_STAGE_BATCH' in os.environ):
                ready = ready and index == 0
            if managed and ready and not cpu_args:
                # Serial by default; raise concurrency explicitly after proof.
                slots = Path('gpu-slots')
                limit = int(slots.read_text()) if slots.exists() else 1
                if not 1 <= limit <= 4:
                    raise ValueError('invalid GPU slot count')
                ready = sum(p.returncode is None for p in workers.values()) < limit
            now = time.time()
            if not draining:
                refresh_window(now)
            if (now >= INTAKE or (managed and stopped)) and not draining:
                Path('STOP').touch(exist_ok=True)
            if (stopped and not managed) or now < START or now >= TERM:
                reason = 'deadline' if now >= TERM else 'stop'
                break
            if not draining and Path('STOP').exists():
                draining = True
                TERM, KILL = min(TERM, now + 900), min(KILL, now + 960)
                log('intake-stop', term=TERM, kill=KILL)
            if ready and now < INTAKE and not draining:
                if managed and available() < 100 * GIB_KB:
                    if not alive:
                        reason = 'insufficient-headroom'
                        break
                    time.sleep(0.2)
                    continue
                command = (['node', 'verifier.mjs'] if verifier else
                           ['node', '--max-old-space-size=1024', 'cpu.mjs', *cpu_args]
                           if cpu_args else ['node', 'pilot.mjs', str(index)])
                p = subprocess.Popen(command, stdin=subprocess.DEVNULL, start_new_session=True)
                workers[p.pid] = p
                groups.add(p.pid)
                log('launch', index=index, pgid=p.pid)
                index += 1  # Never reuse a partition, even after failure or PID reuse.
            elif not alive or all(p.returncode is not None for p in workers.values()):
                reason = 'complete' if cpu_args or proven else 'no-first-ok'
                if failed:
                    reason = 'worker-failure'
                elif draining:
                    reason = 'intake-stop'
                break
            time.sleep(0.2)
    finally:
        cleanup(workers, groups, 45 if reason == 'deadline' else 1, memory_trip)
        log('done', reason=reason, peak_kib=peak)
    return 0 if reason == 'complete' else 1


if __name__ == '__main__':
    os.chdir(Path(__file__).resolve().parent)
    raise SystemExit(main(sys.argv[1:], managed=True))
