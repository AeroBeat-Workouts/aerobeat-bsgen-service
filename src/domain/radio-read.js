// @ts-check
import { ServiceError } from "./errors.js";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** @param {number} dayStartMs */
function broadcastDay(dayStartMs) {
  return { date: new Date(dayStartMs).toISOString().slice(0, 10), dayStartMs };
}

/**
 * @typedef {{i: number, startSec: number, endSec: number, provider: string, mapId: string}} Slot
 * @typedef {{date: string, stations: Record<string, Slot[]>}} Schedule
 * @typedef {{id: string, name: string, cover: string, description: string, minNps: number, maxNps: number | null, tier: string}} Station
 * @typedef {{stations: Station[], readDay: (date: string) => Promise<Schedule | null>, releaseHourUtc?: number}} Radio
 */

/** @param {number} nowMs @param {number} [releaseHourUtc] */
export function currentDay(nowMs, releaseHourUtc = 5) {
  const offset = releaseHourUtc * HOUR_MS;
  return broadcastDay(Math.floor((nowMs - offset) / DAY_MS) * DAY_MS + offset);
}

/** @param {Radio} radio @param {number} nowMs @param {string} song */
export async function radioServes(radio, nowMs, song) {
  if (!song.startsWith('beatsaver:')) return false;
  const today = currentDay(nowMs, radio.releaseHourUtc);
  const days = [today];
  if (nowMs >= today.dayStartMs + DAY_MS - HOUR_MS) days.push(broadcastDay(today.dayStartMs + DAY_MS));
  for (const { date } of days) {
    const day = await radio.readDay(date);
    if (day && radio.stations.some(({ id }) => day.stations[id]?.some(s => `${s.provider}:${s.mapId.toLowerCase()}` === song))) return true;
  }
  return false;
}

/** @param {Radio} radio @param {number} nowMs @param {import('./activity.js').ActivityEvent} event */
export async function checkRadioPlay(radio, nowMs, event) {
  const today = currentDay(nowMs, radio.releaseHourUtc);
  const { stationId, stationDate = today.date, slot, joinedAtSec = 0 } = event;
  // A final slot can be posted or retried across the broadcast boundary.
  const day = stationDate === today.date ? today : broadcastDay(today.dayStartMs - DAY_MS);
  if (!stationId || stationDate !== day.date || !radio.stations.some(s => s.id === stationId)) {
    throw new ServiceError('invalid_request', 'Unknown radio station or day');
  }
  const entry = (await radio.readDay(day.date))?.stations[stationId]?.find(s => s.i === slot);
  if (!entry || `${entry.provider}:${entry.mapId.toLowerCase()}` !== event.song
    || joinedAtSec >= entry.endSec - entry.startSec || day.dayStartMs + 1000 * (entry.startSec + joinedAtSec) > nowMs) {
    throw new ServiceError('invalid_request', 'Invalid radio slot');
  }
  event.stationDate = day.date;
  event.durationSec = Math.min(event.durationSec ?? 0, entry.endSec - entry.startSec - joinedAtSec);
  if (event.feverSec !== undefined) event.feverSec = Math.min(event.feverSec, event.durationSec);
  event.completionId = `radio:${stationId}:${day.date}:${slot}`;
}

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
  const today = currentDay(nowMs, releaseHourUtc);
  const { dayStartMs } = today;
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
