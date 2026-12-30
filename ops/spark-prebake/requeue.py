"""Put approved held songs at the front of a prepared, unlaunched phase.

python3 requeue.py <continuous-64> <old phase> <new phase> <holds.json> <id>=<phase that held it>[:network|:generator|:timing|:cover] ...
Add :network only for a song whose phase ended on a failed name lookup (EAI_AGAIN),
a dropped connection (socket hang up) or a BeatSaver timeout, not a song fault.
Add :generator only for a song that crashed bsgen, after the generator is fixed.
Add :timing only for a song that failed on late notes, from before late songs were held.
Add :cover only for a song whose cover could not be read, after the cover step is fixed.
Run after next-suffix.py and before launch. It changes only the new phase's two list files.
"""
import json
import sys
from pathlib import Path


def lines(path):
    return [json.loads(line) for line in path.read_text().splitlines()]


def requeue(root, old, new, holds, picks):
    root = Path(root)
    new = root / new
    if any((new / name).exists() for name in ('supervise.pid', 'supervise.log', 'pilot-0.jsonl', 'spool')):
        raise ValueError('new phase already launched')
    front = []
    for map_id, phase in picks:
        phase, _, kind = phase.partition(':')
        if kind not in ('', 'network', 'generator', 'timing', 'cover'):
            raise ValueError(f'unknown option {kind}')
        held = [r for r in lines(root / phase / 'pilot-0.jsonl') if r['mapId'] == map_id]
        if kind in ('generator', 'timing'):
            cause = {'generator': 'bsgen run failed: ', 'timing': 'chart failed sanity: '}[kind]
            log = (root / phase / 'supervise.log').read_text().splitlines()
            errors = [line for line in log if line.startswith(('Error: ', 'Error ['))]
            if (len(held) != 1 or held[0]['status'] != 'failed' or lines(root / phase / 'pilot-0.jsonl')[-1] != held[0]
                    or len(errors) != 1
                    or not errors[0].startswith(f'Error: Stage {map_id}: generation_failed: {cause}')
                    or kind == 'timing' and ': notes end at ' not in errors[0]):
                raise ValueError(f'{map_id} did not fail on {kind} in {phase}')
        elif kind == 'cover':
            log = (root / phase / 'supervise.log').read_text().splitlines()
            errors = [line for line in log if line.startswith(('Error: ', 'Error ['))]
            if (len(held) != 1 or held[0]['status'] != 'failed' or lines(root / phase / 'pilot-0.jsonl')[-1] != held[0]
                    or len(errors) != 1
                    or not errors[0].startswith(f'Error: Stage {map_id}: generation_failed: Command failed: ')
                    or '/src/pipeline/bake-cover.py ' not in errors[0]):
                raise ValueError(f'{map_id} did not fail on its cover in {phase}')
        elif kind:
            log = (root / phase / 'supervise.log').read_text().splitlines()
            errors = [line for line in log if line.startswith(('Error: ', 'Error ['))]
            if (len(held) != 1 or held[0]['status'] != 'failed' or lines(root / phase / 'pilot-0.jsonl')[-1] != held[0]
                    or len(errors) != 1 or not (errors[0].startswith('Error: getaddrinfo EAI_AGAIN ')
                                                or errors[0] in ('Error [TimeoutError]: socket hang up',
                                                                 'Error: The operation was aborted due to timeout'))):
                raise ValueError(f'{map_id} did not fail on the network in {phase}')
        elif len(held) != 1 or held[0]['status'] != 'held' or held[0]['reason'] != 'notes_past_audio':
            raise ValueError(f'{map_id} was not held in {phase}')
        rows = [r for r in lines(root / phase / 'eligible.jsonl') if r['mapId'] == map_id]
        if len(rows) != 1 or map_id in holds:
            raise ValueError(f'{map_id} has no single source row or is still on the hold list')
        if any(root.glob(f'p*/spool/{map_id}.ready')) or any(root.glob(f'p*/archive/{map_id}.ready')):
            raise ValueError(f'{map_id} already has output')
        front += rows
    seen = [r['mapId'] for r in lines(root / old / 'pilot-0.jsonl')]
    rest = [r for r in lines(root / old / 'eligible.jsonl')[len(seen):] if r['mapId'] not in holds]
    if lines(new / 'eligible.jsonl') != rest:
        raise ValueError('new phase is not the plain remainder')
    rows = front + rest
    ids = [r['mapId'] for r in rows]
    if len(set(ids)) != len(ids):
        raise ValueError('duplicate song')
    assigned = json.loads((new / 'assigned.json').read_text())
    (new / 'eligible.jsonl').write_text(''.join(json.dumps(r) + '\n' for r in rows))
    (new / 'assigned.json').write_text(json.dumps({'spark': assigned['spark'], 'mapIds': ids}) + '\n')
    return dict(phase=new.name, requeued=[p[0] for p in picks], rows=len(rows))


if __name__ == '__main__':
    root, old, new, holds, *picks = sys.argv[1:]
    print(json.dumps(requeue(root, old, new, set(json.loads(Path(holds).read_text())), [p.split('=') for p in picks])))
