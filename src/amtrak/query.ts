/**
 * Tool-level queries over a parsed fleet and station directory.
 */

import { normalizeTrainNumber } from "./fleet.js";
import { buildJourney } from "./journey.js";
import type { FleetTrain, MapRoute, Station, StatusDocument, TrainJourney } from "./model.js";
import { matchStation, stationByCode, type StationMatch } from "./stations.js";
import { isRoutineComment } from "./status.js";
import { localDate, type TimePoint } from "./time.js";

/**
 * One departure or arrival on a station board.
 */
export interface BoardRow {
  /** `departure` or `arrival`. */
  kind: "departure" | "arrival";
  trainNumber: string;
  serviceDate: string;
  route: string | null;
  state: string | null;
  /** Where the train is going, or where it came from. */
  otherEnd: { code: string; name: string };
  scheduled: TimePoint | null;
  estimated: TimePoint | null;
  actual: TimePoint | null;
  delayMinutes: number | null;
  track: string | null;
  gate: string | null;
}

/**
 * A station board, or a request to pick a station.
 */
export interface StationBoard {
  station: Station | null;
  serviceDate: string | null;
  departures: BoardRow[];
  arrivals: BoardRow[];
  ambiguous: boolean;
  candidates: Station[];
  tracksUnavailable: boolean;
  /** More trains called than the status-document cap, so some tracks were not fetched. */
  tracksPartial: boolean;
}

/**
 * One operational notice.
 */
export interface Notice {
  source: "fleet" | "notices";
  title: string;
  trainNumber: string | null;
  serviceDate: string | null;
  stationCode: string | null;
  route: string | null;
  url: string | null;
}

/**
 * A route lookup hit.
 */
export interface RouteHit {
  name: string;
  cmsId: string | null;
  trains: { trainNumber: string; serviceDate: string; state: string }[];
}

const TRACK_CAP = 8;

/**
 * Train numbers whose status documents a board should fetch, nearest to `now` first.
 *
 * @param rows - Board rows that still need tracks.
 * @param now - Clock.
 * @returns Up to 8 `train:date` keys.
 */
export function trainsForTracks(rows: BoardRow[], now: Date): string[] {
  const best = new Map<string, number>();
  for (const row of rows) {
    const point = row.estimated ?? row.actual ?? row.scheduled;
    const when = point ? Date.parse(point.local) : Number.POSITIVE_INFINITY;
    const key = `${row.trainNumber}:${row.serviceDate}`;
    const delta = Number.isNaN(when) ? Number.POSITIVE_INFINITY : Math.abs(when - now.getTime());
    const current = best.get(key);
    if (current === undefined || delta < current) best.set(key, delta);
  }
  return [...best.entries()]
    .sort((a, b) => a[1] - b[1])
    .slice(0, TRACK_CAP)
    .map(([key]) => key);
}

/**
 * Builds departures and arrivals for one station and local date.
 *
 * @param trains - Fleet.
 * @param stations - Directory.
 * @param query - Station code or name.
 * @param serviceDate - `YYYY-MM-DD`, or omitted for today in the station's zone.
 * @param now - Clock.
 * @returns The board without tracks filled in.
 */
export function stationBoard(trains: FleetTrain[], stations: Station[], query: string, serviceDate: string | undefined, now: Date): StationBoard {
  const resolved = matchStation(stations, query);
  if (!resolved.match) {
    return {
      station: null,
      serviceDate: serviceDate ?? null,
      departures: [],
      arrivals: [],
      ambiguous: resolved.ambiguous,
      candidates: resolved.candidates,
      tracksUnavailable: false,
      tracksPartial: false,
    };
  }
  const station = resolved.match;
  const zone = station.timeZone ?? "America/New_York";
  const day = serviceDate ?? localDate(now, zone);
  const departures: BoardRow[] = [];
  const arrivals: BoardRow[] = [];
  for (const train of trains) {
    for (const stop of train.stops) {
      if (stop.code !== station.code) continue;
      const departure = rowFrom(train, stop.departure, "departure", stations);
      const arrival = rowFrom(train, stop.arrival, "arrival", stations);
      if (departure && onDay(departure, day)) departures.push(departure);
      if (arrival && onDay(arrival, day)) arrivals.push(arrival);
    }
  }
  const byTime = (a: BoardRow, b: BoardRow) => timeOf(a) - timeOf(b);
  departures.sort(byTime);
  arrivals.sort(byTime);
  return {
    station,
    serviceDate: day,
    departures,
    arrivals,
    ambiguous: false,
    candidates: [station],
    tracksUnavailable: false,
    tracksPartial: false,
  };
}

/**
 * Copies track, gate, and status-document times onto board rows.
 *
 * @param board - Board from {@link stationBoard}.
 * @param documents - Status documents keyed by `train:date`.
 * @param unavailable - The status host could not be read at all.
 */
export function applyStatusToBoard(board: StationBoard, documents: Map<string, StatusDocument>, unavailable: boolean): void {
  const code = board.station?.code;
  if (!code) return;
  for (const row of [...board.departures, ...board.arrivals]) {
    const document = documents.get(`${row.trainNumber}:${row.serviceDate}`);
    const stop = document?.stops.find((item) => item.code === code);
    if (!stop) continue;
    const side = row.kind === "departure" ? stop.departure : stop.arrival;
    if (side) {
      row.scheduled = side.scheduled ?? row.scheduled;
      row.estimated = side.estimated ?? row.estimated;
      row.actual = side.actual ?? row.actual;
      row.delayMinutes = side.delayMinutes ?? row.delayMinutes;
    }
    row.track = stop.track;
    row.gate = stop.gate;
  }
  board.tracksUnavailable = unavailable && documents.size === 0;
}

function rowFrom(train: FleetTrain, side: { scheduled: TimePoint | null; estimated: TimePoint | null; actual: TimePoint | null; delayMinutes: number | null } | null, kind: BoardRow["kind"], stations: Station[]): BoardRow | null {
  if (!side || (!side.scheduled && !side.estimated && !side.actual)) return null;
  const otherCode = kind === "departure" ? train.destinationCode : train.originCode;
  const other = stationByCode(stations, otherCode, null);
  return {
    kind,
    trainNumber: train.trainNumber,
    serviceDate: train.serviceDate,
    route: train.route || null,
    state: train.state || null,
    otherEnd: { code: other.code, name: other.name },
    scheduled: side.scheduled,
    estimated: side.estimated,
    actual: side.actual,
    delayMinutes: side.delayMinutes,
    track: null,
    gate: null,
  };
}

function onDay(row: BoardRow, day: string): boolean {
  const point = row.estimated ?? row.actual ?? row.scheduled;
  return point?.local.slice(0, 10) === day;
}

function timeOf(row: BoardRow): number {
  const point = row.estimated ?? row.actual ?? row.scheduled;
  return point ? Date.parse(point.local) : Number.POSITIVE_INFINITY;
}

/**
 * Live positions, filtered by route name and box.
 *
 * @param trains - Fleet.
 * @param filter - Optional route text, box, and limit.
 * @returns Trains that have a geometry point.
 */
export function trainPositions(
  trains: FleetTrain[],
  filter: { route?: string; north?: number; south?: number; east?: number; west?: number; limit: number },
): FleetTrain[] {
  const route = filter.route?.trim().toLowerCase();
  return trains
    .filter((train) => train.latitude !== null && train.longitude !== null)
    .filter((train) => !route || train.route.toLowerCase().includes(route))
    .filter((train) => inBox(train, filter))
    .slice(0, filter.limit);
}

function inBox(train: FleetTrain, box: { north?: number; south?: number; east?: number; west?: number }): boolean {
  const { latitude, longitude } = train;
  if (latitude === null || longitude === null) return false;
  if (box.north !== undefined && latitude > box.north) return false;
  if (box.south !== undefined && latitude < box.south) return false;
  if (box.west !== undefined && box.east !== undefined && box.west > box.east) {
    if (longitude < box.west && longitude > box.east) return false;
  } else {
    if (box.west !== undefined && longitude < box.west) return false;
    if (box.east !== undefined && longitude > box.east) return false;
  }
  return true;
}

/**
 * Notices from fleet comments, plus titles parsed from the notices HTML.
 *
 * @param trains - Fleet.
 * @param html - Notices page, or `null` when it was blocked.
 * @param filter - Optional station, route, or train.
 * @param stations - Directory, used when the station filter is a name.
 * @returns Matching notices. An ambiguous station name is reported through {@link StationMatch}.
 */
export function collectNotices(
  trains: FleetTrain[],
  html: string | null,
  filter: { station?: string; route?: string; train?: string },
  stations: Station[],
): { notices: Notice[]; station: StationMatch | null } {
  let stationCode: string | null = null;
  let stationMatch: StationMatch | null = null;
  if (filter.station) {
    stationMatch = matchStation(stations, filter.station);
    if (!stationMatch.match) return { notices: [], station: stationMatch };
    stationCode = stationMatch.match.code;
  }
  const trainNumber = filter.train ? normalizeTrainNumber(filter.train) : null;
  const route = filter.route?.trim().toLowerCase();
  const station = stationMatch?.match ?? null;
  const notices = [...fleetNotices(trains), ...htmlNotices(html)];
  const filtered = notices.filter((notice) => {
    if (trainNumber && notice.trainNumber !== trainNumber) return false;
    if (stationCode && notice.stationCode && notice.stationCode !== stationCode) return false;
    if (station && !notice.stationCode) {
      const title = notice.title.toLowerCase();
      const named =
        title.includes(station.code.toLowerCase()) ||
        (station.city.length > 2 && title.includes(station.city.toLowerCase())) ||
        title.includes(station.name.toLowerCase());
      if (!named) return false;
    }
    if (route && notice.route && !notice.route.toLowerCase().includes(route)) return false;
    if (route && !notice.route && notice.source === "fleet") return false;
    return true;
  });
  return { notices: filtered, station: stationMatch };
}

function fleetNotices(trains: FleetTrain[]): Notice[] {
  const notices: Notice[] = [];
  for (const train of trains) {
    if (train.statusMessage && !isRoutineComment(train.statusMessage)) {
      notices.push({
        source: "fleet",
        title: train.statusMessage,
        trainNumber: train.trainNumber,
        serviceDate: train.serviceDate,
        stationCode: train.eventCode,
        route: train.route || null,
        url: null,
      });
    }
    for (const stop of train.stops) {
      for (const comment of stop.comments) {
        if (isRoutineComment(comment)) continue;
        notices.push({
          source: "fleet",
          title: comment,
          trainNumber: train.trainNumber,
          serviceDate: train.serviceDate,
          stationCode: stop.code,
          route: train.route || null,
          url: null,
        });
      }
    }
  }
  return notices;
}

/**
 * Pulls `/alert/` links out of the notices page.
 *
 * @param html - Page HTML, or `null`.
 * @returns Notices. A block page contributes nothing.
 */
export function htmlNotices(html: string | null): Notice[] {
  if (!html || html.includes("background_header.png")) return [];
  const notices: Notice[] = [];
  const pattern = /<a\b[^>]*href="([^"]*\/alert\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(pattern)) {
    const title = match[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!title) continue;
    const href = match[1];
    const url = href.startsWith("http") ? href : `https://www.amtrak.com${href.startsWith("/") ? "" : "/"}${href}`;
    notices.push({ source: "notices", title, trainNumber: null, serviceDate: null, stationCode: null, route: null, url });
  }
  return notices;
}

/**
 * Route name search across the map list and the live fleet.
 *
 * @param routes - `RoutesList.json`.
 * @param trains - Fleet, used to attach train numbers.
 * @param query - Name fragment, such as `Acela` or `Northeast`.
 * @returns Matching routes.
 */
export function lookupRoutes(routes: MapRoute[], trains: FleetTrain[], query: string): RouteHit[] {
  const q = query.trim().toLowerCase();
  const names = new Map<string, RouteHit>();
  for (const route of routes) {
    if (!q || route.name.toLowerCase().includes(q)) {
      names.set(route.name.toLowerCase(), { name: route.name, cmsId: route.cmsId, trains: [] });
    }
  }
  for (const train of trains) {
    if (!train.route) continue;
    if (q && !train.route.toLowerCase().includes(q)) continue;
    const key = train.route.toLowerCase();
    const hit = names.get(key) ?? { name: train.route, cmsId: null, trains: [] };
    hit.trains.push({ trainNumber: train.trainNumber, serviceDate: train.serviceDate, state: train.state });
    names.set(key, hit);
  }
  return [...names.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Assembles one train journey.
 *
 * @param train - Fleet feature, or `null` when only the status document exists.
 * @param status - Status document, a business error, or unavailable.
 * @param stations - Directory.
 * @param otherServiceDates - Other origin dates.
 * @returns The journey, or an error sentence.
 */
export function journeyFor(
  train: FleetTrain | null,
  status: StatusDocument | { error: string } | { unavailable: true; reason: string } | null,
  stations: Station[],
  otherServiceDates: string[],
): TrainJourney | { error: string } {
  if (status && "error" in status && !train) return { error: status.error };
  if (!train && (!status || !("stops" in status))) {
    return { error: "That train is not in the live fleet, and Amtrak's status document was not readable." };
  }
  const document = status && "stops" in status ? status : null;
  return buildJourney(train, document, stations, otherServiceDates, document === null);
}
