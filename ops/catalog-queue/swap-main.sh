#!/usr/bin/env bash
# Switch the catalog list to a new main.jsonl (f979: songs of 10-59 s join after order 16,017; bb75 GO needed first).
# Usage: swap-main.sh <new-main-file> <sha256> <min-seconds>
# Checks: new file matches sha; its rows 1..K are byte-identical to the current main.jsonl, where K is the highest order any
# block has claimed (catalog-spark.json ranges and queue-range work dirs), so queued/installed songs keep their orders.
# After K the new rows may be re-ordered (short songs merged by popularity), but every old song must still be there, orders
# run 1..N with no gaps, mapIds are unique, and every song that is new to the list has min-seconds <= seconds < 60.
# Then, with no queue-range block or reader render/install running (their flocks), it moves the file in and rewrites the
# pinned hash and the length floor in BOTH copies (live .e5-recovery/queue-range and repo ops/catalog-queue) identically.
set -euo pipefail; umask 077; cd ~/.dsh/projects/aerobeat
new=${1:?new main file}; sum=${2:?sha256}; min=${3:?min seconds}
[[ $sum =~ ^[0-9a-f]{64}$ && $min =~ ^[1-9][0-9]*$ ]] && (( min < 60 )) || { echo "bad args"; exit 2; }
l=$HOME/.local/state/aerobeat/catalog-list; q=.e5-recovery/queue-range; r=.e5-song-service/ops/catalog-queue
old=$(grep -o '[0-9a-f]\{64\}' <<<"$(sed -n 23p $q/queue-range.sh)" | tail -1)
test "$(sha256sum "$l/main.jsonl" | cut -d' ' -f1)" = "$old" || { echo "STOP current main.jsonl does not match the pinned hash"; exit 5; }
test "$(sha256sum "$new" | cut -d' ' -f1)" = "$sum" || { echo "STOP new file sha mismatch"; exit 5; }
(cd .e5-song-service && git pull -q --rebase)
n=$(wc -l < "$l/main.jsonl")
k=$({ jq -r '.[].last' .e5-song-service/ops/spark-prebake/catalog-spark.json; for d in "$q"/work/*-*; do [[ -d $d ]] && echo "${d##*-}"; done; } | sort -n | tail -1)
[[ $k =~ ^[0-9]+$ ]] && (( k > 0 && k < n )) || { echo "STOP could not find the highest claimed order"; exit 5; }
cmp -s <(head -"$k" "$new") <(head -"$k" "$l/main.jsonl") || { echo "STOP rows 1-$k (already claimed) changed"; exit 5; }
python3 - "$l/main.jsonl" "$new" "$min" <<'PY'
import json,sys
old=[json.loads(x) for x in open(sys.argv[1])]; new=[json.loads(x) for x in open(sys.argv[2])]; lo=int(sys.argv[3])
assert [r['order'] for r in new]==list(range(1,len(new)+1)), 'orders must run 1..N'
ids=[r['mapId'] for r in new]; assert len(set(ids))==len(ids), 'duplicate mapId'
o={r['mapId'] for r in old}; assert o<=set(ids), 'an old song is missing'
add=[r for r in new if r['mapId'] not in o]; assert add, 'no new songs'
bad=[r['mapId'] for r in add if not (lo<=r['seconds']<60 and r.get('ledger') in ('missing','active'))]
assert not bad, f'new songs outside {lo}-59 s or bad ledger: {bad[:5]}'
print(f'old {len(old)} new {len(new)} added {len(add)}')
PY
# No block or reader step may run across the swap.
exec 8>"$q/.reader.lock"; flock -n 8 || { echo "deferred: reader render/install running"; exit 75; }
for k in "$q"/work/*/.lock; do [[ -e $k ]] || continue; exec 7>"$k"; flock -n 7 || { echo "deferred: block $(basename "$(dirname "$k")") running"; exit 75; }; exec 7>&-; done
for f in queue-range.sh extension.sh; do cmp -s "$q/$f" "$r/$f" || { echo "STOP $f live and repo copies differ"; exit 5; }; done
cp -p "$l/main.jsonl" "$l/main.$old.jsonl"
for d in "$q" "$r"; do
  sed -i "s/$old/$sum/" "$d/queue-range.sh" "$d/extension.sh"
  sed -i "s/\$r.seconds>=60 and/\$r.seconds>=$min and/" "$d/extension.sh"
done
grep -q "$sum" "$q/queue-range.sh" && grep -q "$sum" "$q/extension.sh" && grep -q "seconds>=$min and" "$q/extension.sh" || { echo "STOP rewrite check failed"; exit 5; }
for f in queue-range.sh extension.sh; do cmp -s "$q/$f" "$r/$f"; bash -n "$q/$f"; done
cp "$new" "$l/main.jsonl.tmp" && mv -T "$l/main.jsonl.tmp" "$l/main.jsonl"
echo "SWAPPED main.jsonl $old -> $sum (rows $n -> $(wc -l < "$l/main.jsonl")), min seconds $min; old copy $l/main.$old.jsonl. Commit $r in .e5-song-service."
