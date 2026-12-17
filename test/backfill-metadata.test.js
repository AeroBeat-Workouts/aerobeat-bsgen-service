import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesBackfillMetadata } from '../ops/backfill-metadata.mjs';

const map = { id: '133b', versions: [{ hash: 'abc', downloadURL: 'https://cdn.beatsaver.com/abc.zip' }] };
const accepts = data => matchesBackfillMetadata(data, '133b', 'abc');

test('backfill accepts omitted nsfw', () => assert.equal(accepts(map), true));
test('backfill accepts explicit false', () => assert.equal(accepts({ ...map, nsfw: false }), true));
test('backfill rejects explicit true', () => assert.equal(accepts({ ...map, nsfw: true }), false));
test('backfill rejects malformed flags', () => {
  for (const nsfw of [null, 0, 'false', 'true']) assert.equal(accepts({ ...map, nsfw }), false);
});
test('missing flag does not bypass identity, version or URL checks', () => {
  for (const data of [null, { ...map, id: 'other' }, { ...map, versions: [] },
    { ...map, versions: [{ ...map.versions[0], hash: 'other' }] },
    { ...map, versions: [{ hash: 'abc' }] }]) assert.equal(accepts(data), false);
});
