"""Read-only. python3 late-proof.py <song.ready folder>: is the base's final note in every variant?"""
import gzip
import json
import sys
from pathlib import Path

root = Path(sys.argv[1])
m = json.loads((root / 'manifest').read_text().split('\n', 1)[1])
index = {o['key']: i for i, o in enumerate(m['objects'])}
load = lambda key: json.loads(gzip.decompress((root / f'{index[key]}.bin').read_bytes()))


def charts(bundle):
    out = {}
    for p in bundle['packages']:
        t = p['package']['song']['timing']
        segs = sorted(t['tempoSegments'], key=lambda s: s['startBeat'])
        def sec(beat):
            total = t.get('anchorMs', 0) / 1000
            for i, s in enumerate(segs):
                if beat <= s['startBeat']:
                    break
                stop = segs[i + 1]['startBeat'] if i + 1 < len(segs) else float('inf')
                total += (min(beat, stop) - s['startBeat']) * 60 / s['bpm']
            return total
        for c in p['package']['charts']:
            out[p['difficulty'], c['mode']] = [(sec(b.get('end', b['start'])), b) for b in c['beats']]
    return out


base = load(m['baseBlobKey'])
am = base['audioManifest']
end = am['sourceDurationSeconds'] + am['edits'].get('leadSeconds', 0)
source = charts(base)
late = {k: [b for t, b in v if t > end] for k, v in source.items()}
last = max(t for v in source.values() for t, _ in v)
variants = [r for r in m['records'] if r.get('selectedMusicalProfile')]
missing = []
for r in variants:
    got = charts(load(r['packageBlobKey']))
    for k, notes in late.items():
        have = [b for _, b in got[k]]
        missing += [(r['selectedMusicalProfile'], k, b['start']) for b in notes if b not in have]
print(json.dumps(dict(song=m['pin']['mapId'], audioEnd=round(end, 3), lastNote=round(last, 3), lateMs=round((last - end) * 1000, 1),
                      lateNotes=sum(map(len, late.values())), variants=len(variants), missing=len(missing))))
for x in missing[:10]:
    print('missing', x)
