# Query Spark conversion coverage

The local database is a planning snapshot, not a scheduler or a playback test. Keep it private under `.work/spark-prebake/coverage.sqlite` in the service checkout. It does not affect serving, queue priority or publication. Never transfer Create data to a Spark.

Open the file read-only with SQLite or Python `sqlite3.connect('file:.work/spark-prebake/coverage.sqlite?mode=ro', uri=True)`. Run these saved views:

```sql
SELECT * FROM snapshot;
SELECT * FROM remaining_by_priority;
SELECT * FROM remaining_by_variant;
SELECT comparison,bsgen,heuristic,count(*) FROM version_gaps GROUP BY 1,2,3;
SELECT * FROM remaining_covers;
SELECT priority,state,analysis,bsgen,count(*) FROM song GROUP BY 1,2,3,4;
```

`remaining_by_priority` includes unconfirmed bases. `remaining_by_variant` splits those from analyzed work. Do not schedule from these totals alone. A takedown is excluded. An unresolved base is not proof of missing audio. Old charts can still serve. `variants` expands each song to 18 selected profiles; a record represents one package, not a difficulty. `recorded` means the ledger confirms the selector and one compatible inventoried package matches that base. It is not an independent header check. `ledger-only` means the selector was confirmed but no unique package could be bound. `version_gaps` compares observed package tags to the snapshot target; unknown is not outdated. Mode, lane and knees version fields are nullable. The observed musical-variants envelope has a shared schema and planner; do not invent three independent versions.

`covers` expands each song to 128, 256 and 512. `listed` means matching versioned object metadata, not public availability. Keep 128 private. A source hash comes from the exact base when available, otherwise from a single observed cover version. `cover_object` retains unmatched inventory. SHA-256 comes from checksums, not ETags. Cover time is receipt time. Encoder version comes from a matching staged file. Missing fields are NULL.

## Local refresh

Start only with approved writer clearance, under the local single-writer lock and memory limits. Run from this checkout using existing local files. The command replaces the database atomically; it does not update its inputs. Supply all approved inputs on each refresh.

```sh
umask 077
mkdir -p .work/spark-prebake
python3 -B ops/spark-prebake/coverage.py INVENTORY PLAYLISTS.json CHARTS.jsonl COVERS .work/spark-prebake/coverage.sqlite
python3 -B ops/spark-prebake/test_coverage.py
```

`INVENTORY` contains the scheduled `ledger.json` and popularity-ordered `backfill-ids.txt`. `PLAYLISTS.json` is a saved public playlists response. Daily IDs start with `daily-`; other supplied playlists are curated. Rank is the supplied list order, not a live play count. `CHARTS.jsonl` contains decoded catalog records. `COVERS` contains `postpilot.tsv`, `new-only.jsonl` and optional staged textures. The default bsgen comparison target is 1.5.3; override with `--target-bsgen` when approved. The heuristic comes from the ledger.

Optional `--uploads` accepts a private normalized JSON array with opaqueId, state, analysis and observed base metadata. Matching normalized chart rows use provider `create` and the same opaque map ID. Do not pass raw account data. Without that input, Create coverage is unknown, not zero. The first December 20 snapshot uses catalog only. It has no historical version tags in the chart export, no independent per-mode versions and no unpublished playlist priority data.
