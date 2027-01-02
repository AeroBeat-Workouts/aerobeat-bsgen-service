# Run on a producer from continuous-64/p1. Output frozen pins, not spool bytes.
from pathlib import Path
import json,sys,re
s=sys.argv[1]
assert s in ('a','c','d') and Path('stage-batch').read_text().strip()==s
assigned=json.loads(Path('assigned.json').read_text())
assert assigned['spark']==s
# render-ready.sh prepends the disjoint A/C lists. Only rank follows the old host.
extra=set(reassigned.get(s, ()))
rank={r['mapId']:r['rank'] for r in map(json.loads,open('../popular-gpu.jsonl'))
      if r['tier']=='popular' and (r['spark']==s or
          (r['spark'] in ('b','d') and r['mapId'] in extra))}
for i,line in enumerate(open('pilot-0.jsonl')):
 if not line.endswith('\n'):break
 row=json.loads(line);m=row['mapId']
 assert m==assigned['mapIds'][i] and re.fullmatch('[a-f0-9]{1,16}',m)
 if row['status']=='failed':break
 if row['status']=='held':
  assert row['reason'] in ('notes_past_audio','no_notes') and not Path('spool',m+'.ready').exists() and not Path('archive',m+'.ready').exists();continue
 assert row['status']=='staged' and m not in ('7232','349b3')
 # Diagnostic reruns may stage successfully but must never enter the uploader.
 if m in {'19496','24550','27b73'}:continue
 root=Path('spool',m+'.ready')
 if not root.is_dir():
  assert Path('archive',m+'.ready').is_dir();continue
 digest,body=(root/'manifest').read_text().split('\n',1)
 pin=json.loads(body)['pin'];assert pin['mapId']==m and pin['status']=='eligible' and re.fullmatch('[a-f0-9]{64}',digest)
 daily={('a','11d4d','6af8f605-26ea-42a8-af01-fa9084b99db5'):-4,
        ('c','8872','95215fb3-e3ae-48c0-8888-927e9d6d4e9a'):-3,
        ('d','76a8','5dd313da-97f0-4ca7-a152-db6fdbb8ec12'):-2}
 # sv949: generated notes drift by more than 100 ms. Keep staged until cleared.
 if m in {'3a6c8','421ca','2f0b0','3811c','1ffcf','33779','9fc4','34ba3','32b31','24a06','1de9d','40571','2fb26','3f188','42244','21c6e','1a6cb','3a490','6d29','2f641','3a12','38f5f','379b3','3a86a','3f5c9','16bb0','11d80','29040','30b71','2c9c2','52866','23c1','cf5e','525a4',
          '37526','97eb','184bb','ad13','288bd','384af','8d90','41318','344ec','c456','54568','7027','329ad','45634','2a583','210fb','4127a','1c309','306c0','21c3f','488b8','415dd','309c2','166bd','b8a6','16702','357f9','4a1b1','33429','44330','33760','2629a','289ff','43cbc','2818b','2eb42','51411','15309','36be1',
          '44544','4dcd4','2aa9c','3f635','2972c','29cae','42b85','ce0f','1cfb3','42a1d','3b02e','c189','3d119','30d94','4da55','4b093'}:
  continue
 if m=='1ddf2':
  continue  # 1798287296: uncertain after ECONNRESET; no replay without clearance
 if m=='262f':
  assert s=='a' and Path.cwd().name=='p16' and pin.get('id')=='1af3321d-d967-472e-92a0-2636d6ebda3e' and digest=='4f6a9432d021d5bc667215a066cafbd0312c05b002da624c77805e32f56a8d8a'
  continue  # xki2r: immutable cover mismatch, no replay
 # Catalog gaps do not shift later songs to the other producer.
 if m in catalog_order:
  order=catalog_order[m]
  assert m not in rank
  owner=next((sp for lo,hi,sp in catalog_spark if lo<=order<=hi),'a' if order%2 else 'c')
  # bb75 GO 7:50 PM ET Jan 1: short songs (orders 950001+) rank 1-47: after Daily (negative ranks), ahead of popular (>=9759) and catalog (>=23540).
  if s==owner:rank[m]=order-950000 if order>=950001 else 23539+order
  else:
   # A stray catalog song staged on the wrong Spark is skipped, not fatal for this Spark's selection.
   print(f'{m} held: catalog order {order} belongs to Spark {owner}, staged on {s}',file=sys.stderr);continue
 daily_rank=daily.get((s,m,pin.get('id')))
 if daily_rank is not None:rank[m]=daily_rank
 if m=='560f':
  records=json.loads(body)['records']
  if not (s=='c' and Path.cwd().name=='p7' and assigned['mapIds']==[m] and len(records)==19 and all(r.get('variantHeuristicVersion')=='1.2.13' for r in records[1:]) and pin.get('sourceVersionHash')=='ee89185cdb7fd3b5f0406a22597010aa205cfe1a'):
   print('560f held: unexpected phase, source or version',file=sys.stderr);continue
  rank[m]=-1
 if m=='6e83':
  records=json.loads(body)['records']
  if not (s=='a' and Path.cwd().name=='p6' and assigned['mapIds']==[m] and len(records)==19 and all(r.get('variantHeuristicVersion')=='1.2.12' for r in records[1:])):
   print('6e83 held: unexpected phase or version',file=sys.stderr);continue
  rank[m]=-1
 print(rank[m],s,m,json.dumps(dict(spark=s,manifest=digest,pin=pin),separators=(',',':')))
