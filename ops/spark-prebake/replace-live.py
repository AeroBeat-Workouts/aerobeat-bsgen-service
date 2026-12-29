"""python3 replace-live.py <phase dir>: let an unlaunched phase stage nine named songs that are already live.

Staging refuses any song with a chart in the catalog. bb75 approved rebuilding these nine on Dec 29, 2026.
Only that check is skipped, and only for them. Staging still writes local files only; the uploader's own
allowlist decides whether live records are replaced. Later phases copy gpu-split.mjs, so this runs once.
"""
import sys
from pathlib import Path

IDS = ['aa3', 'af9', '29be2', '2b4e6', '5666f', 'b7aa', 'c7b2', 'e7c1', '1bf76']
OLD = "\n  assert.equal(await catalog.getChart(chartKey(intermediateKey,converterFingerprint(converter))),null);\n"
NEW = f"\n  if (!{IDS}.includes(row.mapId)){OLD[2:]}"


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
    print('replace live', patch(Path(sys.argv[1])))
