/**
 * Parses `statuses/{train}?service-date=` documents.
 *
 * Tracks live here. Blank and `TBD` are not tracks. The departure track wins
 * over the arrival track, which is how Amtrak-GTFS-RT reads the same document.
 * `locationInfo` is ignored: it stays at the origin after the train has left.
 */

import type { StatusDocument, StatusStop, TimeSide } from "./model.js";
import { minutesBetween, parseDurationMinutes, parseOffsetTime, type TimePoint } from "./time.js";

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * A platform token, or `null` for a blank or `TBD`.
 *
 * @param value - `track.number` or `gate.number`.
 * @returns The token Amtrak posted.
 */
export function postedToken(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const token = value.trim();
  if (!token || token.toUpperCase() === "TBD") return null;
  return token;
}

function eventSide(event: unknown, timeZone: string): { side: TimeSide | null; track: string | null; gate: string | null; canceled: boolean; comment: string | null } {
  if (!event || typeof event !== "object") return { side: null, track: null, gate: null, canceled: false, comment: null };
  const row = event as Record<string, unknown>;
  const schedule = row.schedule && typeof row.schedule === "object" ? (row.schedule as Record<string, unknown>) : {};
  const info = row.statusInfo && typeof row.statusInfo === "object" ? (row.statusInfo as Record<string, unknown>) : {};
  const trackRow = row.track && typeof row.track === "object" ? (row.track as Record<string, unknown>) : {};
  const gateRow = row.gate && typeof row.gate === "object" ? (row.gate as Record<string, unknown>) : {};
  const scheduled = parseOffsetTime(schedule.dateTime, timeZone);
  const kind = text(info.dateTimeType).toUpperCase();
  const observed = parseOffsetTime(info.dateTime, timeZone);
  const auto = info.autoCalculated === true;
  const actual = kind === "ACTUAL" ? observed : null;
  const estimated = kind === "ESTIMATE" && observed && !auto ? observed : kind === "ESTIMATE" && observed && auto ? null : null;
  const status = text(info.status).toUpperCase();
  const side: TimeSide | null = scheduled || actual || estimated
    ? {
        scheduled,
        estimated,
        actual,
        delayMinutes: parseDurationMinutes(info.delay) ?? minutesBetween(scheduled, actual ?? estimated),
      }
    : null;
  return {
    side,
    track: postedToken(trackRow.number),
    gate: postedToken(gateRow.number) ?? postedToken(trackRow.gate),
    canceled: status === "CANCELED" || status === "CANCELLED",
    comment: text(info.comment) || null,
  };
}

/**
 * Parses a status document.
 *
 * @param payload - JSON body.
 * @returns The document, or `{ error }` when Amtrak returned a business error
 * such as a train that does not run that day.
 */
export function parseStatus(payload: unknown): StatusDocument | { error: string } {
  if (!payload || typeof payload !== "object") return { error: "Amtrak status document was empty." };
  const record = payload as { error?: unknown; data?: unknown };
  if (record.error && typeof record.error === "object") {
    const error = record.error as { businessMessage?: unknown; message?: unknown };
    return { error: text(error.businessMessage) || text(error.message) || "Amtrak could not return that train." };
  }
  const data = Array.isArray(record.data) ? record.data : [];
  const first = data.find((item) => item && typeof item === "object") as Record<string, unknown> | undefined;
  if (!first) return { error: "Amtrak status document had no train." };
  const service = first.travelService && typeof first.travelService === "object" ? (first.travelService as Record<string, unknown>) : {};
  const name = service.name && typeof service.name === "object" ? text((service.name as { description?: unknown }).description) : "";
  const stopsIn = Array.isArray(first.stops) ? first.stops : [];
  const stops: StatusStop[] = [];
  for (const stop of stopsIn) {
    if (!stop || typeof stop !== "object") continue;
    const row = stop as Record<string, unknown>;
    const station = row.station && typeof row.station === "object" ? (row.station as Record<string, unknown>) : {};
    const code = text(station.code).toUpperCase();
    if (!code) continue;
    const timeZone = text(station.timeZone) || null;
    const zone = timeZone ?? "America/New_York";
    const arrival = eventSide(row.arrival, zone);
    const departure = eventSide(row.departure, zone);
    stops.push({
      code,
      name: text(station.name) || text(station.facility) || code,
      timeZone,
      arrival: arrival.side,
      departure: departure.side,
      track: departure.track ?? arrival.track,
      gate: departure.gate ?? arrival.gate,
      canceled: arrival.canceled || departure.canceled,
      comment: departure.comment ?? arrival.comment,
    });
  }
  const number = text(service.number).replace(/^0+/, "") || text(service.number);
  return {
    trainNumber: number,
    serviceDate: text(service.date),
    name: name || null,
    stops,
  };
}

/**
 * Prefer a status-document time, and keep the fleet time when the document has none.
 *
 * @param status - Side from the status document.
 * @param fleet - Side from the map feed.
 * @returns The merged side.
 */
export function mergeSide(status: TimeSide | null, fleet: TimeSide | null): TimeSide | null {
  if (!status) return fleet;
  if (!fleet) return status;
  return {
    scheduled: status.scheduled ?? fleet.scheduled,
    estimated: status.estimated ?? fleet.estimated,
    actual: status.actual ?? fleet.actual,
    delayMinutes: status.delayMinutes ?? fleet.delayMinutes,
  };
}

/**
 * True when a comment is only a timetable phrase.
 *
 * @param value - Comment text.
 * @returns Whether tools should hide it as an alert.
 */
export function isRoutineComment(value: string): boolean {
  return /^(on time|\d+\s*mi\s*(late|early))$/i.test(value.trim());
}

export type { TimePoint };
