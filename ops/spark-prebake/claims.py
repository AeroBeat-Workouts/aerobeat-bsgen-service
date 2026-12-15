"""Run on Pico every minute. Only the assigned standing claims allow catalog work."""
import json
from pathlib import Path
import subprocess

# C is assigned to Blender, not catalog work. Do not refresh its marker.
ASSIGNED = {'spark-b': '16ed7df457d3442788ed40f0eda353e7'}
DEEPSEEK_B = 'd8f5824281754d0fbe4fe9a48dd86250'


def allowed(machine):
    own = ASSIGNED.get(machine['machine'])
    claims = machine.get('claims', [])
    if not own or not all(c.get('owner_state') == 'reachable' for c in claims):
        return False
    ids = [c.get('claim_id') for c in claims]
    return ids in ([own], [own, DEEPSEEK_B], [DEEPSEEK_B, own])


if __name__ == '__main__':
    result = json.loads(subprocess.check_output(
        [Path.home() / '.local/bin/dsh-hardware', 'list', '--json'], timeout=40))
    if not result.get('ok'):
        raise SystemExit('registry unavailable')
    for machine in result['machines']:
        name = machine['machine']
        if name not in ASSIGNED:
            continue
        action = 'touch' if allowed(machine) else 'rm -f'
        # Only refresh our own short-lived marker; stale markers fail closed.
        subprocess.run(['ssh', '-oBatchMode=yes', '-oConnectTimeout=5', 'derrick@dgx-' + name,
                        f'test "$(hostname)" = dgx-{name} && {action} ~/aerobeat-prebake/claim-ok'],
                       timeout=10, check=True)
