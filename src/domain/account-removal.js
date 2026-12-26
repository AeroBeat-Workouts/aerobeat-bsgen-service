import { ServiceError } from "./errors.js";

// This finalizer runs only AFTER application-data cleanup. A minimized athlete
// row, not a new queue, lets the existing nightly task retry provider removal.
export function createAccountRemoval({ athletes, removeIdentity, cancelBilling }) {
  for (const name of ["get", "prepareRemoval", "pendingRemovals", "remove"]) if (typeof athletes?.[name] !== "function") throw new Error(`account removal requires athletes.${name}`);
  if (typeof removeIdentity !== "function") throw new Error("account removal requires removeIdentity");
  async function finish(athleteId) {
    const account = await athletes.get(athleteId);
    if (!account) return { deleted: true };
    if (!account.deleting && account.billingRef) {
      if (typeof cancelBilling !== "function") throw new ServiceError("provider_unavailable", "Billing cancellation is not configured; account removal has not started.");
      await cancelBilling(account);
    }
    const marker = await athletes.prepareRemoval(athleteId);
    if (!marker) return { deleted: true };
    try {
      for (const identity of marker.identities) await removeIdentity(identity);
      await athletes.remove(athleteId);
    } catch (cause) {
      const error = new ServiceError("internal", "Application data was removed; final account removal is pending automatic retry.", { deletionPending: true });
      error.cause = cause;
      throw error;
    }
    return { deleted: true };
  }
  return {
    finish,
    async resume() {
      let completed = 0, failed = 0;
      for (const athleteId of await athletes.pendingRemovals()) {
        try { await finish(athleteId); completed++; }
        catch { failed++; }
      }
      return { completed, failed };
    },
  };
}
