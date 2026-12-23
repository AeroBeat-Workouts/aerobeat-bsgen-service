#!/usr/bin/env bash
# Stream pinned player source layers. Extract with GNU tar -ixf - into an
# empty directory, then git apply --recount restart.patch there. Not a Lambda.
set -euo pipefail
cd "$(dirname "$0")/../.."
player=195d355e3c03fdc440dd26e3efb3977089b9ed35
restart=e1caae8f04eaffa8bb7d146a018b126faf5b1010
# Same converter and selected preset as the CPU family worker. Do not take
# the experimental Flow postprocessor or the synchronous batch generate.js.
git archive 48e468e261a064d89711af5c8cbda2497c5756ab src package.json
git archive e9af8539b3fdbe251c8f2320a24a3714ae5c710f src/domain/selected-musical-profile.js
git archive 072fdedd0e365ec6855974d68125f46bba14cc44 src/providers/beatsaver.js src/local/blob-store.js \
  src/pipeline/{bake-stored-variant,musical-variants,selected-musical-baker,selected-musical-edits,selected-musical-windows,selected-rulebook-body,selected-rulebook-lanes,selected-rulebook-moments,stance-actions,variant-metadata,song-covers,stored-family}.js \
  src/pipeline/bake-cover.py src/prototype/turn-gestures.js
git archive "$player" src/{domain/ready-chart,local/queue-store,pipeline/family-backfill,pipeline/generate,seams/contracts}.js \
  test/{spark-cache-queue.test.js,musical-pipeline.test.js,helpers}
# Rebase the restart delta's four overlapping context lines onto selection
# joins. Keep requestSelection in the serialized local mutation list.
patch=$(git diff --no-color -U1 e88e8afc46d6691db436dbb6918b0c2c8a57c3a6 "$restart" -- src/{pipeline/generate,local/queue-store,seams/contracts}.js |
  sed -e 's/"joinLive", "claim"/"joinLive", "requestSelection", "claim"/' \
      -e '/^         payload: { recipe: p.baseRecipe/c\           ...(selection ? { [`requested_${p.key}`]: selection } : {}) },' \
      -e 's/What the worker needs: recipe, chartKey, purpose\./Recipe, chartKey, purpose and requested selections./' \
      -e '/^  \* @property .* complete$/i\  * @property {(id: string, key: string, profile: object) => Promise<WorkItem | null>} requestSelection')
git archive --add-virtual-file="restart.patch:$patch"$'\n' "$restart" scripts/run-tests.js \
  src/{api/handler,domain/errors,domain/job-failure,domain/restart-limit,local/settings-picks,pipeline/beatsaver-gate}.js \
  test/{job-failure,restart-limit}.test.js
