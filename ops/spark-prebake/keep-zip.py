"""python3 keep-zip.py <phase dir>: let gpu-split.mjs keep each song's source ZIP for its original BeatSaver chart (da54-5h2).

Run it on the last ended phase; every later phase copies gpu-split.mjs from the one before.
The ZIP goes to ~/aerobeat-original-zips/<version hash>.zip, with one line in index.jsonl: id, hash, bytes, sha256.
Backend3's offline builder makes the original from it later. A failed save is logged and never fails the song.
gpu-split.mjs changes, so record the new pin in watch-<spark>.pins.
"""
import sys
from pathlib import Path

EDITS = (
    ("import {readFile} from 'node:fs/promises';\n",
     """import {access,appendFile,mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
"""),
    ("import {activeId,keyedClaim} from './keyed-claim.mjs';\n",
     """import {activeId,keyedClaim} from './keyed-claim.mjs';

// Keep the verified source ZIP, so the mapper's original chart can be built later without a second download.
// Whatever goes wrong here must not fail the song.
async function keepZip(archive,row) {
  try {
    const dir = join(homedir(),'aerobeat-original-zips'), zip = join(dir,`${row.sourceVersionHash}.zip`);
    if (await access(zip).then(()=>true,()=>false)) return;
    await mkdir(dir,{recursive:true,mode:0o700});
    await writeFile(`${zip}.part`,archive,{mode:0o600});
    await appendFile(join(dir,'index.jsonl'),JSON.stringify({id:row.mapId,hash:row.sourceVersionHash,bytes:archive.length,sha256:row.inputDigest})+'\\n',{mode:0o600});
    await rename(`${zip}.part`,zip);
  } catch (error) { console.log(JSON.stringify({event:'keep-zip-failed',mapId:row.mapId,code:String(error?.code ?? error)})); }
}
"""),
    ("      assert.equal(createHash('sha256').update(archive).digest('hex'),row.inputDigest);\n",
     """      assert.equal(createHash('sha256').update(archive).digest('hex'),row.inputDigest);
      await keepZip(archive,row);
"""),
)


def patch(phase):
    if not (phase / 'supervise.log').read_text().splitlines()[-1].startswith('{"event": "done"'):
        raise SystemExit('phase has not ended')
    path = phase / 'gpu-split.mjs'
    text = path.read_text()
    if all(text.count(new) == 1 for _, new in EDITS):
        return 'already'
    if 'keepZip' in text or any(text.count(old) != 1 for old, _ in EDITS):
        raise SystemExit('unexpected gpu-split.mjs')
    for old, new in EDITS:
        text = text.replace(old, new)
    path.write_text(text)
    return 'changed'


if __name__ == '__main__':
    print('keep zip', patch(Path(sys.argv[1])))
