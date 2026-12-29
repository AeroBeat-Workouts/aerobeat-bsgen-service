"""python3 error-tail.py <phase dir>: keep the whole generator error in an unlaunched phase's log.

gpu-split.mjs cut every failure to its first 400 characters, which dropped the exception at the end of
a generator crash. The service already limits that text to 2,000 characters. Other failures stay at 400.
Later phases copy gpu-split.mjs from the phase before, so this does nothing when it is already right.
"""
import sys
from pathlib import Path

OLD = ".replace(/[\\r\\n]+/g,' ').slice(0,400);"
NEW = ".replace(/[\\r\\n]+/g,' ').slice(0,/^bsgen run failed: /.test(String(message)) ? 2100 : 400);"


def patch(phase):
    if any((phase / n).exists() for n in ('supervise.pid', 'supervise.log', 'pilot-0.jsonl', 'spool')):
        raise SystemExit('phase already launched')
    path = phase / 'gpu-split.mjs'
    text = path.read_text()
    if (text.count(OLD), text.count(NEW)) == (0, 1):
        return 'already'
    if (text.count(OLD), text.count(NEW)) != (1, 0):
        raise SystemExit('unexpected gpu-split.mjs')
    path.write_text(text.replace(OLD, NEW))
    return 'changed'


if __name__ == '__main__':
    print('error tail', patch(Path(sys.argv[1])))
