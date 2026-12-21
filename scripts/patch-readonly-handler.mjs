// Apply only the reviewed GET changes to the deployed 10069b4a handler.
import { readFileSync } from 'node:fs';

export function patchHandler(text) {
  const source = readFileSync(new URL('../src/api/handler.js', import.meta.url), 'utf8');
  function replace(needle, replacement, count = 1) {
    const chunks = text.split(needle);
    if (chunks.length !== count + 1) throw new Error(`Unexpected overlay anchor: ${needle}`);
    text = chunks.join(replacement);
  }
  const start = '  async function chartReadiness(';
  const end = '\n  const forYouWorkouts =';
  const begin = source.indexOf(start), finish = source.indexOf(end, begin);
  const old = text.indexOf(start), stop = text.indexOf('\n  }', old);
  if (begin < 0 || finish < 0 || old < 0 || stop < 0) throw new Error('Missing cover helpers');
  replace(text.slice(old, stop + 4), source.slice(begin, finish));
  const flag = source.slice(source.indexOf('      const readOnly = request.method'), source.indexOf('      let identityRead;'));
  if (!flag) throw new Error('Missing readOnly flag');
  replace('      let identityRead;', flag + '      let identityRead;');
  replace('identityRead ??= resolveIdentity(t);', 'identityRead ??= resolveIdentity(t, { readOnly });');
  replace('async function resolveIdentity(token) {', 'async function resolveIdentity(token, { readOnly = false } = {}) {');
  replace('const a5 = await athletes.findOrCreateByIdentity(who.identity, who.email);',
    'const a5 = readOnly ? await athletes.findByIdentity(who.identity) : await athletes.findOrCreateByIdentity(who.identity, who.email);');
  const store = '    async findOrCreateByIdentity(identity3, email) {';
  const lookup = text.slice(text.indexOf(store) + store.length, text.indexOf('      const a5 = { athleteId: randomUUID6()'));
  if (!lookup.includes('await get2(link.target)') || lookup.includes('PutCommand')) throw new Error('Unexpected identity lookup');
  replace(store, `    async findByIdentity(identity3) {${lookup}      return null;\n    },\n${store}`);
  replace('const result = await pipeline.lookup(ref2, recipe);',
    'const result = await pipeline.lookup(ref2, recipe, readOnly ? { readOnly } : undefined);', 2);
  replace('createdAt: result.record.createdAt,\n            ...selectedResult(result.record)',
    `createdAt: result.record.createdAt,
            ...(readOnly && !recipe.musicalVariants ? await verifiedCoverMetadata(result.record) : {}),
            ...selectedResult(result.record)`);
  replace('const bytes = await pipeline.fetchPackage(result.record);',
    'const bytes = await pipeline.fetchPackage(result.record, readOnly ? { readOnly } : undefined);');
  replace(String.raw`(256\.png|256\.ktx2|512\.ktx2)$/.exec(file)`,
    String.raw`(256\.png|128\.ktx2|256\.ktx2|512\.ktx2)$/.exec(file)`);
  replace("const field = suffix === '256.png' ? 'png' : suffix === '256.ktx2' ? 'ktx256' : 'ktx512';",
    "const field = suffix === '256.png' ? 'png' : `ktx${suffix.split('.')[0]}`;");
  return text;
}
