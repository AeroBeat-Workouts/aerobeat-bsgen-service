"""python3 tempo-pilot.py <phase dir> old|tempo|flow: set which converter an unlaunched phase requires.

tempo is authoring de6eade (sv949); flow is f97b310 (sv949 plus t40nt).
The old check hashed the shared converter folder. The others hash the folder their own service tree loads.
The lookup namespace on the next line of pilot.mjs stays the same, so chart keys do not change.
Later phases copy pilot.mjs from the phase before, so this does nothing when the phase is already right.
"""
import sys
from pathlib import Path

OWN = "const source = await converterSourceHash();\nassert.equal(source, 'web-content-authoring@0.1.0+src.%s');\n"
CHECKS = {
    'old': ("const source = await converterSourceHash(new URL('../', import.meta.resolve('@aerobeat/web-content-authoring')).pathname);\n"
            "assert.equal(source, 'web-content-authoring@0.1.0+src.8f8e1bae60f2');\n"),
    'tempo': OWN % 'f52997db5450',
    'flow': OWN % 'e1c32695e458',
}


def switch(phase, to):
    want = CHECKS[to]
    if any((phase / n).exists() for n in ('supervise.pid', 'supervise.log', 'pilot-0.jsonl', 'spool')):
        raise SystemExit('phase already launched')
    path = phase / 'pilot.mjs'
    text = path.read_text()
    found = [check for check in CHECKS.values() for _ in range(text.count(check))]
    if len(found) != 1:
        raise SystemExit('unexpected pilot.mjs')
    if found[0] == want:
        return 'already'
    path.write_text(text.replace(found[0], want))
    return 'changed'


if __name__ == '__main__':
    print('pilot', sys.argv[2], switch(Path(sys.argv[1]), sys.argv[2]))
