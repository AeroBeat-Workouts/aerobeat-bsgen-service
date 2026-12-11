// @ts-check
// CPU-only derived-source edit. Raw archives and native packages are never mutated.
import { parseBeatMapDifficulty } from '@aerobeat/web-content-authoring';

// Beat Saber swing directions, clockwise from right, in canonical top-left space.
const directions = [6, 2, 4, 0, 5, 7, 3, 1];
const accepts = (arrow, step) => arrow === 8 || Math.min((directions[arrow] - step + 8) % 8, (step - directions[arrow] + 8) % 8) <= 1;
const earlier = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
};

/** Longest hit ordering containing input note zero. Equal-length subsets prefer
 * earlier input notes; ordering ties also prefer input order. No timing tolerance.
 * @param {{cell:number, direction:number}[]} notes canonical top-left cells
 */
export function longestFlowChain(notes) {
  if (notes.length < 2) return notes.map((_, i) => i);
  // Equivalent notes are interchangeable geometrically. Keep their input-order
  // multiplicity rather than expanding duplicate permutations: at most 12×9
  // cell/direction buckets. This also handles a later return to the same cell;
  // a zero-length consecutive step is not a direction.
  const buckets = [], byGeometry = new Map();
  notes.forEach((note, index) => {
    const key = `${note.cell}:${note.direction}`;
    if (!byGeometry.has(key)) { byGeometry.set(key, buckets.length); buckets.push({ ...note, indices: [] }); }
    buckets[byGeometry.get(key)].indices.push(index);
  });
  const edges = buckets.map((a, i) => buckets.flatMap((b, j) => {
    const dx = b.cell % 4 - a.cell % 4, dy = Math.floor(b.cell / 4) - Math.floor(a.cell / 4);
    if (i === j || (!dx && !dy)) return [];
    const step = (Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8;
    return accepts(a.direction, step) && accepts(b.direction, step) ? [j] : [];
  }));
  const preferred = (a, b) => b === null || a.length > b.length || a.length === b.length &&
    (earlier([...a].sort((x,y)=>x-y), [...b].sort((x,y)=>x-y)) ||
      !earlier([...b].sort((x,y)=>x-y), [...a].sort((x,y)=>x-y)) && earlier(a,b));
  // Count-state dynamic programming merges all equivalent partial hit orders.
  // For ordinary one-note-per-cell groups this is the usual 12-cell subset DP.
  const used = buckets.map(() => 0), memo = new Map();
  function extend(last) {
    const key = `${used.join(',')}:${last}`;
    if (memo.has(key)) return memo.get(key);
    let best = used[0] ? [] : null;
    for (const next of edges[last]) {
      if (used[next] === buckets[next].indices.length) continue;
      const index = buckets[next].indices[used[next]++];
      const tail = extend(next);
      used[next]--;
      if (tail === null) continue;
      const candidate = [index, ...tail];
      if (preferred(candidate,best)) best = candidate;
    }
    memo.set(key, best);
    return best;
  }
  let best = [0];
  for (let first = 0; first < buckets.length; first++) {
    used[first]++;
    const tail = extend(first);
    used[first]--;
    if (tail === null) continue;
    const candidate = [buckets[first].indices[0], ...tail];
    if (preferred(candidate,best)) best = candidate;
  }
  return best;
}

/** Reuse authoring's v2/v3/v4 parser (including indexed v4 metadata), then remove
 * only rejected color-note records from a transient difficulty document.
 * @param {Uint8Array} bytes
 * @param {'v2'|'v3'|'v4'} format
 */
export function filterFlowDifficulty(bytes, format) {
  const { colorNotes } = parseBeatMapDifficulty(bytes, format);
  const groups = new Map();
  for (const note of colorNotes) {
    const key = `${note.start}:${note.hand}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(note);
  }
  const dropped = new Set();
  for (const group of groups.values()) {
    const kept = new Set(longestFlowChain(group.map(note => ({ cell: (2 - Math.floor(Number(note.cell) / 4)) * 4 + Number(note.cell) % 4, direction: Number(note.direction) }))));
    group.forEach((note, index) => { if (!kept.has(index)) dropped.add(note.sourceIndex); });
  }
  if (!dropped.size) return { bytes, droppedNotes: 0 };
  const document = JSON.parse(new TextDecoder().decode(bytes));
  if (format === 'v2') {
    const field = document._notes ? '_notes' : 'notes';
    let colorIndex = 0;
    document[field] = document[field].filter(note => {
      const value = note?._type ?? note?.type;
      const type = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : -1;
      return type !== 0 && type !== 1 || !dropped.has(colorIndex++);
    });
  } else document.colorNotes = document.colorNotes.filter((_, index) => !dropped.has(index));
  return { bytes: new TextEncoder().encode(JSON.stringify(document)), droppedNotes: dropped.size };
}
