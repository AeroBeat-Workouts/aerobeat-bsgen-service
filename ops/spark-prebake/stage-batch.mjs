// Preserve manifest order. A drain leaves the next row unattempted; a failure
// identifies the row to reconcile separately before assigning the suffix.
export async function stageBatchRows(rows, closed, stage, log) {
  for (const row of rows) {
    if (closed()) return;
    let result;
    try {
      result = await stage(row);
    } catch (error) {
      log({status:'failed',mapId:row.mapId});
      throw error;
    }
    log(result);
  }
}
