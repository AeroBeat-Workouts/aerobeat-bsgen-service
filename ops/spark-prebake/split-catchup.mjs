// From a fresh post-drain ledger, split once across the two idle Spark hosts.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
const [ledger, output] = process.argv.slice(2);
const { variantHeuristicVersion, variantsPending } = JSON.parse(readFileSync(ledger));
if (!variantHeuristicVersion) throw Error('Expected a versioned ledger');
const pins = Object.entries(variantsPending).map(([mapId, base]) => ({ mapId, ...base }));
for (const [index, host] of ['b', 'c'].entries()) {
  const dir = `${output}/${host}`;
  mkdirSync(dir);
  const shard = pins.filter((_, i) => i % 2 === index);
  for (let i = 0; i < shard.length; i += 8) {
    writeFileSync(`${dir}/${String(i).padStart(6, '0')}.json`, JSON.stringify({ variantHeuristicVersion, pins: shard.slice(i, i + 8) }));
  }
  console.log(host, shard.length);
}
