// Real decoder + pure analyzer boundary; no model execution or GPU required.
// Run with ANALYZER_PATH=<approved pure file> ANALYZER_PYTHON=<numpy/soundfile python>.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, writeFile, mkdir, copyFile, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createLocalComputeRunner } from '../src/local/compute-runner.js';

const python = process.env.ANALYZER_PYTHON;
const analyzer = process.env.ANALYZER_PATH;
test('real original WAV analysis uses explicit pure file without model imports; legacy fallback remains', { skip: !python || !analyzer ? 'set ANALYZER_PYTHON and ANALYZER_PATH for real CPU test' : false }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'aerobeat-pure-analyzer-'));
  try {
    // This executable installs an import guard inside the SAME subprocess that
    // executes production decoding and analysis, not in the parent test process.
    const guardedPython = join(root, 'guarded-python');
    await writeFile(guardedPython, `#!${resolve(python)}
import importlib.abc, sys
class NoModels(importlib.abc.MetaPathFinder):
    def find_spec(self, fullname, path=None, target=None):
        if fullname.split('.')[0] in {'torch','bsgen','transformers','safetensors','huggingface_hub'}:
            raise AssertionError('model import forbidden: ' + fullname)
sys.meta_path.insert(0, NoModels())
assert sys.argv[1] == '-c'
code = sys.argv[2]
sys.argv = ['-c'] + sys.argv[3:]
exec(code)
assert not any(k.split('.')[0] in {'torch','bsgen','transformers','safetensors','huggingface_hub'} for k in sys.modules)
`);
    await chmod(guardedPython, 0o755);
    const rate = 8000, count = 2000;
    const pcm = Buffer.alloc(44 + count * 4);
    pcm.write('RIFF'); pcm.writeUInt32LE(pcm.length - 8, 4); pcm.write('WAVEfmt ', 8);
    pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22);
    pcm.writeUInt32LE(rate, 24); pcm.writeUInt32LE(rate * 4, 28);
    pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36);
    pcm.writeUInt32LE(count * 4, 40);
    for (let i = 0; i < count; i++) {
      pcm.writeInt16LE(Math.round(6000 * Math.sin(2 * Math.PI * 440 * i / rate)), 44 + i * 4);
      pcm.writeInt16LE(Math.round(3000 * Math.sin(2 * Math.PI * 220 * i / rate)), 46 + i * 4);
    }
    const audioPath = join(root, 'owned-stereo.wav');
    await writeFile(audioPath, pcm);
    const runner = createLocalComputeRunner({ bsgenRoot: join(root, 'absent-model-runtime'), python: guardedPython, device: 'cpu', analyzerPath: resolve(analyzer) });
    const result = await runner.analyzeAudio({ audioPath, outDir: root });
    assert.equal(result.schema, 'bsgen.musical-analysis');
    assert.equal(result.algorithmVersion, '1.0.0');
    assert.equal(result.timing.sampleRate, rate);
    assert.equal(result.timing.sampleCount, count);
    assert.equal(result.timing.durationSourceSeconds, 0.25);
    assert.equal(result.timing.audioLeadInSeconds, 0);
    assert.equal(result.timing.beatCount, 0);
    assert.equal(result.sections.length, 1);
    assert.deepEqual(result.drops, []);
    assert.deepEqual(await runner.capacity(), { available: false, devices: 0 });
    await assert.rejects(runner.run({}), { code: 'compute_unavailable' });
    const legacyRoot = join(root, 'legacy');
    await mkdir(join(legacyRoot, 'bsgen'), { recursive: true });
    await copyFile(resolve(analyzer), join(legacyRoot, 'bsgen/musical_analysis.py'));
    const legacy = createLocalComputeRunner({ bsgenRoot: legacyRoot, python: guardedPython, device: 'cpu' });
    assert.deepEqual(await legacy.analyzeAudio({ audioPath, outDir: root }), result);
    const missing = createLocalComputeRunner({ bsgenRoot: legacyRoot, python: guardedPython, device: 'cpu', analyzerPath: join(root, 'missing.py') });
    await assert.rejects(missing.analyzeAudio({ audioPath, outDir: root }), /missing.py/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
