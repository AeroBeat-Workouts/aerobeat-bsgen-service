"""python3 no-notes.py <phase dir>: let gpu-split.mjs hold a short song without notes, so the run goes on (moe7z).

Run it on the last ended phase; every later phase copies gpu-split.mjs from the one before.
The generator refuses such a song with "ValueError: no notes for Easy in a 14 s song". In a song of a minute or more that
points to a generator fault, so it still ends the run. Install the upload reader and the scripts that accept the reason
"no_notes" first. gpu-split.mjs changes, so record the new pin in watch-<spark>.pins.
"""
import sys
from pathlib import Path

OLD = "    throw Error(`Stage ${row.mapId}: ${out.code ?? 'generation_failed'}: ${failure || 'no failure detail'}${clocks}`);\n"
NEW = r"""    const empty = out.code === 'generation_failed' && /^bsgen run failed: .*ValueError: (no notes for [^:]+ in a [1-5]?\d s song)\s*$/.exec(failure);
    if (empty) return {status:'held',mapId:row.mapId,reason:'no_notes',detail:empty[1]};
"""


def patch(phase):
    if not Path(phase, 'supervise.log').read_text().splitlines()[-1].startswith('{"event": "done"'):
        raise SystemExit('phase has not ended')
    path = Path(phase, 'gpu-split.mjs')
    text = path.read_text()
    if text.count(OLD) != 1 or 'no_notes' in text:
        raise SystemExit('gpu-split.mjs is not the expected version')
    path.write_text(text.replace(OLD, NEW + OLD))


if __name__ == '__main__':
    patch(sys.argv[1])
