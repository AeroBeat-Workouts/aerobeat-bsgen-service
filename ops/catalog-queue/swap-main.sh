#!/usr/bin/env bash
# Switch to a refresh_order.py proposal (bb75 GO needed first).
# Usage: swap-main.sh <new-main-file> <sha256> <min-seconds> <refresh-summary.json>
# Checks: new file matches sha; its rows 1..K are byte-identical to the current main.jsonl, where K is the highest order any
# block has claimed (catalog-spark.json ranges and queue-range work dirs), so queued/installed songs keep their orders.
# After K only songs listed as removed in the summary may disappear. Orders run 1..N without gaps,
# mapIds are unique, and every new song meets the length floor.
# Then, with no queue-range block or reader render/install running (their flocks), it moves the file in and rewrites the
# pinned hash and the length floor in BOTH copies (live .e5-recovery/queue-range and repo ops/catalog-queue) identically.
set -euo pipefail; umask 077; cd ~/.dsh/projects/aerobeat
new=${1:?new main file}; sum=${2:?sha256}; min=${3:?min seconds}; summary=${4:?refresh summary}
[[ $sum =~ ^[0-9a-f]{64}$ && $min =~ ^[1-9][0-9]*$ ]] && (( min < 60 )) || { echo "bad args"; exit 2; }
l=$HOME/.local/state/aerobeat/catalog-list; q=.e5-recovery/queue-range; r=.e5-song-service/ops/catalog-queue
old=$(grep -o '[0-9a-f]\{64\} "$l/main.jsonl"' "$q/queue-range.sh" | cut -c1-64)
[[ $old =~ ^[0-9a-f]{64}$ ]] || { echo "STOP could not read the pinned main.jsonl hash from queue-range.sh"; exit 5; }
test "$(sha256sum "$l/main.jsonl" | cut -d' ' -f1)" = "$old" || { echo "STOP current main.jsonl does not match the pinned hash"; exit 5; }
test "$(sha256sum "$new" | cut -d' ' -f1)" = "$sum" || { echo "STOP new file sha mismatch"; exit 5; }
(cd .e5-song-service && git pull -q --rebase)
# Freeze claims before measuring the prefix, through installation.
exec 8>"$q/.reader.lock"; flock -n 8 || { echo "deferred: reader render/install running"; exit 75; }
exec 6>>"$l/main.jsonl.lock"; flock -x -n 6 || { echo "deferred: a queue-range block is running"; exit 75; }
n=$(wc -l < "$l/main.jsonl")
# Ranges that start past the end of main.jsonl (own-range songs such as 950001+) do not claim catalog rows.
K=$({ jq -r --argjson n "$n" '.[]|select(.first<=$n)|.last' .e5-song-service/ops/spark-prebake/catalog-spark.json; for d in "$q"/work/*-*; do if [[ -d $d ]]; then echo "${d##*-}"; fi; done; } | sort -n | tail -1)
[[ $K =~ ^[0-9]+$ ]] && (( K > 0 && K <= n )) || { echo "STOP could not find the highest claimed order"; exit 5; }
cmp -s <(head -"$K" "$new") <(head -"$K" "$l/main.jsonl") || { echo "STOP rows 1-$K (already claimed) changed"; exit 5; }
python3 -I - "$l/main.jsonl" "$new" "$min" "$summary" <<'PY'
import json, math, sys
old=[json.loads(x) for x in open(sys.argv[1])]; new=[json.loads(x) for x in open(sys.argv[2])]; lo=int(sys.argv[3])
summary=json.load(open(sys.argv[4]))
assert summary['songs_before']==len(old) and summary['songs_after']==len(new), 'refresh counts mismatch'
removed=summary['removed']
assert isinstance(removed,list) and all(isinstance(i,str) for i in removed), 'invalid removed list'
assert [r['order'] for r in new]==list(range(1,len(new)+1)), 'orders must run 1..N'
ids=[r['mapId'] for r in new]; assert len(set(ids))==len(ids), 'duplicate mapId'
o={r['mapId'] for r in old}; missing=o.difference(ids)
# The summary can also include removals from the separate short list.
unlisted=missing.difference(removed)
assert not unlisted, f'unlisted removals: {sorted(unlisted)[:5]}'
add=[r for r in new if r['mapId'] not in o]
bad=[r['mapId'] for r in add if not (math.isfinite(r['seconds']) and lo<=r['seconds'] and r.get('ledger') in ('missing','active'))]
assert not bad, f'new songs below {lo} s, invalid length or bad ledger: {bad[:5]}'
print(f'old {len(old)} new {len(new)} added {len(add)} removed {len(missing)}')
PY
# No block or reader step may run across the swap. Every queue-range.sh run holds a shared lock on main.jsonl.lock for its
# whole life (only in the version that has it: refuse otherwise), so the exclusive lock below covers a block started at any time.
for f in queue-range.sh extension.sh; do cmp -s "$q/$f" "$r/$f" || { echo "STOP $f live and repo copies differ"; exit 5; }; done
grep -q 'main.jsonl.lock' "$q/queue-range.sh" || { echo "STOP live queue-range.sh does not take main.jsonl.lock; install that version first"; exit 5; }
# Build and check the rewritten scripts first, then switch all three files in a row.
t=$(mktemp -d "$q/next-main/swap.XXXXXX")
for f in queue-range.sh extension.sh; do sed -E -e "s/$old/$sum/" -e "s/[$]r[.]seconds>=[0-9]+ and/\$r.seconds>=$min and/" "$q/$f" > "$t/$f"; bash -n "$t/$f"; done
[[ $(grep -c "$sum" "$t/queue-range.sh") == 1 && $(grep -c "$sum" "$t/extension.sh") == 1 && $(grep -c "seconds>=$min and" "$t/extension.sh") == 1 ]] || { echo "STOP rewrite check failed"; exit 5; }
! grep -q "$old" "$t/queue-range.sh" "$t/extension.sh" || { echo "STOP old hash still present"; exit 5; }
cp -p "$l/main.jsonl" "$l/main.$old.jsonl"; cp "$new" "$l/main.jsonl.tmp"
echo "rollback: cp -p $l/main.$old.jsonl $l/main.jsonl and restore both script pairs with git checkout ops/catalog-queue/{queue-range,extension}.sh (then copy to $q)"
mv -T "$l/main.jsonl.tmp" "$l/main.jsonl"
for f in queue-range.sh extension.sh; do cp "$t/$f" "$q/$f.tmp"; mv -T "$q/$f.tmp" "$q/$f"; cp "$t/$f" "$r/$f"; done
for f in queue-range.sh extension.sh; do cmp -s "$q/$f" "$r/$f" || { echo "STOP $f copies differ after swap"; exit 5; }; done
rm -rf "$t"
echo "Not done here: refresh_order.py also swaps short-under-60s.jsonl and refresh-since.txt (f979 does those); min must equal its SHORTEST."
echo "SWAPPED main.jsonl $old -> $sum (rows $n -> $(wc -l < "$l/main.jsonl")), min seconds $min; old copy $l/main.$old.jsonl. Commit $r in .e5-song-service."
