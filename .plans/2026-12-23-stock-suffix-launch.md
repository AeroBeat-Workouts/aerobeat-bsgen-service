# Launch A p21 and C p20

December 23, 2026. Launched after fcb's OK. The commands below have been used; do not run them again.

| Spark | Phase | Started (PM ET) | Supervisor / worker | First song staged | Intake ends Dec 24 |
|---|---|---|---|---|---|
| A | p21 | 9:18:59 | 2824769 / 2824771 | 9714 at 9:20:05 | 8:18:57 PM ET |
| C | p20 | 9:19:06 | 4130787 / 4130789 | 35dac at 9:20:30 | 8:19:04 PM ET |

Code check: the phase and service files on A p20, C p19 and D p17 are identical, and
unchanged since those phases started. The plan records D p17 as 00264fab. That
combined hash was not recomputed, because its exact file order was not found.

Derrick, 8:54 PM ET, relayed by bb75: "I approve new BeatSaver downloads for local
storage and conversion and lift any and all future holds on this". This replaces the
8:04 PM ET stop for A and C. Spark D and all uploads stay with Backend3.

`next-suffix.py` copies the last phase's code, drops the rows it already processed and
any row in `stock-holds.json`, and writes a new 23-hour window. Old phases and their
STOP markers are not changed.

| Spark | From | New | Rows | First | assigned.json SHA-256 |
|---|---|---|---|---|---|
| A | p20 | p21 | 2,956 | 9714 | 418550ae8c47f74f1e7840a0d832bd94595b679ccba2b7f8e23125604e54b196 |
| C | p19 | p20 | 2,975 | 35dac | 8f48f90fb6f238c016e703d72bfe6eb867bbfc2c5de722cb0e098f153b49b8c7 |

## Commands

From `ops/spark-prebake`, first `scp next-suffix.py stock-holds.json dgx-spark-a:/tmp/`
and the same for `dgx-spark-c`. Then run on Spark A:

```bash
set -eu; umask 077
cd ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64
python3 -B /tmp/next-suffix.py . p20 p21 /tmp/stock-holds.json
cd p21
echo "418550ae8c47f74f1e7840a0d832bd94595b679ccba2b7f8e23125604e54b196  assigned.json" | sha256sum -c
export IQ566_STAGE_BATCH=a CHART_BUCKET=aerobeat-charts-843645575621
bash launch.sh offline
bash launch.sh cleared "$(cat gpu-claim)"
```

On Spark C, the same with C's values:

```bash
set -eu; umask 077
cd ~/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/continuous-64
python3 -B /tmp/next-suffix.py . p19 p20 /tmp/stock-holds.json
cd p20
echo "8f48f90fb6f238c016e703d72bfe6eb867bbfc2c5de722cb0e098f153b49b8c7  assigned.json" | sha256sum -c
export IQ566_STAGE_BATCH=c CHART_BUCKET=aerobeat-charts-843645575621
bash launch.sh offline
bash launch.sh cleared "$(cat gpu-claim)"
```

To stop a phase: `touch STOP` in its directory. The current song finishes first.
