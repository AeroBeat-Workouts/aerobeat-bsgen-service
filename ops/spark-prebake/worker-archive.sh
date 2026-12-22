#!/usr/bin/env bash
# Emit only source for an isolated worker, never edit the paired review checkout.
set -euo pipefail
cd "$(dirname "$0")/../.."
installed=48e468e261a064d89711af5c8cbda2497c5756ab
batch=ee601669282b00d8bc0ac8a701fa68d3b6f407ba
preset=e9af8539b3fdbe251c8f2320a24a3714ae5c710f
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
# Keep the deployed converter and base fingerprint, not the paired branch's
# experimental Flow filter. Use only the deployed selected preset from e9af853.
git archive "$installed" src package.json | tar xf - -C "$root"
git archive "$preset" src/domain/selected-musical-profile.js | tar xf - -C "$root"
git archive "$batch" src/providers/beatsaver.js src/local/blob-store.js \
  src/pipeline/{generate,bake-stored-variant,musical-variants,selected-musical-baker,selected-musical-edits,selected-musical-windows,selected-rulebook-body,selected-rulebook-lanes,selected-rulebook-moments,stance-actions,variant-metadata,song-covers,stored-family}.js \
  src/pipeline/bake-cover.py src/prototype/turn-gestures.js | tar xf - -C "$root"
sed -i -e '/^ *flowChainFilter: converted.flowChainFilter,$/d' -e 's/ flowChainFilter: converted.flowChainFilter,//' "$root/src/pipeline/generate.js"
tar -C "$root" -cf - src package.json
