set -euo pipefail
source <(sed -n '2,9p' .e5-recovery/upload-cycle.sh)
check(){ echo "test -S ~/aerobeat-prebake/host-$s/guard.sock; test ! -e ~/aerobeat-prebake/host-$s/STOP; if ! tail -1 /proc/$g/fd/1 | jq -e '.event==\"host-memory\" and .available_kib>=114294784 and .delta_kib<50331648 and ((now-(.et[0:19]+\"Z\"|fromdateiso8601)-18000) as \$age | \$age>=0 and \$age<25)' >/dev/null || test \$(awk '/MemAvailable/{print \$2}' /proc/meminfo) -lt 114294784; then echo deferred-$s >&2; exit 0; fi;"; }
g=$(awk -v s=d '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids); rows=$(ssh -n dgx-spark-d "$D $(check) cd gpu-1933b98; nice -n 19 taskset -c 4-9 jq -sc '[.[0].rows[:27][],.[1].rows[],.[2].rows[],.[3].rows[],(.[4].rows[]|select(.spark==\"c\"))]|map([.spark,.pin.mapId,.manifest])' gpu179812{8059,6259,4459,2659,0859}.json"); [[ -n $rows ]] || exit 0
for s in "$@"; do case $s in a) g=$(awk -v s=a '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids);; c) g=$(awk -v s=c '$1==s{print $2}' $HOME/.local/state/aerobeat/guard-pids);; *) exit 1;; esac
ssh dgx-spark-$s "${guard[$s]} cd ../continuous-64; $(check) systemd-run --user --scope -p MemoryMax=384M nice -n 19 taskset -c 4-9 python3 -B - $s $g '$rows'" <<'PY'
from pathlib import Path as P
import sys,json,time,datetime,hashlib
s,g,rows=sys.argv[1:];seen=set();holds=set('17318 2648c aebd 5585 42896 3e591 8154 2cca1 2645a 1b67 2de02 28d0c 2dd2a 7bc 216b1 7d84'.split())
def check():
 with open('/proc/'+g+'/fd/1','rb') as h:h.seek(-2048,2);r=json.loads(h.read().splitlines()[-1])
 assert r['event']=='host-memory' and 0<=time.time()-datetime.datetime.fromisoformat(r['et']).timestamp()<25 and r['available_kib']>108003328 and r['delta_kib']<50331648 and int(P('/proc/meminfo').read_text().split('MemAvailable:')[1].split()[0])>108003328
 root=P.home()/('aerobeat-prebake/host-'+s);assert (root/'guard.sock').is_socket() and not (root/'STOP').exists()
for host,i,d in json.loads(rows):
 if s!=host:continue
 check();assert i not in holds|seen and not list(P().glob('p[0-9]*/spool/'+i+'.ready'));seen.add(i)
 f,=P().glob('p[0-9]*/archive/'+i+'.ready/manifest');a,b=f.read_bytes().split(b'\n',1);assert a.decode()==d==hashlib.sha256(b).hexdigest() and json.loads(b)['pin']['mapId']==i
assert len(seen)=={'a':69,'c':84}[s];print(s,len(seen),'paired')
for f in P().glob('p[0-9]*/pilot-0.jsonl'):
 if int(f.parent.name[1:])<{'a':39,'c':26}[s]:continue
 check();rr=[json.loads(l) for l in open(f) if l.endswith('\n')]
 for n,r in enumerate(rr):
  if r['status']=='held':
   m=r['mapId'];assert not list(P().glob('p[0-9]*/*/'+m+'.ready'));print(f.parent.name,m,r.get('reason'),[x['mapId'] for x in rr[n+1:] if x['status']=='staged'][:2])
  elif r['status']=='failed':print(f.parent.name,r['mapId'],list(r.keys()))
PY
done
