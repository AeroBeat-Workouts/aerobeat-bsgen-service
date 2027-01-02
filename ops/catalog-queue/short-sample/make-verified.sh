#!/usr/bin/env bash
# bb75 GO 10:06 AM ET Jan 1: publish f979's 43 clean short test songs (13-59 s) under orders 950001+ (Spark C).
# Usage: make-verified.sh <ids-file: one mapId per line, in f979's order> <first order>
# Builds catalog-verified-<first>-<last>.jsonl (+ .done) from the 5:49 AM ET verified queue rows (pins-000.verified),
# with the new orders and the usual parity spark labels, so reader-batch.sh can render/install it.
set -euo pipefail; umask 077; cd ~/.dsh/projects/aerobeat
ids=${1:?ids file}; first=${2:?first order}; [[ $first =~ ^[1-9][0-9]*$ ]]
v=.e5-recovery/short-sample/pins-000.verified; out=$HOME/.local/state/aerobeat/catalog-queue/verified
n=$(grep -c . "$ids"); last=$((first+n-1)); tag=catalog-verified-$first-$last
[[ ! -e $out/$tag.jsonl && ! -e $out/$tag.done ]] || { echo "STOP $tag exists"; exit 4; }
python3 - "$ids" "$v" "$first" "$out/$tag" <<'PY'
import json,sys,datetime
ids=[l.strip() for l in open(sys.argv[1]) if l.strip()]; first=int(sys.argv[3]); out=sys.argv[4]
assert len(ids)==len(set(ids)) and 1<=len(ids)<=100
rows={r['mapId']:r for r in map(json.loads,open(sys.argv[2]))}
missing=[m for m in ids if m not in rows]; assert not missing, f'not in verified sample: {missing}'
sample=json.load(open('/home/derrick/.local/state/aerobeat/catalog-list/short-sample-50.json')); assert set(ids)<=set(sample)
secs={r['mapId']:r['seconds'] for r in map(json.loads,open('/home/derrick/.local/state/aerobeat/catalog-list/short-under-60s.jsonl'))}
# bb75 GO 7:54 PM ET Jan 1: exactly these 4 under-10 s songs passed f979's knee-unavailable check (21910 end to end).
allow_under_10={'88bd','15ee1','21910','13f14'}
short=[m for m in ids if not 10<=secs[m]<60 and not (m in allow_under_10 and 0<secs[m]<10)]; assert not short, f'outside 10-59 s (held by bb75): {short}'
with open(out+'.jsonl','x') as f:
  for i,m in enumerate(ids):
    r=dict(rows[m]); assert r['status']=='verified'; o=first+i; r['order']=o; r['spark']='a' if o%2 else 'c'; f.write(json.dumps(r)+'\n')
open(out+'.done','x').write(json.dumps({'first':first,'last':first+len(ids)-1,'verified':len(ids),'refused':[],'finished_at':datetime.datetime.now().astimezone().isoformat(timespec='seconds')})+'\n')
print(f'wrote {out}.jsonl ({len(ids)} rows, orders {first}-{first+len(ids)-1})')
PY
