"""Run on Pico every minute. Only the assigned standing claims allow catalog work."""
import json
from pathlib import Path
import subprocess

ASSIGNED = {'spark-b': '14933e47ae114fcb9a5479bca18a7c0a',
            'spark-c': 'f54952b6c61c43f79c91ed2b1958f83a'}


def allowed(machine):
    claims = machine.get('claims', [])
    return (len(claims) == 1 and claims[0]['claim_id'] == ASSIGNED[machine['machine']]
            and claims[0].get('owner_state') == 'reachable')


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
