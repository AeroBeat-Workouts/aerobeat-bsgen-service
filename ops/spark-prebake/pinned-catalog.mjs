// Catch-up pins use lowercase lookup IDs. The writer must copy the exact base ID.
export async function pinnedCatalog(catalog, takedowns, mapId, expected) {
  const check = async () => {
    if (await takedowns.get('beatsaver', mapId)) throw Error(`Takedown ${mapId}`);
  };
  await check();
  let baseId;
  return {
    async getChart(key) {
      const base = await catalog.getChart(key);
      if (!base?.mapId || base.mapId.toLowerCase() !== mapId.toLowerCase()) throw Error('Unexpected base map ID');
      baseId = base.mapId;
      return base;
    },
    async putChart(record) {
      if (!baseId || record.mapId !== baseId || (expected && record.chartKey !== expected)) throw Error('Unexpected output key');
      await check();
      await catalog.putChart(record);
    },
  };
}
