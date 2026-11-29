#!/usr/bin/env bash
# Set up a bsgen GPU worker host. Idempotent: rerunning skips finished steps.
#
# Run from a DSH host (pico, cookie, chip, byte), not from a Spark:
#   ops/setup-gpu-worker.sh <ssh-target> [dir]
#   ops/setup-gpu-worker.sh derrick@dgx-spark-b            # dir defaults to aerobeat-worker
#
# Why it is pushed from here: the Sparks' own internet is slow (60–150 KB/s measured),
# so everything is downloaded on this host and copied over Tailscale. It also means a
# Spark never needs outbound package access.
#
# Installs, all under ~/<dir> on the target (home directory only, no root):
#   bsgen/    gambit-bsgen checkout at the pinned commit, with the native rules library
#             rebuilt for the target CPU (shipped .so is x86-64 only)
#   .venv/    Python 3.12 venv: torch (CUDA wheel matching the target), bsgen deps
#   bin/      static ffmpeg/ffprobe
#   node/     Node 22
#   weights   bsgen model snapshot in ~/.cache/huggingface (copied, not fetched)
# Then verifies: torch sees the GPU, the rules library imports, and bsgen --help runs.
#
# GPU use on a Spark needs a window from the Spark Center Coordinator. By default this
# script touches no GPU at all (a stray CUDA process blocks the Spark Center's stop
# proof). Set GPU_CHECK=1 only inside an agreed window to run a tiny matmul check.
set -euo pipefail

TARGET="${1:?usage: setup-gpu-worker.sh <ssh-target> [dir]}"
DIR="${2:-aerobeat-worker}"
HERE="$(cd "$(dirname "$0")" && pwd)"
PROJECTS="$(cd "$HERE/../.." && pwd)"
BSGEN_SRC="${BSGEN_SRC:-$PROJECTS/gambit-bsgen}"
CACHE="${AEROBEAT_WORKER_CACHE:-$HOME/.cache/aerobeat-worker}"
TORCH_VERSION="${TORCH_VERSION:-2.13.0}"
NODE_VERSION="${NODE_VERSION:-22.22.0}"
HF_REPO_CACHE="$HOME/.cache/huggingface/hub/models--cata121--bsgen-1.0"
# Where to get weights if this host has none: an ssh host with them in its HF cache.
WEIGHTS_FROM="${WEIGHTS_FROM:-cookie}"

say() { printf '\n== %s\n' "$*"; }
remote() { ssh -o BatchMode=yes "$TARGET" "$@"; }

say "target"
ARCH="$(remote uname -m)"
CUDA="$(remote 'nvidia-smi --query-gpu=name,compute_cap --format=csv,noheader 2>/dev/null | head -1' || true)"
echo "arch=$ARCH gpu=${CUDA:-none}"
case "$ARCH" in
  aarch64) PLAT=(--platform manylinux_2_28_aarch64 --platform manylinux_2_27_aarch64 --platform manylinux_2_17_aarch64 --platform manylinux2014_aarch64); NODE_ARCH=arm64; FF_ARCH=arm64; CUDA_TAG="${CUDA_TAG:-cu130}" ;;
  x86_64)  PLAT=(--platform manylinux_2_28_x86_64 --platform manylinux_2_17_x86_64 --platform manylinux2014_x86_64); NODE_ARCH=x64; FF_ARCH=amd64; CUDA_TAG="${CUDA_TAG:-cu124}"; TORCH_VERSION="${TORCH_VERSION_X86:-2.6.0}" ;;
  *) echo "unsupported arch $ARCH" >&2; exit 1 ;;
esac
WHEELS="$CACHE/wheels-$ARCH-$CUDA_TAG-torch$TORCH_VERSION"
mkdir -p "$WHEELS" "$CACHE"
# A private pip on this host for downloads (system python may have none).
[ -x "$CACHE/pipvenv/bin/python" ] || python3 -m venv "$CACHE/pipvenv"
PIP="$CACHE/pipvenv/bin/python -m pip"

say "download wheels on this host ($WHEELS)"
P=(--only-binary=:all: "${PLAT[@]}" --python-version 3.12 --implementation cp -d "$WHEELS" -q)
if ! ls "$WHEELS"/torch-*.whl >/dev/null 2>&1; then
  $PIP download "${P[@]}" --no-deps "torch==$TORCH_VERSION+$CUDA_TAG" --index-url "https://download.pytorch.org/whl/$CUDA_TAG"
fi
# torch's CUDA runtime wheels. Some exact pins are not published for aarch64; the
# loose set below is what torch actually loads for single-GPU inference.
$PIP download "${P[@]}" --no-deps \
  "nvidia-cudnn-cu13" "nvidia-cusparselt-cu13" "nvidia-nvshmem-cu13" "nvidia-nccl-cu13" "triton" \
  --index-url "https://download.pytorch.org/whl/$CUDA_TAG" --extra-index-url https://pypi.org/simple 2>/dev/null || true
$PIP download "${P[@]}" \
  huggingface_hub librosa numpy pillow safetensors scipy soundfile \
  filelock typing_extensions sympy networkx jinja2 fsspec setuptools
# Keep one version per package (resolver can fetch two of a transitive dep).
python3 - "$WHEELS" << 'PY'
import os, re, sys
d = sys.argv[1]; seen = {}
for f in sorted(os.listdir(d)):
    if not f.endswith(".whl"): continue
    name = re.split(r"-\d", f, 1)[0].lower().replace("_", "-")
    if name in seen: os.remove(os.path.join(d, seen[name]))
    seen[name] = f
PY
[ -f "$CACHE/node-$NODE_ARCH.tar.xz" ] || curl -sSL "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-linux-$NODE_ARCH.tar.xz" -o "$CACHE/node-$NODE_ARCH.tar.xz"
[ -f "$CACHE/ffmpeg-$FF_ARCH.tar.xz" ] || curl -sSL "https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-$FF_ARCH-static.tar.xz" -o "$CACHE/ffmpeg-$FF_ARCH.tar.xz"
[ -f "$CACHE/rustup-init.sh" ] || curl -sSf https://sh.rustup.rs -o "$CACHE/rustup-init.sh"

say "copy to $TARGET:~/$DIR"
remote "mkdir -p ~/$DIR/wheels ~/$DIR/dl ~/.cache/huggingface/hub"
rsync -a --delete "$WHEELS/" "$TARGET:$DIR/wheels/"
rsync -a "$CACHE/node-$NODE_ARCH.tar.xz" "$CACHE/ffmpeg-$FF_ARCH.tar.xz" "$CACHE/rustup-init.sh" "$TARGET:$DIR/dl/"
rsync -a --delete --exclude .git --exclude .venv --exclude '/out*' --exclude '/gen*/' --exclude '/probe*' --exclude '/v11-*' --exclude '/verify*' --exclude '*.egg-info' \
  --exclude native/target --exclude testdata --exclude '*.so' "$BSGEN_SRC/" "$TARGET:$DIR/bsgen/"
if [ ! -d "$HF_REPO_CACHE" ]; then
  mkdir -p "$(dirname "$HF_REPO_CACHE")"
  rsync -a "$WEIGHTS_FROM:.cache/huggingface/hub/models--cata121--bsgen-1.0" "$(dirname "$HF_REPO_CACHE")/"
fi
rsync -a "$HF_REPO_CACHE" "$TARGET:.cache/huggingface/hub/"
git -C "$BSGEN_SRC" rev-parse HEAD > "$CACHE/bsgen-commit" && rsync -a "$CACHE/bsgen-commit" "$TARGET:$DIR/bsgen-commit"

say "install on target"
remote GPU_CHECK="${GPU_CHECK:-0}" bash -s "$DIR" << 'REMOTE'
set -euo pipefail
cd ~/"$1"
[ -x node/bin/node ] || { mkdir -p node && tar xJf dl/node-*.tar.xz -C node --strip-components=1; }
[ -x bin/ffmpeg ] || { mkdir -p bin && tar xJf dl/ffmpeg-*.tar.xz -C bin --strip-components=1 --wildcards '*/ffmpeg' '*/ffprobe'; }
[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/pip install -q --no-index --no-deps wheels/*.whl
[ -x ~/.cargo/bin/cargo ] || sh dl/rustup-init.sh -y --profile minimal --no-modify-path >/dev/null
# shellcheck disable=SC1090
. ~/.cargo/env
(cd bsgen && PATH="$PWD/../.venv/bin:$PATH" python scripts/build_native.py >/dev/null)
file bsgen/bsgen/_rules.abi3.so | grep -q "$(uname -m | sed 's/x86_64/x86-64/;s/aarch64/aarch64/')"
cat > env.sh << EOF
# Source before running bsgen on this host.
export PATH="\$HOME/$1/bin:\$HOME/$1/node/bin:\$HOME/$1/.venv/bin:\$PATH"
EOF
. ./env.sh
echo "verify:"
if [ "$GPU_CHECK" = 1 ]; then
  python -c "import torch; assert torch.cuda.is_available(), 'no CUDA'; x = torch.randn(512, 512, device='cuda'); print('  torch', torch.__version__, torch.cuda.get_device_name(0), 'matmul ok' if float((x @ x).abs().sum()) > 0 else 'BAD')"
else
  python -c "import torch; print('  torch', torch.__version__, 'cuda build', torch.version.cuda, '(GPU not touched; GPU_CHECK=1 to test)')"
fi
python -c "import sys; sys.path.insert(0, 'bsgen'); from bsgen import _rules; print('  native rules ok')"
(cd bsgen && python scripts/generate.py --help >/dev/null && echo "  bsgen cli ok")
ffmpeg -version | head -1 | sed 's/^/  /'
node --version | sed 's/^/  node /'
echo "  bsgen commit $(cat bsgen-commit | cut -c1-12)"
REMOTE

say "done"
echo "Source ~/$DIR/env.sh on $TARGET, then run bsgen from ~/$DIR/bsgen."
