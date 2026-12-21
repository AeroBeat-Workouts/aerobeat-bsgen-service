// The installed pipeline (unlike the source checkout) repairs BeatSaver audio on reads.
export function patchPipeline(text) {
  function replaceOnce(before, after) {
    const start = text.indexOf(before);
    if (start < 0 || start !== text.lastIndexOf(before)) {
      throw new Error(`Expected one pipeline anchor: ${before}`);
    }
    text = text.replace(before, after);
  }

  replaceOnce(`    async lookup(rawRef, recipeInput) {
      const p3 = await prepare(rawRef, recipeInput, "lookup");
      const hit = await cachedOrReconverted(p3, { convert: false });`,
    `    async lookup(rawRef, recipeInput, { readOnly = false } = {}) {
      const p3 = await prepare(rawRef, recipeInput, "lookup");
      const hit = await cachedOrReconverted({ ...p3, readOnly }, { convert: false });`);

  // Both exact and compatible hits pass through deliver's digest check first.
  replaceOnce(`    const association = sourceFields(p3.meta);
    if (record3.provider === "beatsaver" && association.sourceVersionHash`,
    `    if (p3.readOnly) return record3;
    const association = sourceFields(p3.meta);
    if (record3.provider === "beatsaver" && association.sourceVersionHash`);

  replaceOnce(`    async fetchPackage(record3) {
      await assertNotTakenDown(record3);
      record3 = await sourceAudio.ensure(record3);`,
    `    async fetchPackage(record3, { readOnly = false } = {}) {
      await assertNotTakenDown(record3);
      if (!readOnly) record3 = await sourceAudio.ensure(record3);`);
  replaceOnce('    async hasSongCovers(stem) {',
    `    async hasSongCover128(stem) {
      return blobs.has(\`playlist-covers/\${stem}.128.ktx2\`);
    },
    async hasSongCovers(stem) {`);
  return text;
}
