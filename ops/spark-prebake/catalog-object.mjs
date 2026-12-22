// Existing catalog packages can predate the digest directory layout. Keep
// this read allowlist separate from the stricter layout for new staged writes.
export function matchesCatalogObject(record, key) {
  const digest = record?.packageSha256;
  if (!/^[a-f0-9]{64}$/.test(key) || !/^[a-f0-9]{64}$/.test(digest) || record.chartKey !== key) return false;
  return ['', `.${digest}`, `/${digest}`].some(suffix =>
    record.packageBlobKey === `converted/${key}${suffix}.json.gz`);
}
