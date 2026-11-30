/**
 * Parses the decrypted `getTrainsData` GeoJSON.
 *
 * Position is the GeoJSON point. The `lat` and `lon` properties are often
 * empty, so they are not the position. `TrainNum` may be zero-padded or
 * carry a leading `A`.
 */

import { AmtrakError } from "./errors.js";
import type { FleetStop, FleetTrain, TimeSide } from "./model.js";
import { minutesBetween, parseDelayComment, parseWallTime, zoneForLetter, type TimePoint } from "./time.js";

/**
 * Normalizes a train number to its numeric form.
 *
 * @param raw - `167`, `0167`, or `A0066`.
 * @returns The number without padding, or `null` when it is not a train number.
 */
export function normalizeTrainNumber(raw: string): string | null {
  let text = raw.trim();
  if (/^a\d+$/i.test(text)) text = text.slice(1);
  if (!/^\d+$/.test(text)) return null;
  return String(Number(text));
}

/**
 * Builds one arrival or departure side from fleet fields.
 *
 * @param scheduledRaw - `scharr` or `schdep`.
 * @param estimatedRaw - `estarr` or `estdep`.
 * @param postedRaw - `postarr` or `postdep`.
 * @param comment - Delay phrase for this side, when Amtrak sent one.
 * @param timeZone - Station zone.
 * @param auto - `autoarr` or `autodep`. Calculated copies of the timetable are not estimates.
 * @returns The side, or `null` when every field is empty.
 */
function side(
  scheduledRaw: unknown,
  estimatedRaw: unknown,
  postedRaw: unknown,
  comment: unknown,
  timeZone: string,
  auto: boolean,
): TimeSide | null {
  const scheduled = parseWallTime(scheduledRaw, timeZone);
  const estimatedRawTime = parseWallTime(estimatedRaw, timeZone);
  const posted = parseWallTime(postedRaw, timeZone);
  if (!scheduled && !estimatedRawTime && !posted) return null;
  const sameAsSchedule =
    estimatedRawTime !== null &&
    scheduled !== null &&
    estimatedRawTime.local === scheduled.local;
  const estimated = estimatedRawTime && !(auto && sameAsSchedule) && !sameAsSchedule ? estimatedRawTime : null;
  const actual = posted;
  const delayFromClock = minutesBetween(scheduled, actual ?? estimated);
  return {
    scheduled,
    estimated,
    actual,
    delayMinutes: parseDelayComment(comment) ?? (delayFromClock === 0 ? null : delayFromClock),
  };
}

/**
 * Reads `StationN` values in numeric order. Strings are JSON objects. Nulls are skipped.
 *
 * @param properties - Feature properties.
 * @returns Stop objects.
 */
function stationRows(properties: Record<string, unknown>): Record<string, unknown>[] {
  const numbered: { index: number; value: unknown }[] = [];
  for (const [key, value] of Object.entries(properties)) {
    const match = /^Station(\d+)$/.exec(key);
    if (match && value) numbered.push({ index: Number(match[1]), value });
  }
  numbered.sort((a, b) => a.index - b.index);
  const rows: Record<string, unknown>[] = [];
  for (const { value } of numbered) {
    let row = value;
    if (typeof value === "string") {
      try {
        row = JSON.parse(value) as unknown;
      } catch {
        continue;
      }
    }
    if (row && typeof row === "object") rows.push(row as Record<string, unknown>);
  }
  return rows;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function commentsFor(row: Record<string, unknown>): string[] {
  const found: string[] = [];
  for (const key of ["schcmnt", "estarrcmnt", "estdepcmnt", "postcmnt"]) {
    const value = text(row[key]);
    if (value && !found.includes(value)) found.push(value);
  }
  return found;
}

/**
 * Parses one GeoJSON feature into a train-day. Bus-only features are skipped.
 *
 * @param feature - One `features[]` entry.
 * @returns The train, or `null` when it has no rail stops or no train number.
 */
function parseFeature(feature: unknown): FleetTrain | null {
  if (!feature || typeof feature !== "object") return null;
  const record = feature as { properties?: unknown; geometry?: unknown };
  if (!record.properties || typeof record.properties !== "object") return null;
  const properties = record.properties as Record<string, unknown>;
  const trainNumber = normalizeTrainNumber(text(properties.TrainNum));
  if (!trainNumber || trainNumber === "0") return null;
  const rows = stationRows(properties);
  const stops: FleetStop[] = [];
  let rail = false;
  for (const row of rows) {
    const code = text(row.code).toUpperCase();
    if (!code) continue;
    const bus = row.bus === true;
    if (!bus) rail = true;
    const timeZone = zoneForLetter(text(row.tz), code);
    const comments = commentsFor(row);
    const arrivalComment = comments.find((item) => parseDelayComment(item) !== null && text(row.estarrcmnt) === item);
    const departureComment = comments.find((item) => text(row.estdepcmnt) === item || text(row.postcmnt) === item);
    stops.push({
      code,
      timeZone,
      bus,
      arrival: side(row.scharr, row.estarr, row.postarr, arrivalComment ?? row.estarrcmnt ?? row.postcmnt, timeZone, row.autoarr === true),
      departure: side(row.schdep, row.estdep, row.postdep, departureComment ?? row.estdepcmnt ?? row.postcmnt, timeZone, row.autodep === true),
      comments,
    });
  }
  if (!rail) return null;
  const origin = parseWallTime(properties.OrigSchDep, stops[0]?.timeZone ?? "America/New_York");
  const serviceDate = origin?.local.slice(0, 10) ?? stops.find((stop) => stop.departure?.scheduled || stop.arrival?.scheduled)?.departure?.scheduled?.local.slice(0, 10) ?? "";
  if (!serviceDate) return null;
  const geometry = record.geometry as { type?: string; coordinates?: unknown } | undefined;
  const coordinates = geometry?.type === "Point" && Array.isArray(geometry.coordinates) ? geometry.coordinates : [];
  const longitude = typeof coordinates[0] === "number" ? coordinates[0] : null;
  const latitude = typeof coordinates[1] === "number" ? coordinates[1] : null;
  const velocity = Number(properties.Velocity);
  return {
    trainNumber,
    serviceDate,
    route: text(properties.RouteName),
    state: text(properties.TrainState),
    originCode: text(properties.OrigCode).toUpperCase(),
    destinationCode: text(properties.DestCode).toUpperCase(),
    statusMessage: text(properties.StatusMsg),
    eventCode: text(properties.EventCode).toUpperCase() || null,
    heading: text(properties.Heading) || null,
    speedMph: Number.isFinite(velocity) ? Math.round(velocity * 10) / 10 : null,
    latitude,
    longitude,
    updatedAt: text(properties.updated_at) || null,
    stops: stops.filter((stop) => !stop.bus),
  };
}

/**
 * Parses a decrypted fleet document.
 *
 * @param payload - JSON value of `getTrainsData`.
 * @returns Rail train-days. The first feature wins when a train-day is repeated.
 * @throws {@link AmtrakError} when the document is not GeoJSON.
 */
export function parseFleet(payload: unknown): FleetTrain[] {
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as { features?: unknown }).features)) {
    throw new AmtrakError("Amtrak train feed was not a GeoJSON feature collection.");
  }
  const found = new Map<string, FleetTrain>();
  for (const feature of (payload as { features: unknown[] }).features) {
    const train = parseFeature(feature);
    if (!train) continue;
    const key = `${train.trainNumber}:${train.serviceDate}`;
    const existing = found.get(key);
    if (!existing || train.stops.length > existing.stops.length) found.set(key, train);
  }
  return [...found.values()];
}

/**
 * Picks the fleet feature for a train number.
 *
 * @param trains - Parsed fleet.
 * @param trainNumber - Already normalized number.
 * @param serviceDate - `YYYY-MM-DD`, or omitted to pick the feature closest to `now`.
 * @param now - Clock used when several origin dates exist.
 * @returns The feature and the other origin dates.
 */
export function selectTrain(
  trains: FleetTrain[],
  trainNumber: string,
  serviceDate: string | undefined,
  now: Date,
): { train: FleetTrain | null; otherServiceDates: string[] } {
  const matches = trains.filter((train) => train.trainNumber === trainNumber);
  const dates = [...new Set(matches.map((train) => train.serviceDate))].sort();
  if (serviceDate) {
    return {
      train: matches.find((train) => train.serviceDate === serviceDate) ?? null,
      otherServiceDates: dates.filter((date) => date !== serviceDate),
    };
  }
  if (matches.length === 0) return { train: null, otherServiceDates: [] };
  const closest = [...matches].sort((a, b) => distance(a, now) - distance(b, now))[0];
  return {
    train: closest,
    otherServiceDates: dates.filter((date) => date !== closest.serviceDate),
  };
}

function distance(train: FleetTrain, now: Date): number {
  let best = Number.POSITIVE_INFINITY;
  for (const stop of train.stops) {
    for (const point of timesOf(stop)) {
      const delta = Math.abs(Date.parse(point.local) - now.getTime());
      if (!Number.isNaN(delta) && delta < best) best = delta;
    }
  }
  return best;
}

function timesOf(stop: FleetStop): TimePoint[] {
  return [stop.arrival?.scheduled, stop.arrival?.estimated, stop.arrival?.actual, stop.departure?.scheduled, stop.departure?.estimated, stop.departure?.actual].filter(
    (point): point is TimePoint => point !== null && point !== undefined,
  );
}
