#!/bin/bash
# Pico: guard-start.sh a|c|d check|start
# Starts a Spark's memory guard (host_supervisor.py) again after another team's model made it stop.
# The guard leaves STOP in host-<spark>, and launch.sh refuses to convert while that file exists or the guard is not running.
# check changes nothing. start needs the Coordinator's GO: it renames STOP, starts the guard and waits for its first reading.
# The guard takes its memory baseline at that moment, so the GPU must be empty and the other team's model unloaded.
# If the start fails, the guard is stopped and STOP is put back. No conversion or upload is started here.
# The old log stays, and each start writes a new one. The new pid differs: update scripts that read /proc/<old guard pid>/fd/1.
# A STOP that the guard put in a phase folder is reported, never removed: the Lead decides about that phase.
set -euo pipefail
L=$1 MODE=$2; [[ $L =~ ^[acd]$ && $MODE =~ ^(check|start)$ ]]
if systemctl --user is-active --quiet aero-chain-$L; then echo "stop the watcher first" >&2; exit 1; fi
ssh -o ConnectTimeout=15 dgx-spark-$L "bash -s $L $MODE" <<'R'
set -euo pipefail; umask 077; export SPARK=$1; MODE=$2
declare -A IP=([a]=100.100.104.55 [c]=100.104.252.20 [d]=100.106.162.35)
fail(){ echo "NOT READY: $*" >&2; exit 1; }
[[ $(tailscale ip -4) == "${IP[$SPARK]}" ]] || fail "wrong machine"
G=$HOME/aerobeat-prebake/host-$SPARK
D=gpu-2fa75fe/popular-$SPARK; [[ $SPARK != d ]] || D=candidate-072fded/host-2fa75fe
cd ~/aerobeat-prebake/xyquq5-ac7b558/$D
sha256sum -c --quiet <<'H' || fail "guard files changed"
f0764194e39896937db3aca40b4bb8df34251cf0f0e27123981fa8cb9cdf41b5  host_supervisor.py
899b8a153b4f0d8918eb168452c084f0bec3fdbf32d404d25c8cef44d5300fba  supervise.py
H
[[ -e $G/STOP && ! -e $G/guard.sock ]] || fail "STOP is missing or a guard still has its socket"
LAST=$(ls -t host*.log | head -n1)
# A planned stop (kill, for a rollback) ends with host-stop. Anything else needs a look first.
[[ $(tail -n1 "$LAST") =~ ^(RuntimeError: host memory trip$|\{\"event\": \"host-stop\") ]] || fail "the guard did not stop on memory or as planned: read $LAST"
echo "last stop, from $PWD/$LAST:"; { grep -E '"(admit|leave)"' "$LAST" || true; } | tail -n1; grep '"host-memory"' "$LAST" | tail -n2; tail -n1 "$LAST"
# The guard marks a running phase within the same second as its own STOP.
S=$(stat -c %Y $G/STOP); LEFT=$(find ~/aerobeat-prebake -path $G -prune -o -name STOP -newermt "@$((S - 5))" ! -newermt "@$((S + 5))" -print)
[[ -z $LEFT ]] || fail "phases stopped by the guard: $LEFT"
for f in $G/guard.lock /tmp/aerobeat-cpu-upload.lock /tmp/aerobeat-spark$SPARK-prebake{,-cpu,-gpu,-verifier}.lock; do [[ ! -e $f ]] || flock -n "$f" true || fail "$f is in use"; done
! pgrep -f '[h]ost_supervisor.py|[s]upervise.py|[n]ode pilot.mjs|scripts/[g]enerate.py|[g]pu-publish-batch.mjs' >/dev/null || fail "a guard, conversion or upload still runs"
[[ -z $(nvidia-smi --query-compute-apps=pid --format=csv,noheader) ]] || fail "the GPU is in use"
# The guard itself accepts 100 GiB. 105 leaves room for the first song, because admission needs 100 again.
F=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo); (( F >= 105 * 1048576 )) || fail "only $((F / 1048576)) GiB available"
echo "$SPARK ready: $((F / 1048576)) GiB available, GPU empty"
[[ $MODE == start ]] || exit 0
T=$(date +%s) LOG=host-$T.log
mv $G/STOP $G/STOP.before-$T
setsid nohup python3 -Bu host_supervisor.py </dev/null >$LOG 2>&1 & P=$!
ok=; for i in $(seq 100); do sleep 0.1; if grep -q '"host-memory"' $LOG && [[ -S $G/guard.sock ]]; then ok=1; break; fi; done
if [[ -z $ok || -e $G/STOP ]] || ! kill -0 $P 2>/dev/null; then
 kill $P 2>/dev/null || true; touch $G/STOP; cat $LOG >&2; mv $LOG failed-$T.log; fail "the guard did not start; STOP is back; read $PWD/failed-$T.log"
fi
head -n2 $LOG; echo "guard $SPARK runs: pid $P, log $PWD/$LOG"
R
