"""Project one frozen GPU shard to eligible.jsonl on stdout, preserving order."""
import json
import re
import sys

# Dec 21: these ready rows had no current analyzed base in the Daily lookup.
# Never infer permission to create from a missing state or failed active lookup.
DAILY = set('117f9 11cfe 11d4d 164b0 262f 2d4f1 37b9a 3e7b7 4d1e9 74e5 74e9 76a8 885 8872 ae82 e7c1 f9f'.split())


def project(row):
    key = row['mapId']
    if row.get('requiresEligibleJob') is not True:
        raise ValueError('not a GPU assignment')
    if row['tier'] == 'daily':
        if key not in DAILY or row.get('state', 'ready') != 'ready' or not re.fullmatch('[0-9a-f]{40}', row['sourceVersionHash']):
            raise ValueError('not an approved Daily source')
        return dict(mapId=key, status='missing', sourceVersionHash=row['sourceVersionHash'])
    if key in DAILY or row['tier'] not in ('popular', 'rest') or row['state'] not in ('active', 'missing'):
        raise ValueError('unexpected frozen assignment')
    return dict(mapId=key, status=row['state'])


if __name__ == '__main__':
    with open(sys.argv[1]) as source:
        rows = [project(json.loads(line)) for line in source]
    for row in rows:
        print(json.dumps(row))
