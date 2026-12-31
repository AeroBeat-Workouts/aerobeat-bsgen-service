// Run inside a patched phase copy, beside ../service: node --test keep-zip.test.mjs
// Use a copy, never a real phase folder: an extra .mjs file changes the pin. Point HOME at a temp folder, because
// gpu-split.offline.mjs would otherwise save its fake song in the real ZIP folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const text = await readFile(new URL('./gpu-split.mjs',import.meta.url),'utf8');
const body = text.match(/async function keepZip[\s\S]*?\n}\n/)[0];
const load = async home => {
  const [fs,os,path] = await Promise.all(['node:fs/promises','node:os','node:path'].map(x=>import(x)));
  return new Function('access','appendFile','mkdir','rename','writeFile','homedir','join',`${body}; return keepZip;`)(
    fs.access,fs.appendFile,fs.mkdir,fs.rename,fs.writeFile,()=>home,path.join);
};
const archive = Buffer.from('zip bytes'), sha = createHash('sha256').update(archive).digest('hex');
const row = {mapId:'abc',sourceVersionHash:'a'.repeat(40),inputDigest:sha};

test('saves the exact ZIP once, with one index line', async () => {
  const home = await mkdtemp(join(tmpdir(),'keep-zip-'));
  try {
    const keep = await load(home), dir = join(home,'aerobeat-original-zips');
    await keep(archive,row); await keep(archive,row);
    assert.deepEqual((await readdir(dir)).sort(),[`${row.sourceVersionHash}.zip`,'index.jsonl']);
    assert.deepEqual(await readFile(join(dir,`${row.sourceVersionHash}.zip`)),archive);
    assert.deepEqual(JSON.parse(await readFile(join(dir,'index.jsonl'),'utf8')),{id:'abc',hash:row.sourceVersionHash,bytes:archive.length,sha256:sha});
  } finally { await rm(home,{recursive:true}); }
});

test('a failed save does not throw', async () => {
  const home = await mkdtemp(join(tmpdir(),'keep-zip-'));
  try {
    await writeFile(join(home,'aerobeat-original-zips'),'a file where the folder should be');
    await (await load(home))(archive,row);
  } finally { await rm(home,{recursive:true}); }
});
