import assert from 'node:assert/strict';
import test from 'node:test';
import { validateMusicalKneePlan } from '@aerobeat/web-content-authoring/musical-variant-annotations';
import { bakeRulebookKnees, bakeRulebookMixed } from '../src/pipeline/selected-rulebook-body.js';

const timing = { anchorMs: 0, tempoSegments: [{ startBeat: 0, bpm: 120 }], stopSegments: [],
  timeSignatureSegments: [{ startBeat: 0, numerator: 4, denominator: 4 }] };
const durations = { prepareMs: 2000, holdMs: 1000, descentMs: 600, recoveryMs: 800 };
const policy = { cueLeadMs: 1500, recoveryMs: 1000 };
const durationMs = 120000;
const moment = kind => seconds => ({ id: `${kind}-${seconds}`, kind, timeMs: seconds * 1000, authoredBeat: seconds * 2 });
function schedule({ drops = [], sections = [], bins = [], mixed = false }) {
  const moments = { drops: drops.map(moment('drop')), sections: sections.map(moment('section')) };
  const bundle = { packages: [{ package: { song: { timing } } }], audioManifest: { musicalAnalysis: {
    timing: { audioLeadInSeconds: 0.5 }, energy: { bins },
  } } };
  const knee = bakeRulebookKnees({ moments, durationMs, durations, bundle, mixedPolicy: mixed ? policy : undefined });
  assert.equal(knee.unavailable, false);
  const contacts = knee.kneePlans[0].cues.map(cue => cue.phases.contactMs);
  for (const plan of knee.kneePlans) {
    validateMusicalKneePlan(plan, durationMs, 5);
    assert.deepEqual(plan.cues.map(cue => cue.phases.contactMs), contacts);
  }
  if (mixed) {
    const result = bakeRulebookMixed({ moments, durationMs, blockedWindows: knee.windows, policy });
    assert.ok(result.windows.length);
    assert.ok(result.windows.every(cut => knee.windows.every(w => w.endMs < cut.startMs || w.startMs > cut.endMs)));
  }
  return contacts;
}

test('only when drops fail, use section starts with full windows, spacing and cap', () => {
  const sections = [1, 4, 12, 24, 44, 64, 84, 104, 119.5];
  assert.deepEqual(schedule({ sections }), [4000, 24000, 44000, 64000, 84000, 104000]);
  assert.deepEqual(schedule({ sections, drops: [1, 119.5] }), schedule({ sections }));
  assert.deepEqual(schedule({ sections, drops: [15] }), [15000]);
});

test('without eligible boundaries use the strongest eligible aligned bin, then a middle downbeat', () => {
  const bins = [[1, 1], [20, 0.2], [34, 0.9]].map(([sourceSeconds, rmsRelative]) => ({
    start: { sourceSeconds }, end: { sourceSeconds: sourceSeconds + 1 }, rmsRelative,
  }));
  assert.deepEqual(schedule({ sections: [1], bins }), [35000]);
  assert.deepEqual(schedule({}), [60000]);
});

test('free the only legal switch and reconsider a drop previously inside knee spacing', () => {
  assert.deepEqual(schedule({ drops: [40, 50], sections: [20, 40, 90], mixed: true }), [50000]);
  assert.deepEqual(schedule({ drops: [40, 50], sections: [40, 65], mixed: true }), [40000]);
});

test('a lone middle section still leaves one full grid knee outside the Mixed cue', () => {
  const contacts = schedule({ sections: [60], mixed: true });
  assert.equal(contacts.length, 1);
  assert.equal(contacts[0] % 2000, 0);
});
