// node ops/potd/coverage.mjs [--add calendar.json]
// Set build in coverage.json. Append {...cell, hardware: claimed hostname,
// runType: 'quest2'|'quest3'|'flat'|'iwer', complete: true only after full playback,
// result: 'pass'|'fail'|'skip', timestamp: ISO string, evidencePath: absolute or repo-relative file}.
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const text = value => typeof value === 'string' && value.trim().length > 0;

function validate({ playlistId, date, mapIds }) {
  if (!text(playlistId) || !text(date) || mapIds.length !== 4 || !mapIds.every(text))
    throw new Error(`Incomplete playlist: ${playlistId}`);
}

export function addCalendar(table, calendar) {
  for (const { playlistId, date, songs } of calendar) {
    const mapIds = songs.map(song => song.mapId);
    validate({ playlistId, date, mapIds });
    const existing = table.playlists.find(p => p.playlistId === playlistId && p.date === date);
    if (!existing) table.playlists.push({ playlistId, date, mapIds });
    else if (JSON.stringify(existing.mapIds) !== JSON.stringify(mapIds))
      throw new Error(`Conflicting slots: ${playlistId} ${date}`);
  }
  table.playlists.sort((a, b) => a.date.localeCompare(b.date));
}

export function* cells(playlist, { build }) {
  validate(playlist);
  const { playlistId, date, mapIds } = playlist;
  for (const mode of ['Flow', 'Boxing', 'Mixed'])
    for (const difficulty of ['Easy', 'Normal', 'Hard', 'Expert', 'ExpertPlus'])
      for (const lane of ['off', '90', '360'])
        for (const knees of [false, true])
          for (const [index, mapId] of mapIds.entries())
            yield { playlistId, date, slot: index + 1, mapId, mode, difficulty, lane, knees, build };
}

function key({ playlistId, date, slot, mapId, mode, difficulty, lane, knees, build }) {
  return JSON.stringify([playlistId, date, slot, mapId, mode, difficulty, lane, knees, build]);
}

function passed({ hardware, runType, complete, result, evidencePath }) {
  if (result !== 'pass' || complete !== true || !text(hardware) || !text(evidencePath)) return false;
  const host = hardware.trim().toLowerCase();
  if (/^byte(?:\.|$)/.test(host) || !['quest2', 'quest3', 'flat', 'iwer'].includes(runType)) return false;
  if (runType === 'quest2' && host !== 'quest2-chip') return false;
  if (runType === 'quest3' && host !== 'quest3-cookie') return false;
  try { return statSync(resolve(root, evidencePath)).isFile(); }
  catch { return false; }
}

function counts(passed, required) {
  return { passed, required, percent: required ? Math.floor(10000 * passed / required) / 100 : null };
}

export function report(table) {
  const latest = new Map();
  for (const row of table.evidence) {
    if (!text(table.build) || row.build !== table.build) continue;
    const id = key(row);
    const time = text(row.timestamp) ? Date.parse(row.timestamp) : NaN;
    // Unorderable evidence cannot establish a current pass.
    const rank = Number.isFinite(time) ? time : Infinity;
    if (!latest.has(id) || rank >= latest.get(id).rank)
      latest.set(id, { rank, row });
  }
  let total = 0, successes = 0;
  const playlists = table.playlists.map(playlist => {
    let required = 0, passes = 0;
    for (const cell of cells(playlist, table)) {
      required++;
      const entry = latest.get(key(cell));
      if (entry && Number.isFinite(entry.rank) && passed(entry.row)) passes++;
    }
    total += required;
    successes += passes;
    return { playlistId: playlist.playlistId, date: playlist.date, ...counts(passes, required) };
  });
  return { playlists, overall: counts(successes, total) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = new URL('./coverage.json', import.meta.url);
  const table = JSON.parse(readFileSync(file, 'utf8'));
  if (process.argv.length > 2) {
    if (process.argv[2] === '--add' && process.argv.length === 4) {
      addCalendar(table, JSON.parse(readFileSync(process.argv[3], 'utf8')));
    } else if (process.argv[2] === '--import' && process.argv.length >= 4) {
      for (const dir of process.argv.slice(3)) {
        const lines = readFileSync(resolve(dir,'results.jsonl'),'utf8').trim().split('\n');
        const rows = lines.map(line => JSON.parse(line));
        const evidencePath = resolve(dir,basename(dirname(rows[0].evidencePath)),'journey.json');
        const {journey,last} = JSON.parse(readFileSync(evidencePath,'utf8'));
        if (rows.length !== 4 || !last.results || last.events.at(-1)?.end !== 'completed' ||
            rows.some((row,i) => key(row) !== key(journey[i]) || !passed({...row,evidencePath}))) {
          throw new Error(`Incomplete or mismatched journey: ${dir}`);
        }
        if (!table.evidence.some(row => row.evidencePath === evidencePath))
          table.evidence.unshift(...rows.map(row => ({...row,evidencePath})));
      }
    } else throw new Error('Expected --add calendar.json or --import copied-run-dir ...');
    const rows = table.playlists.map(p => '    ' + JSON.stringify(p)).join(',\n');
    writeFileSync(file, `{
  "build": ${JSON.stringify(table.build)},
  "playlists": [
${rows}
  ],
  "evidence": [
${table.evidence.map(row => '    ' + JSON.stringify(row)).join(',\n')}
  ]
}\n`);
  }
  const { playlists, overall } = report(table);
  for (const row of [...playlists, { playlistId: 'Overall', ...overall }])
    console.log(row.date ?? '', row.playlistId, `${row.passed}/${row.required}`, row.percent === null ? 'N/A' : `${row.percent}%`);
}
