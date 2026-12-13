"""Spark-local check before a new catalog lease. Exit 1 means yield."""
import os
from pathlib import Path
import subprocess
import sys
import time

import psutil

ROOT = Path.home() / 'aerobeat-prebake'


def permitted():
    try:
        return (not (ROOT / 'busy').exists() and
                0 <= time.time() - (ROOT / 'claim-ok').stat().st_mtime < 150)
    except FileNotFoundError:
        return False


def foreign_load():
    # Count workers and all of their children as catalog, including CUDA processes.
    owned = {os.getpid()}
    for p in psutil.process_iter(['name']):
        if p.info['name'] != 'node':
            continue
        try:
            if (Path(p.cwd()) == ROOT / 'src/aerobeat-vendor-aws' and
                    p.cmdline()[1:] in (['src/worker-idle.js'], ['src/worker.js'])):
                owned.add(p.pid)
                owned.update(child.pid for child in p.children(recursive=True))
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue
    gpu = subprocess.check_output(['nvidia-smi', '--query-compute-apps=pid',
                                   '--format=csv,noheader'], text=True, timeout=5)
    if set(map(int, gpu.split())) - owned:
        return 'foreign GPU'
    # Ignore kernel threads and normal daemon noise. 100% is one CPU core.
    others = [p for p in psutil.process_iter(['cmdline'])
              if p.pid not in owned and p.info['cmdline']]
    for p in others:
        try:
            p.cpu_percent()
        except psutil.NoSuchProcess:
            pass
    time.sleep(1)
    cpu = 0
    for p in others:
        try:
            cpu += p.cpu_percent()
        except psutil.NoSuchProcess:
            pass
    if cpu >= 25:
        return f'foreign CPU {cpu:.0f}%'
    return None


if __name__ == '__main__':
    if not permitted():
        sys.exit('claim unavailable or busy lock')
    reason = foreign_load()
    if reason or not permitted():
        sys.exit(reason or 'claim unavailable or busy lock')
