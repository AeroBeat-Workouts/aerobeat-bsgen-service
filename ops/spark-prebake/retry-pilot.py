"""python3 retry-pilot.py <phase dir>: let pilot.mjs retry a timed-out BeatSaver request.

Run it on the last ended phase; every later phase copies pilot.mjs from the one before.
Only the exact 30-second timeout is retried, up to 3 tries per song lookup, waiting 5 then 10 seconds. A 429, a 503 and
every other error still fail at once. pilot.mjs changes, so record the new pin in watch-<spark>.pins.
"""
import sys
from pathlib import Path

OLD = "const provider = createBeatSaverProvider({attempts: 1});\n"
NEW = """const beatsaver = createBeatSaverProvider({attempts: 1});
// Retry only a timed-out lookup or download. A 429, 503 or any other error fails at once.
const provider = {...beatsaver, resolve: async (...args) => {
  for (let tries = 1;; tries += 1) {
    try { return await beatsaver.resolve(...args); }
    catch (error) {
      if (tries === 3 || error.code !== 'provider_unavailable' || error.message !== 'The operation was aborted due to timeout') throw error;
      console.log(JSON.stringify({event:'download-retry', et:new Date().toISOString(), mapId:args[0]?.mapId, tries}));
      await new Promise(done => setTimeout(done, tries * 5000));
    }
  }
}};
"""


def patch(phase):
    if not (phase / 'supervise.log').read_text().splitlines()[-1].startswith('{"event": "done"'):
        raise SystemExit('phase has not ended')
    path = phase / 'pilot.mjs'
    text = path.read_text()
    if text.count(NEW) == 1 and OLD not in text:
        return 'already'
    if text.count(OLD) != 1:
        raise SystemExit('unexpected pilot.mjs')
    path.write_text(text.replace(OLD, NEW))
    return 'changed'


if __name__ == '__main__':
    print('download retry', patch(Path(sys.argv[1])))
