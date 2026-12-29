"""python3 replace-live.py <phase dir>: let an unlaunched phase stage nine named songs that are already live.

Staging refuses any song with a chart in the catalog. bb75 approved rebuilding these nine on Dec 29, 2026.
For them only, that check is skipped and finished queue jobs are ignored. Staging still writes local files only; the uploader's own
allowlist decides whether live records are replaced. Later phases copy gpu-split.mjs, so this runs once.
"""
import sys
from pathlib import Path

IDS = ['aa3', 'af9', '29be2', '2b4e6', '5666f', 'b7aa', 'c7b2', 'e7c1', '1bf76']
LIVE = f"{IDS}.includes(row.mapId)"
CHANGES = [
    ("\n  assert.equal(await catalog.getChart(chartKey(intermediateKey,converterFingerprint(converter))),null);\n",
     f"\n  if (!{LIVE}) assert.equal(await catalog.getChart(chartKey(intermediateKey,converterFingerprint(converter))),null);\n"),
    # Their first, finished job stays in the queue table beside the new one, and activeId wants exactly one.
    ("\n  const id = await activeId(pin,recipe,query);\n",
     f"\n  const id = await activeId(pin,recipe,!{LIVE} ? query : async c=>{{\n"
     "    const r = await query({...c,Limit:10});\n"
     "    return {...r,Items:r.Items?.filter(job=>job.state!=='done')};\n  });\n"),
]


def patch(phase):
    if any((phase / n).exists() for n in ('supervise.pid', 'supervise.log', 'pilot-0.jsonl', 'spool')):
        raise SystemExit('phase already launched')
    path = phase / 'gpu-split.mjs'
    text = path.read_text()
    found = [(text.count(old), text.count(new)) for old, new in CHANGES]
    if found == [(0, 1), (0, 1)]:
        return 'already'
    if found != [(1, 0), (1, 0)]:
        raise SystemExit('unexpected gpu-split.mjs')
    for old, new in CHANGES:
        text = text.replace(old, new)
    path.write_text(text)
    return 'changed'


if __name__ == '__main__':
    print('replace live', patch(Path(sys.argv[1])))
