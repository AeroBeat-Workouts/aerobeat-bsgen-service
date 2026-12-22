import assert from 'node:assert/strict';
import test from 'node:test';
import { bakeRulebookMixed } from '../src/pipeline/selected-rulebook-body.js';

const timing = { anchorMs: 0, tempoSegments: [{ startBeat: 0, bpm: 120 }], stopSegments: [],
  timeSignatureSegments: [{ startBeat: 0, numerator: 4, denominator: 4 }] };
const policy = { cueLeadMs: 1500, recoveryMs: 1000 };
function mixed({ sections = [20, 90], blockedWindows = [], start = 41.6, lastPunch = 120, levels = [0.5, 0.9, 0.1, 0.3] } = {}) {
  const moments = { drops: [], sections: sections.map(s => ({ id: `section-${s}`, kind: 'section', timeMs: s * 1000, authoredBeat: s * 2 })) };
  const bins = levels.map((rmsRelative, i) => ({ rmsRelative,
    start: { sourceSeconds: start + i * 4 }, end: { sourceSeconds: start + (i + 1) * 4 },
  }));
  const bundle = { packages: [{ package: { song: { timing }, charts: [{ mode: 'boxing', beats: [{ start: lastPunch * 2 }] }] } }], audioManifest: { musicalAnalysis: {
    timing: { audioLeadInSeconds: 0.5 }, energy: { bins },
  } } };
  return bakeRulebookMixed({ moments, durationMs: 120000, blockedWindows, policy, bundle });
}

test('Mixed snaps the strongest absolute RMS change at the new bin start, not the peak', () => {
  const { plan, windows } = mixed();
  assert.equal(plan.transitions.length, 1);
  const cut = plan.transitions[0];
  assert.equal(cut.sourceCandidateKind, 'authored');
  assert.match(cut.sourceCandidateId, /^energy-fallback:/);
  assert.equal(cut.cutTimeMs, 50125); // 49.6 s + 0.5 s lead, nearest quarter beat
  assert.equal(cut.authoredBeat, 100.25);
  assert.equal(cut.cueTimeMs, 48625);
  assert.deepEqual(windows.map(w => [w.startMs, w.endMs]), [[48625, 51125]]);
});

test('a short Boxing stream bounds the fallback before the audio tail', () => {
  assert.equal(mixed({ lastPunch: 80 }).plan.transitions[0].cutTimeMs, 46125);
});

test('Mixed keeps an eligible real section instead of adding an energy cut', () => {
  const { plan } = mixed({ sections: [35] });
  assert.deepEqual(plan.transitions.map(t => [t.sourceCandidateKind, t.sourceCandidateId]), [['section', 'section-35']]);
});

test('a knee touching either cue or recovery sends Mixed to the next strongest change', () => {
  for (const [startMs, endMs] of [[48000, 48625], [51125, 52000]]) {
    const { plan } = mixed({ blockedWindows: [{ kind: 'knee', startMs, endMs }] });
    assert.deepEqual(plan.transitions.map(t => t.cutTimeMs), [46125]);
  }
});

test('Mixed admits 30 seconds but holds at the tail cutoff or without an RMS pair', () => {
  const levels = [0.2, 0.8];
  assert.deepEqual(mixed({ start: 25.5, levels }).plan.transitions.map(t => t.cutTimeMs), [30000]);
  assert.throws(() => mixed({ start: 85.5, levels }), RangeError);
  assert.throws(() => mixed({ levels: [0.8] }), RangeError);
  assert.throws(() => mixed({ levels: [] }), RangeError);
});
