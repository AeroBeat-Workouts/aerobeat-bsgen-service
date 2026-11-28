// @ts-check
// Acceptance gate.
//
// Every generated package must pass AeroBeat's own intake before it is stored or
// served. A structural JSON check is not sufficient: it passed archives that intake
// then rejected, which cost a failed delivery and a broken playtest.
//
// The gate is a seam because the real implementation shells into the AeroBeat
// vendor package, which would drag a web dependency into this service. Local tests
// inject a fake gate; the real one is wired at runtime.

/**
 * @typedef {object} GateResult
 * @property {boolean} ok
 * @property {string} [code]
 * @property {string} [message]
 * @property {Record<string, unknown>} [manifest]
 */

/**
 * @typedef {object} AcceptanceGate
 * @property {(packagePath: string) => Promise<GateResult>} inspect
 */

/**
 * Gate that accepts everything. Only for tests that are not about acceptance.
 * Never wired in production: check-seams fails if this reaches a real bundle.
 * @returns {AcceptanceGate}
 */
export function createPermissiveGate() {
  return {
    async inspect() {
      return { ok: true, manifest: {} };
    },
  };
}

/**
 * Reject any package, for testing the failure path.
 * @param {string} code
 * @returns {AcceptanceGate}
 */
export function createRejectingGate(code = "provider_payload") {
  return {
    async inspect() {
      return { ok: false, code, message: "rejected by test gate" };
    },
  };
}