import test from 'node:test';
import assert from 'node:assert/strict';
import { iconTier, validAvatar } from '../src/domain/appearance.js';

test('icon tiers follow picker order and preserve spaces in IDs', () => {
  for (const id of ['tide-breakwater', 'tide-alpine', 'breeds-scottish fold', 'milestones-sun cup']) {
    assert.equal(iconTier(id), 'free', id);
  }
  for (const id of ['tide-aurora', 'workout-prism x', 'milestones-winged gem', 'milestones-aurora crown']) {
    assert.equal(iconTier(id), 'paid', id);
  }
});

test('unknown, altered and non-string icon IDs never resolve', () => {
  for (const id of ['tide-pip', 'Tide-alpine', 'tide-alpine ', 'workout-prism-x', 'constructor',
    '__proto__', '', null, undefined, 1, ['tide-alpine'], {}]) {
    assert.equal(iconTier(id), null);
  }
});

const avatar = { style: 'A', helmet: true, shoes: false, pads: true, color: '#0aB9fE', effect: 'none' };

test('accepts both styles, all effects and six-digit hex colors', () => {
  assert.equal(validAvatar(avatar), true);
  assert.equal(validAvatar({ ...avatar, style: 'B', color: '#ABCDEF', effect: 'dots' }), true);
  assert.equal(validAvatar({ ...avatar, helmet: false, shoes: true, pads: false, color: '#abcdef', effect: 'wireframe' }), true);
});

test('requires exactly the six avatar fields, excluding preview state', () => {
  for (const key of Object.keys(avatar)) {
    const partial = { ...avatar };
    delete partial[key];
    assert.equal(validAvatar(partial), false, key);
  }
  for (const value of [null, undefined, 1, 'A', [], Object.create(avatar), { ...avatar, preview: true }]) {
    assert.equal(validAvatar(value), false);
  }
});

test('rejects invalid avatar values without coercion', () => {
  for (const patch of [{ style: 'a' }, { helmet: 1 }, { shoes: 'false' }, { pads: null }, { effect: 'glow' }]) {
    assert.equal(validAvatar({ ...avatar, ...patch }), false);
  }
  for (const color of ['#abc', 'abcdef', '#12345G', '#abcdef00', '#123456\n', ['#123456']]) {
    assert.equal(validAvatar({ ...avatar, color }), false);
  }
});
