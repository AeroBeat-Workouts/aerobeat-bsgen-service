// Catalog order is arbitrary. Group by exact parent, then compare with the
// newest analyzed base once the complete scan (including takedowns) finishes.
function parentKey(mapId, chartKey, sha, version) {
  return JSON.stringify([mapId, chartKey, sha, version]);
}
function selectorKey({ profile, mode, lane, knees }) {
  return JSON.stringify([profile, mode, lane, knees]);
}

export function variantProgress({ variantSelections, variantHeuristicVersion }) {
  const required = new Set(variantSelections.map(selectorKey));
  if (!variantHeuristicVersion || !required.size) throw Error('Missing variant recipe');
  const seen = new Map();
  return {
    observe(id, row) {
      if (row.variantHeuristicVersion !== variantHeuristicVersion || !row.selectedMusicalProfile ||
          !row.baseChartKey || !row.basePackageSha256 || !row.bsgenVersion || !row.chartKey || !row.packageSha256) return;
      const selection = selectorKey(row.selectedMusicalProfile);
      if (!required.has(selection)) return;
      const key = parentKey(id, row.baseChartKey, row.basePackageSha256, row.bsgenVersion);
      if (!seen.has(key)) seen.set(key, new Set());
      seen.get(key).add(selection);
    },
    remaining(id, base) {
      const done = seen.get(parentKey(id, base.chartKey, base.packageSha256, base.bsgenVersion));
      return variantSelections.filter(selection => !done?.has(selectorKey(selection)));
    },
  };
}
