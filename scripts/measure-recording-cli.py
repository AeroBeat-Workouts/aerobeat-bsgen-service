#!/usr/bin/env python3
"""Private container wrapper for actual one-shot CLI resource measurement.

Usage: python measure-recording-cli.py OUTPUT_JSON NODE SCRIPT [ARGS...]
Pass stdin/stdout/stderr through unchanged. OUTPUT_JSON must be a private mounted
scratch path. No media, identity, environment or arguments are recorded here.
"""
import json
from pathlib import Path
import resource
import subprocess
import sys
import time


def main():
    if len(sys.argv) < 4:
        raise SystemExit('Usage: measure-recording-cli.py OUTPUT_JSON EXECUTABLE SCRIPT [ARGS...]')
    started = time.monotonic()
    process = subprocess.run(sys.argv[2:], check=False)
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    peak = Path('/sys/fs/cgroup/memory.peak')
    output = {
        'schemaVersion': 1,
        'scope': 'actual one-shot CLI child with its Python/ffmpeg descendants; no Docker startup',
        'wallSec': time.monotonic() - started,
        'exitCode': process.returncode,
        'childUserCpuSec': usage.ru_utime,
        'childSystemCpuSec': usage.ru_stime,
        'childrenCumulativePeakRssKiB': usage.ru_maxrss,
        'rssMeaning': 'Linux RUSAGE_CHILDREN ru_maxrss maximum child high-water RSS, not simultaneous process sum',
        'cgroupMemoryPeakBytes': int(peak.read_text()) if peak.exists() else None,
        'cgroupMeaning': 'actual container cgroup memory.peak read after CLI; includes accounted cache and wrapper',
    }
    Path(sys.argv[1]).write_text(json.dumps(output, indent=2, allow_nan=False))
    raise SystemExit(process.returncode if process.returncode >= 0 else 128 - process.returncode)


if __name__ == '__main__':
    main()
