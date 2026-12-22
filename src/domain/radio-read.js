// @ts-check
import { ServiceError } from "./errors.js";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** @param {number} dayStartMs */
function broadcastDay(dayStartMs) {
  return { date: new Date(dayStartMs).toISOString().slice(0, 10), dayStartMs };
}

/**
 * @typedef {{startSec: number, endSec: number}} Slot
 * @typedef {{date: string, stations: Record<string, Slot[]>}} Schedule
 * @typedef {{id: string, name: string, cover: string, description: string, minNps: number, maxNps: number | null, tier: string}} Station
 * @typedef {{stations: Station[], readDay: (date: string) => Promise<Schedule | null>, releaseHourUtc?: number}} Radio
 */

/**
 * Only the server clock selects files. A missing broadcast is off air, never rebuilt on demand.
 * @param {Radio} radio
 * @param {number} nowMs
 * @param {string} [stationId]
 */
export async function readRadio({ stations, readDay, releaseHourUtc = 5 }, nowMs, stationId) {
  if (stationId !== undefined && !stations.some(s => s.id === stationId)) {
    throw new ServiceError("provider_not_found", "No such radio station");
  }
  const offset = releaseHourUtc * HOUR_MS;
  const dayStartMs = Math.floor((nowMs - offset) / DAY_MS) * DAY_MS + offset;
  const today = broadcastDay(dayStartMs);
  const day = await readDay(today.date);
  if (stationId === undefined) {
    const elapsed = (nowMs - dayStartMs) / 1000;
    return { ...today, stations: stations.map(({ id, name, cover, description, minNps, maxNps, tier }) => {
      const slots = day?.stations[id] ?? [];
      const currentSlot = slots.find(slot => slot.startSec <= elapsed && elapsed < slot.endSec + 10) ?? null;
      return { id, name, cover, description, minNps, maxNps, tier, offAir: slots.length === 0, currentSlot };
    }) };
  }

  let tomorrow = null;
  if (nowMs >= dayStartMs + DAY_MS - HOUR_MS) {
    const next = broadcastDay(dayStartMs + DAY_MS);
    const nextDay = await readDay(next.date);
    tomorrow = { ...next, slots: nextDay?.stations[stationId] ?? [] };
  }
  return { stationId, ...today, slots: day?.stations[stationId] ?? [], tomorrow };
}
