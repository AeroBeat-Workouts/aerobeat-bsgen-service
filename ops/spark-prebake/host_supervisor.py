"""Run once per Spark before launching phases. Never reset the baseline on join.
SPARK=d python3 -Bu host_supervisor.py [--cpu-phase /existing/live/cpu]
The host STOP latches intake off; use fresh phase directories after a drain.
"""
import argparse
import fcntl
import json
import os
from pathlib import Path
import select
import signal
import socket
import time

from supervise import available, GIB_KB, TRIP_KB, log

MIN_FREE = 100 * GIB_KB


def control(spark):
    return Path.home() / 'aerobeat-prebake' / f'host-{spark}'


def register(spark, kind):
    if os.environ['SPARK'] != spark:
        raise ValueError('wrong Spark window')
    conn = socket.socket(socket.AF_UNIX, socket.SOCK_SEQPACKET)
    conn.settimeout(2)
    conn.connect(str(control(spark) / 'guard.sock'))
    conn.sendall(json.dumps([kind, str(Path.cwd())]).encode())
    reply = conn.recv(64)
    if not reply.isdigit():
        raise RuntimeError('host refused admission')
    return conn, int(reply)


def legacy_baseline(phase, spark, lock):
    pid = int((phase / 'supervise.pid').read_text())
    proc = Path('/proc') / str(pid)
    args = (proc / 'cmdline').read_bytes().split(b'\0')
    with (phase / 'supervise.log').open() as stream:
        start = next(row for row in map(json.loads, stream) if row.get('event') == 'start')
    baseline = start['baseline_kib']
    if (not (proc / 'cwd').samefile(phase) or not (proc / 'fd/8').samefile(lock)
            or 'FLOCK ADVISORY WRITE' not in ' '.join((proc / 'fdinfo/8').read_text().split())
            or b'supervise.py' not in args or args[-3] not in (b'inspect', b'repair')
            or json.loads((phase / 'window.json').read_text())['spark'] != spark
            or (phase / 'STOP').exists() or start['pid'] != pid
            or start['trip_kib'] != TRIP_KB or type(baseline) is not int or baseline <= 0):
        raise ValueError('cannot establish existing CPU baseline')
    return baseline


def guard(spark, cpu, old_lock):
    root = control(spark)
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    singleton = (root / 'guard.lock').open('a')
    fcntl.flock(singleton, fcntl.LOCK_EX | fcntl.LOCK_NB)
    stop = root / 'STOP'
    if stop.exists():
        raise SystemExit('host STOP latched')
    # Do not allow a legacy, unregistered launch beside managed phases.
    legacy = old_lock.open('a')
    if cpu:
        baseline = legacy_baseline(cpu, spark, old_lock)
    else:
        fcntl.flock(legacy, fcntl.LOCK_EX | fcntl.LOCK_NB)
        baseline = available()
        if baseline < MIN_FREE:
            raise SystemExit('insufficient host headroom')
    endpoint = root / 'guard.sock'
    endpoint.unlink(missing_ok=True)
    server = socket.socket(socket.AF_UNIX, socket.SOCK_SEQPACKET)
    server.bind(str(endpoint))
    server.listen(4)
    clients = {}
    phases = {'cpu': cpu} if cpu else {}
    stopping = draining = False

    def shutdown(*_):
        nonlocal stopping
        stopping = True

    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, shutdown)
    log('host-start', spark=spark, baseline_kib=baseline, trip_kib=TRIP_KB)
    next_log = peak = 0
    try:
        while True:
            ready, _, _ = select.select([server, *clients], [], [], 0.2)
            free = available()
            delta = baseline - free
            peak = max(peak, delta)
            if time.monotonic() >= next_log or delta >= TRIP_KB:
                log('host-memory', available_kib=free, delta_kib=delta, peak_kib=peak,
                    classes=list(phases))
                next_log = time.monotonic() + 10
            if delta >= TRIP_KB or (spark == 'b' and free <= 18 * GIB_KB):
                raise RuntimeError('host memory trip')
            if stopping or stop.exists() or (spark == 'b' and (free <= 20 * GIB_KB or any(
                    (phase / 'APEX-PRECHECK').exists() for phase in phases.values()))):
                if not draining:
                    draining = True
                    stop.touch()
                    for phase in phases.values():
                        (phase / 'STOP').touch()
                stopping = True
                if not phases:
                    return
            if cpu:
                try:
                    fcntl.flock(legacy, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    pass
                else:
                    cpu = None
                    del phases['cpu']
            for conn in ready:
                if conn is server:
                    peer, _ = server.accept()
                    peer.setblocking(False)
                    clients[peer] = None
                    continue
                kind = clients[conn]
                try:
                    data = conn.recv(8192)
                    if kind and data == b'poll':
                        conn.send(b'ok')
                        continue
                    if kind and data == b'trip':
                        raise RuntimeError('phase memory trip')
                    if not kind and data and not stopping:
                        name, directory = json.loads(data)
                        phase = Path(directory)
                        if (name in ('cpu', 'gpu', 'verifier') and name not in phases
                                and phase.is_absolute() and phase.is_dir()
                                and phase not in phases.values() and not (phase / 'STOP').exists()
                                and free >= MIN_FREE):
                            conn.send(str(baseline).encode())
                            clients[conn] = name
                            phases[name] = phase
                            log('admit', kind=name, phase=str(phase), available_kib=free)
                            continue
                except (OSError, ValueError, TypeError):
                    pass
                conn.close()
                del clients[conn]
                if kind:
                    del phases[kind]
                    log('leave', kind=kind)
    finally:
        # Write every STOP even if one directory is unavailable. EOF also
        # makes each connected supervisor clean up its own process groups.
        for path in [stop, *(p / 'STOP' for p in phases.values())]:
            try:
                path.touch()
            except OSError:
                log('stop-write-failed', path=str(path))
        for conn in clients:
            conn.close()
        server.close()
        endpoint.unlink(missing_ok=True)
        log('host-stop', peak_kib=peak)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cpu-phase', type=Path)
    args = parser.parse_args()
    spark = os.environ['SPARK']
    if spark not in ('a', 'b', 'c', 'd'):
        parser.error('invalid Spark')
    guard(spark, args.cpu_phase, Path(f'/tmp/aerobeat-spark{spark}-prebake.lock'))
