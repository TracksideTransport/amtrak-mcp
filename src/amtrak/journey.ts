/**
 * Builds the stop-by-stop journey the train-status tool returns.
 */

import type { FleetStop, FleetTrain, JourneyStop, Station, StatusDocument, TimeSide, TrainJourney } from "./model.js";
import { stationByCode } from "./stations.js";
import { isRoutineComment, mergeSide } from "./status.js";

function stopDone(stop: { arrival: TimeSide | null; departure: TimeSide | null }): boolean {
  if (stop.departure?.actual) return true;
  if (!stop.departure && stop.arrival?.actual) return true;
  return false;
}

/**
 * Marks stops the train has already left.
 *
 * A posted or actual departure completes a stop. `EventCode` is the station
 * Amtrak is reporting now: every stop before that one is completed, and that
 * stop is the next stop unless it already has an actual departure.
 * `Completed` marks the whole trip. `Predeparture` marks none of it.
 *
 * @param stops - Journey stops, mutated in order.
 * @param state - Fleet `TrainState`.
 * @param eventCode - Fleet `EventCode`.
 */
function applyProgress(stops: JourneyStop[], state: string, eventCode: string | null): void {
  if (state === "Completed") {
    for (const stop of stops) stop.completed = true;
    return;
  }
  if (state === "Predeparture") return;
  for (const stop of stops) stop.completed = stopDone(stop);
  for (let index = stops.length - 1; index >= 0; index -= 1) {
    if (stops[index]?.completed) {
      for (let earlier = 0; earlier < index; earlier += 1) stops[earlier].completed = true;
      break;
    }
  }
  if (!eventCode) return;
  const at = stops.findIndex((stop) => stop.station.code === eventCode);
  if (at < 0) return;
  for (let index = 0; index < at; index += 1) stops[index].completed = true;
  if (!stopDone(stops[at])) stops[at].completed = false;
}

/**
 * Walks fleet stops and status stops in order, pairing equal codes.
 * A bus or extra stop on only one side stays in place instead of shifting the rest.
 *
 * @param fleetStops - Rail stops from the map feed.
 * @param statusStops - Stops from the status document.
 * @returns Pairs in journey order.
 */
function alignStops(fleetStops: FleetStop[], statusStops: StatusDocument["stops"]): { fleet: FleetStop | null; fromStatus: StatusDocument["stops"][number] | null }[] {
  const pairs: { fleet: FleetStop | null; fromStatus: StatusDocument["stops"][number] | null }[] = [];
  let statusIndex = 0;
  for (const fleet of fleetStops) {
    while (statusIndex < statusStops.length && statusStops[statusIndex]?.code !== fleet.code) {
      pairs.push({ fleet: null, fromStatus: statusStops[statusIndex] ?? null });
      statusIndex += 1;
    }
    if (statusStops[statusIndex]?.code === fleet.code) {
      pairs.push({ fleet, fromStatus: statusStops[statusIndex] ?? null });
      statusIndex += 1;
    } else {
      pairs.push({ fleet, fromStatus: null });
    }
  }
  while (statusIndex < statusStops.length) {
    pairs.push({ fleet: null, fromStatus: statusStops[statusIndex] ?? null });
    statusIndex += 1;
  }
  return pairs;
}

function note(comments: string[], extra: string | null): string | null {
  const items = [...comments, extra ?? ""].map((item) => item.trim()).filter((item) => item && !isRoutineComment(item));
  return items[0] ?? null;
}

/**
 * Merges one fleet train with an optional status document.
 *
 * @param train - Fleet feature. When `null`, the status document is the only source.
 * @param status - Status document, when it was readable.
 * @param stations - Directory used for names.
 * @param otherServiceDates - Other origin dates for this number.
 * @param tracksUnavailable - The status host could not be read.
 * @returns The journey.
 */
export function buildJourney(
  train: FleetTrain | null,
  status: StatusDocument | null,
  stations: Station[],
  otherServiceDates: string[],
  tracksUnavailable: boolean,
): TrainJourney {
  const pairs = alignStops(train?.stops ?? [], status?.stops ?? []);
  const stops: JourneyStop[] = [];
  for (const { fleet, fromStatus } of pairs) {
    const code = fromStatus?.code || fleet?.code || "";
    if (!code) continue;
    const timeZone = fromStatus?.timeZone || fleet?.timeZone || null;
    const named = stationByCode(stations, code, timeZone);
    if (fromStatus?.name && named.name === code) named.name = fromStatus.name;
    const arrival = mergeSide(fromStatus?.arrival ?? null, fleet?.arrival ?? null);
    const departure = mergeSide(fromStatus?.departure ?? null, fleet?.departure ?? null);
    stops.push({
      sequence: stops.length + 1,
      station: named,
      arrival,
      departure,
      track: fromStatus?.track ?? null,
      gate: fromStatus?.gate ?? null,
      completed: false,
      canceled: fromStatus?.canceled ?? false,
      comment: note(fleet?.comments ?? [], fromStatus?.comment ?? null),
    });
  }
  applyProgress(stops, train?.state ?? "", train?.eventCode ?? null);
  const last = [...stops].reverse().find((stop) => stop.completed) ?? null;
  const next = stops.find((stop) => !stop.completed) ?? null;
  const position =
    train && train.state === "Active" && train.latitude !== null && train.longitude !== null
      ? {
          latitude: train.latitude,
          longitude: train.longitude,
          heading: train.heading,
          speedMph: train.speedMph,
        }
      : null;
  const originCode = train?.originCode || stops[0]?.station.code || "";
  const destinationCode = train?.destinationCode || stops.at(-1)?.station.code || "";
  return {
    trainNumber: train?.trainNumber || status?.trainNumber || "",
    serviceDate: train?.serviceDate || status?.serviceDate || "",
    name: status?.name || null,
    route: train?.route || null,
    state: train?.state || null,
    origin: originCode ? stationByCode(stations, originCode, stops[0]?.station.timeZone ?? null) : null,
    destination: destinationCode ? stationByCode(stations, destinationCode, stops.at(-1)?.station.timeZone ?? null) : null,
    progress: { lastStop: last?.station ?? null, nextStop: next?.station ?? null, position },
    otherServiceDates,
    tracksUnavailable,
    stops,
  };
}
