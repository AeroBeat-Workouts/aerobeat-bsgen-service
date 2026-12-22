import {closeSync, fsyncSync, openSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

// One CPU writer per Spark. Keep this journal outside individual phase directories.
export function exclusionJournal(directory) {
  const file = join(directory, 'prototype-exclusions.jsonl');
  const fd = openSync(file, 'a+', 0o600);
  const parent = openSync(directory, 'r');
  try { fsyncSync(parent); } finally { closeSync(parent); }
  const prior = readFileSync(file, 'utf8');
  if (prior && !prior.endsWith('\n')) throw new Error('Incomplete exclusion journal');
  let total = 0;
  for (const line of prior.split('\n')) {
    if (line && JSON.parse(line).total !== ++total) throw new Error('Invalid exclusion sequence');
  }
  return event => {
    writeFileSync(fd, JSON.stringify({time:Date.now(), ...event, total:total+1})+'\n');
    fsyncSync(fd);
    return ++total;
  };
}
