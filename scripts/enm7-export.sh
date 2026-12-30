#!/usr/bin/env bash
# enm7 catch-up dry run: read-only export of 30 days of activity and all playlists, then the plan.
# Usage: scripts/enm7-export.sh <private dir outside any repo>   (AWS profile: aerobeat, us-east-1)
# Reads only (dynamodb scan). Prints counts per hashed athlete; never prints ids or data.
# Delete <dir> afterwards: rm -rf <dir>
set -euo pipefail
DIR=${1:?private output dir}; umask 077; mkdir -p "$DIR"
case "$(realpath "$DIR")" in */.dsh/projects/*|*/.git/*) echo "use a private dir outside any repo" >&2; exit 2;; esac
HERE=$(cd "$(dirname "$0")/.." && pwd)
SINCE=$(date -u -d '31 days ago' +%Y-%m-%dT00:00:00.000Z)
# Activity events at or after SINCE (sk starts with the event time). Paginated by the CLI.
aws dynamodb scan --profile aerobeat --region us-east-1 --table-name aerobeat-activity \
  --filter-expression "sk >= :s AND (kind = :sp OR kind = :pp)" \
  --expression-attribute-values "{\":s\":{\"S\":\"$SINCE\"},\":sp\":{\"S\":\"song_play\"},\":pp\":{\"S\":\"playlist_play\"}}" \
  --output json > "$DIR/activity.raw.json"
# Playlists: pk playlist#<id> in aerobeat-meta (released/scheduled filtering happens in the plan: last 30 days).
aws dynamodb scan --profile aerobeat --region us-east-1 --table-name aerobeat-meta \
  --filter-expression "begins_with(pk, :p)" --expression-attribute-values '{":p":{"S":"playlist#"}}' \
  --projection-expression "id, #d, #s, title, songs" --expression-attribute-names '{"#d":"date","#s":"status"}' \
  --output json > "$DIR/playlists.raw.json"
node --input-type=module -e '
import fs from "node:fs";
const dir = process.argv[1];
const un = (v) => { const [t, x] = Object.entries(v)[0]; return t === "M" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, un(y)])) : t === "L" ? x.map(un) : t === "N" ? Number(x) : t === "BOOL" ? x : t === "NULL" ? null : x; };
const rows = (f) => JSON.parse(fs.readFileSync(`${dir}/${f}`)).Items.map((i) => un({ M: i }));
fs.writeFileSync(`${dir}/events.json`, JSON.stringify(rows("activity.raw.json")));
fs.writeFileSync(`${dir}/playlists.json`, JSON.stringify(rows("playlists.raw.json")));
' "$DIR"
rm -f "$DIR/activity.raw.json" "$DIR/playlists.raw.json"
TODAY=$(date -u -d '5 hours ago' +%Y-%m-%d)   # the service day: 05:00 UTC boundary
NODE_OPTIONS=--preserve-symlinks node "$HERE/scripts/enm7-catchup.js" --events "$DIR/events.json" --playlists "$DIR/playlists.json" --today "$TODAY"
echo "Done. Now delete the export: rm -rf $DIR"
