"""python3 no-notes.py <phase dir>: two edits for the January 1, 2027 install, on the last ended phase.

Every later phase copies these files from the one before. Both change the pin: record the new one in watch-<spark>.pins.
1. gpu-split.mjs holds a short song without notes, so the run goes on (moe7z). The generator refuses such a song with
   "ValueError: no notes for Easy in a 14 s song". In a song of a minute or more that points to a generator fault, so it
   still ends the run. So does the tenth such song in a row. Install the upload reader and the scripts that accept the
   reason "no_notes" first.
2. pilot.mjs requires authoring 8ca49be: f97b310 plus one swing per hand per start in generated Flow (0qayo). The lookup
   namespace on the next line stays the same, so chart keys do not change. Link the service folder that loads it first.
"""
import sys
from pathlib import Path

EDITS = (
    ("// Eligible backfill only. Claim the real job at publication, not while staging:\n",
     "// Songs in a row without notes. Ten in a row point to a generator fault, so the tenth ends the run.\nlet noNotes = 0;\n\n"
     "// Eligible backfill only. Claim the real job at publication, not while staging:\n"),
    ("    throw Error(`Stage ${row.mapId}: ${out.code ?? 'generation_failed'}: ${failure || 'no failure detail'}${clocks}`);\n",
     r"""    const empty = out.code === 'generation_failed' && /^bsgen run failed: .*ValueError: (no notes for [^:]+ in a [1-5]?\d s song)\s*$/.exec(failure);
    if (empty && ++noNotes < 10) return {status:'held',mapId:row.mapId,reason:'no_notes',detail:empty[1]};
    throw Error(`Stage ${row.mapId}: ${out.code ?? 'generation_failed'}: ${failure || 'no failure detail'}${clocks}`);
"""),
    ("  return {status:'staged',mapId:row.mapId,dir};\n", "  noNotes = 0;\n  return {status:'staged',mapId:row.mapId,dir};\n"),
)

FLOW, SWING = ("assert.equal(source, 'web-content-authoring@0.1.0+src.%s');\n" % h for h in ('e1c32695e458', '42fbf7e27ed9'))


def patch(phase):
    if not Path(phase, 'supervise.log').read_text().splitlines()[-1].startswith('{"event": "done"'):
        raise SystemExit('phase has not ended')
    split, pilot = Path(phase, 'gpu-split.mjs'), Path(phase, 'pilot.mjs')
    text, check = split.read_text(), pilot.read_text()
    if 'no_notes' in text or any(text.count(old) != 1 for old, _ in EDITS) or check.count(FLOW) != 1:
        raise SystemExit('not the expected version')
    for old, new in EDITS:
        text = text.replace(old, new)
    split.write_text(text)
    pilot.write_text(check.replace(FLOW, SWING))


if __name__ == '__main__':
    patch(sys.argv[1])
