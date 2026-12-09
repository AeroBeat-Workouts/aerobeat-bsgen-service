// Pure local prototype geometry. Scheduling, identities and package hashes belong
// to the existing choreography producer; nothing here writes analysis/audio/cache.
import { reprocessBoxingChart } from "@aerobeat/web-content-authoring";

function checkDirection(direction) {
  if (direction !== "left" && direction !== "right") throw new TypeError("Turn direction must be left or right");
}
function checkBeat(beat) {
  if (!Number.isFinite(beat) || beat < 0) throw new TypeError("Authored hit beat must be finite and nonnegative");
}

/** Four simultaneous pairs, in the approved hand order; placements are zero-based. */
export function createFlowTurnPairs({ direction, beats }) {
  checkDirection(direction);
  if (!Array.isArray(beats) || beats.length !== 4) throw new TypeError("Four authored hit beats required");
  beats.forEach(checkBeat);
  if (beats.some((beat, index) => index > 0 && beat <= beats[index - 1])) throw new TypeError("Authored hit beats must increase");
  // Explicit hand/cell pairs: these are NOT conventional horizontal chords.
  const pairs = direction === "left"
    ? [[['left', 6], ['right', 10]], [['left', 5], ['right', 9]]]
    : [[['right', 7], ['left', 11]], [['right', 8], ['left', 12]]];
  return beats.flatMap((start, index) => pairs[index % 2].map(([hand, cell]) => ({
    start, type: "note", hand, placement: cell - 1,
    requiresDirection: true, angleOffset: 0, direction: direction === "left" ? 2 : 3,
  })));
}

/**
 * Ask the PUBLIC existing Boxing factory for genuine hooks. Its row recipe maps
 * normalized bottom-row source notes to hooks, then balances actual native rows.
 * This in-memory geometry probe is not the song's source or a generated package.
 * No probe chart/hash/trace is attached to the caller's package, and no source
 * identity/hash is borrowed. In particular, an uppercut-only song needs no hook.
 * Returned keys name the hook HAND (left=hook_left, right=hook_right).
 */
export async function canonicalHookTemplates(originalPackage) {
  const spawnTiming = originalPackage.source.spawnTiming;
  const bpm = spawnTiming.bpm;
  const { chart } = await reprocessBoxingChart({
    colorNotes: [
      { start: 4, sourceIndex: 0, cell: 0, direction: 2, hand: "left", color: 0 },
      { start: 4 + bpm / 30, sourceIndex: 1, cell: 3, direction: 3, hand: "right", color: 1 },
    ],
    bombNotes: [], obstacles: [], sliders: [], burstSliders: [],
  }, {
    difficulty: originalPackage.source.difficulty,
    songToken: "prototype-canonical-hook-geometry", bpm,
    noteJumpMovementSpeed: spawnTiming.noteJumpMovementSpeed,
    noteJumpStartBeatOffset: spawnTiming.noteJumpStartBeatOffset,
    spawnTiming,
  });
  const left = chart.beats.find((beat) => beat.type === "hook_left");
  const right = chart.beats.find((beat) => beat.type === "hook_right");
  if (!left || !right) throw new Error("Public Boxing factory did not emit both canonical hook templates");
  return { left: structuredClone(left), right: structuredClone(right) };
}

/** Clone the canonical inward hook; caller supplies truthful prototype identities. */
export function createBoxingTurnHook(templates, { direction, beat, eventId, sourceEventIds }) {
  checkDirection(direction);
  checkBeat(beat);
  if (typeof eventId !== "string" || !eventId.trim() || !Array.isArray(sourceEventIds) || sourceEventIds.some((id) => typeof id !== "string" || !id.trim())) throw new TypeError("Explicit eventId and sourceEventIds required");
  const template = templates[direction === "right" ? "left" : "right"];
  if (template?.type !== (direction === "right" ? "hook_left" : "hook_right")) throw new TypeError("Canonical hook template missing");
  return { ...structuredClone(template), start: beat, eventId, sourceEventIds: [...sourceEventIds] };
}
