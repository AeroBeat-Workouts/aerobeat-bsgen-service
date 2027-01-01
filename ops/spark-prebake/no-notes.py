"""python3 no-notes.py <phase dir>: let gpu-split.mjs hold a short song without notes, so the run goes on (moe7z).

Run it on the last ended phase; every later phase copies gpu-split.mjs from the one before.
The generator refuses such a song with "ValueError: no notes for Easy in a 14 s song". In a song of a minute or more that
points to a generator fault, so it still ends the run. So does the tenth such song in a row. Install the upload reader and the scripts that accept the reason
"no_notes" first. gpu-split.mjs changes, so record the new pin in watch-<spark>.pins.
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


def patch(phase):
    if not Path(phase, 'supervise.log').read_text().splitlines()[-1].startswith('{"event": "done"'):
        raise SystemExit('phase has not ended')
    path = Path(phase, 'gpu-split.mjs')
    text = path.read_text()
    if 'no_notes' in text or any(text.count(old) != 1 for old, _ in EDITS):
        raise SystemExit('gpu-split.mjs is not the expected version')
    for old, new in EDITS:
        text = text.replace(old, new)
    path.write_text(text)


if __name__ == '__main__':
    patch(sys.argv[1])
