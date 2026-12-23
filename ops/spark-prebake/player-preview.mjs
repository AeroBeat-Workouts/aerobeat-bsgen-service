// Offline composition only. Inputs: extracted Preview index, aligned player-source
// tree (restart.patch applied), b2d19de vendor tree and a new module path.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
const [parent, service, vendor, output] = process.argv.slice(2);
const read = path => readFileSync(path, 'utf8');
let api = read(parent);
assert.equal(createHash('sha256').update(api).digest('hex'), 'e65ea2398cbf542c94bac22ca64a078bf24c90e8616fc3b9dac09ea48029e7e1');
const generate = read(`${service}/src/pipeline/generate.js`);
function section(text, first, after) {
  const start = text.indexOf(first), end = text.indexOf(after, start + first.length);
  assert(start >= 0 && end > start, `${first} through ${after}`);
  return text.slice(start, end);
}
function replace(old, value) {
  assert(api.includes(old) && api.indexOf(old) === api.lastIndexOf(old), old.slice(0, 80));
  api = api.replace(old, () => value);
}
// Use the deployed SDK bindings and restart policy. Keep the Lambda's own
// estimator, handler, selected lookup preference and submit result.item.
const queue = section(read(`${vendor}/src/index.js`), 'function createDynamoQueueStore(', '\n}\n') + '\n}\n';
replace(section(api, 'function createDynamoQueueStore(', 'function createDynamoTakedownStore('),
  queue.replace(/new (\w+Command)\(/g, 'new import_lib_dynamodb3.$1('));
const family = read(`${service}/src/pipeline/family-backfill.js`).replace('export async function', 'async function');
replace('function createPipeline(deps) {', family + '\nfunction createPipeline(deps) {');
replace('meta, recipe, pinned }) {', 'meta, recipe, pinned, analysisOmitted = true }) {');
replace('!(recipe.musicalAnalysisVersion == null && !recipe.musicalVariants', '!(analysisOmitted && recipe.musicalAnalysisVersion == null && !recipe.musicalVariants');
replace('pinned: isProducerPinned(recipeInput), intermediate,', 'pinned: isProducerPinned(recipeInput), analysisOmitted: recipeInput.musicalAnalysisVersion === undefined, intermediate,');
replace(section(api, '  async function findActiveWork(', '  function deriveSelected('),
  section(generate, '  async function findActiveWork(', '  function deriveSelected('));
const submit = '    async submit(rawRef, recipeInput, options = {}) {';
const end = '\n    },';
const next = section(generate, submit, end);
assert(next.includes('fresh };') || next.includes('fresh, item };'));
replace(section(api, submit, end), next.replace('fresh };', 'fresh, item };'));
assert(api.includes('requested_${') && api.includes('restart_limited') && api.includes('queueFamilyBackfill(queue, base)'));
writeFileSync(output, api, {flag:'wx'});
