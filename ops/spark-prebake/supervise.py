"""One-shot Linux supervisor for the December 21 pilot only.
Requires separate launch approval. Workers must check STOP and the 5:45 PM ET
intake cutoff before each claim. A fatal worker exit is not a drain request.
"""
import ctypes
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import signal
import subprocess
import time

ET = timezone(timedelta(hours=-5))  # December 21 only
START, INTAKE, TERM, KILL = [datetime(2026, 12, 21, 17, m, tzinfo=ET).timestamp()
                             for m in (0, 45, 54, 55)]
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


def main():
    stopped = False

    def stop(*_):
        nonlocal stopped
        stopped = True

    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, stop)
    if not START <= time.time() < INTAKE:
        raise SystemExit('outside December 21 launch window')
    marker = Path('first-ok')
    if marker.exists():
        raise SystemExit('stale first-ok')
    if ctypes.CDLL(None, use_errno=True).prctl(36, 1, 0, 0, 0):  # PR_SET_CHILD_SUBREAPER
        raise OSError(ctypes.get_errno(), 'cannot adopt descendants')
    baseline = available()
    with open('supervise.pid', 'x') as f:  # persistent one-shot latch
        print(os.getpid(), file=f)
    log('start', pid=os.getpid(), baseline_kib=baseline, trip_kib=TRIP_KB)
    workers, groups = {}, set()
    peak = next_log = 0

    def memory_trip():
        nonlocal peak, next_log
        free = available()
        delta = baseline - free
        peak = max(peak, delta)
        if time.monotonic() >= next_log or delta >= TRIP_KB:
            log('memory', available_kib=free, delta_kib=delta, peak_kib=peak)
            next_log = time.monotonic() + 10
        return delta >= TRIP_KB

    reason = 'error'
    draining = False
    try:
        while True:
            if memory_trip():
                reason = 'memory'
                break
            alive = reap(workers)
            signal_groups(groups, 0)
            if any(p.returncode not in (None, 0) for p in workers.values()):
                reason = 'worker-failure'
                break
            index = len(workers)
            ready = index == 0 or (index < 4 and marker.is_file())
            now = time.time()
            if stopped or now < START or now >= TERM:
                reason = 'deadline' if now >= TERM else 'stop'
                break
            if not draining and Path('STOP').exists():
                draining = True
                log('intake-stop')
            if ready and now < INTAKE and not draining:
                p = subprocess.Popen(['node', 'pilot.mjs', str(index)],
                                     stdin=subprocess.DEVNULL, start_new_session=True)
                workers[p.pid] = p
                groups.add(p.pid)
                log('launch', index=index, pgid=p.pid)
            elif not alive or all(p.returncode is not None for p in workers.values()):
                reason = 'complete' if marker.is_file() else 'no-first-ok'
                if draining:
                    reason = 'intake-stop'
                break
            time.sleep(0.2)
    finally:
        cleanup(workers, groups, 45 if reason == 'deadline' else 1, memory_trip)
        log('done', reason=reason, peak_kib=peak)
    return 0 if reason == 'complete' else 1


if __name__ == '__main__':
    os.chdir(Path(__file__).resolve().parent)
    raise SystemExit(main())
