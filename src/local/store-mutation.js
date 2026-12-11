// Serialize mutations of one local JSON store, including separate factory instances.
// Production uses conditional Dynamo writes; this keeps the local adapter equivalent.
const pending = new Map();

/** @template T @param {string} file @param {()=>Promise<T>} action @returns {Promise<T>} */
export function mutateStore(file, action) {
  const current = (pending.get(file) ?? Promise.resolve()).then(action);
  const settled = current.then(() => undefined, () => undefined);
  pending.set(file, settled);
  void settled.then(() => { if (pending.get(file) === settled) pending.delete(file); });
  return current;
}
