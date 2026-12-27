"""python3 tempo-pilot.py <phase dir> tempo|old: set which converter an unlaunched phase requires (sv949).

The old check hashed the shared converter folder. The tempo check hashes the folder its own service tree loads.
The lookup namespace on the next line of pilot.mjs stays the same, so chart keys do not change.
Later phases copy pilot.mjs from the phase before, so this does nothing when the phase is already right.
"""
import sys
from pathlib import Path

OLD = ("const source = await converterSourceHash(new URL('../', import.meta.resolve('@aerobeat/web-content-authoring')).pathname);\n"
       "assert.equal(source, 'web-content-authoring@0.1.0+src.8f8e1bae60f2');\n")
NEW = ("const source = await converterSourceHash();\n"
       "assert.equal(source, 'web-content-authoring@0.1.0+src.f52997db5450');\n")


def switch(phase, to):
    have, want = {'tempo': (OLD, NEW), 'old': (NEW, OLD)}[to]
    if any((phase / n).exists() for n in ('supervise.pid', 'supervise.log', 'pilot-0.jsonl', 'spool')):
        raise SystemExit('phase already launched')
    path = phase / 'pilot.mjs'
    text = path.read_text()
    if (text.count(have), text.count(want)) == (0, 1):
        return 'already'
    if (text.count(have), text.count(want)) != (1, 0):
        raise SystemExit('unexpected pilot.mjs')
    path.write_text(text.replace(have, want))
    return 'changed'


if __name__ == '__main__':
    print('pilot', sys.argv[2], switch(Path(sys.argv[1]), sys.argv[2]))
