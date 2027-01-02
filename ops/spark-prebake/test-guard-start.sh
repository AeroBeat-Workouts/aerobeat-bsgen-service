#!/bin/bash
# Offline test of guard-start.sh on Pico: temporary home, fake memory and commands, private process list. Touches no Spark.
set -euo pipefail; cd "$(dirname "$(readlink -f "$0")")"
[[ ${1:-} == in ]] || exec unshare -rmpf --mount-proc bash "$0" in
mount -t tmpfs none /tmp; T=/tmp/t; mkdir -p $T/bin; export HOME=$T/home PATH=$T/bin:$PATH
mem(){ echo "MemAvailable: $(($1 * 1048576)) kB" >$T/mem; }; mem 110; mount --bind $T/mem /proc/meminfo
printf '#!/bin/bash\nexit 1\n' >$T/bin/systemctl
printf '#!/bin/bash\nexec bash -c "${@: -1}"\n' >$T/bin/ssh
printf '#!/bin/bash\necho 100.106.162.35\n' >$T/bin/tailscale; printf '#!/bin/bash\ncat /tmp/t/gpu\n' >$T/bin/nvidia-smi; : >$T/gpu; chmod +x $T/bin/*
G=$HOME/aerobeat-prebake/host-d D=$HOME/aerobeat-prebake/xyquq5-ac7b558/candidate-072fded/host-2fa75fe
reset(){ pkill -f '[h]ost_supervisor.py' || true; sleep 0.5; rm -rf $HOME; mkdir -p $G $D; cp host_supervisor.py $D/
 git show "$SUP:./supervise.py" >$D/supervise.py; touch $G/STOP $G/guard.lock; mem 110; : >$T/gpu
 printf '{"event": "host-memory", "delta_kib": 51851236}\nRuntimeError: host memory trip\n' >$D/host.log; }
SUP=$(for c in $(git log --format=%h -- supervise.py); do [[ $(git show $c:./supervise.py | sha256sum) != 899b8a15* ]] || { echo $c; break; }; done); [[ -n $SUP ]]
no(){ local want=$1; shift; if "$@" >$T/out 2>&1; then echo "FAIL: accepted, wanted: $want"; exit 1; fi; grep -q "$want" $T/out || { cat $T/out; exit 1; }; echo "ok refuses: $want"; }
run="bash guard-start.sh d"
reset; $run check >/dev/null; [[ -e $G/STOP && ! -e $G/guard.sock && $(ls $D | wc -l) == 3 ]]; echo "ok check changes nothing"
mem 104; no "only 104 GiB" $run start; mem 110
echo 1 >$T/gpu; no "GPU is in use" $run start; : >$T/gpu
echo x >>$D/supervise.py; no "files changed" $run start
reset; echo 'KeyError: 1' >>$D/host.log; no "did not stop on memory" $run start
reset; mkdir $HOME/aerobeat-prebake/p9; touch $HOME/aerobeat-prebake/p9/STOP; no "phases stopped by the guard" $run start
touch -d '-1 hour' $HOME/aerobeat-prebake/p9/STOP; $run check >/dev/null; echo "ok an older phase STOP does not block"
reset; rm $G/STOP; no "STOP is missing" $run start
reset; $run start; [[ -S $G/guard.sock && ! -e $G/STOP ]]; ls $G/STOP.before-* >/dev/null; pgrep -f '[h]ost_supervisor.py' >/dev/null; echo "ok starts"
no "STOP is missing" $run start
mem 50; sleep 1; [[ -e $G/STOP && ! -e $G/guard.sock ]]; ! pgrep -f '[h]ost_supervisor.py' >/dev/null; echo "ok the new guard still trips at 48 GiB"
mem 110; $run start >/dev/null; echo "ok starts again after a second trip"
reset; printf '#!/bin/bash\nexit 3\n' >$T/bin/python3; chmod +x $T/bin/python3; no "STOP is back" $run start; [[ -e $G/STOP ]]; echo "ok a failed start puts STOP back"
rm $T/bin/python3; $run start >/dev/null; echo "ok starts after a failed start"
kill $(pgrep -f '[h]ost_supervisor.py'); sleep 1; [[ -e $G/STOP && ! -e $G/guard.sock ]]; $run start >/dev/null; echo "ok starts after a planned stop"
flock /tmp/aerobeat-cpu-upload.lock sleep 3 & kill $(pgrep -f '[h]ost_supervisor.py'); sleep 1; no "is in use" $run start
pkill -f '[h]ost_supervisor.py' || true; echo "all passed"
