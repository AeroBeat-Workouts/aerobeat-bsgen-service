import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';

export async function saveBase(root,{base,body}) {
  const {mapId,inputDigest,sourceVersionHash,packageSha256} = base;
  assert(['560f','6e83'].includes(mapId) && /^[a-f0-9]{64}$/.test(packageSha256));
  const bundle = JSON.parse(gunzipSync(body));
  assert.equal(bundle.audioManifest.musicalAnalysis.algorithmVersion,'1.0.0');
  assert.equal(Object.keys(bundle.packages).length,5);
  const dir = join(root,mapId,packageSha256);
  await mkdir(dir,{recursive:true,mode:0o700});
  await writeFile(join(dir,'base.json.gz'),body,{flag:'wx',mode:0o600,flush:true});
  return {status:'captured',mapId,inputDigest,sourceVersionHash,packageSha256};
}
