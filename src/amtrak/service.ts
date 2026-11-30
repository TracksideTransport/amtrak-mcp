/**
 * Operations the MCP tools call. The client is injectable so tests stay offline.
 */

import type { AmtrakClient } from "./client.js";
import { normalizeTrainNumber, selectTrain } from "./fleet.js";
import { AmtrakError } from "./errors.js";
import type { Station, TrainJourney } from "./model.js";
import {
  applyStatusToBoard,
  collectNotices,
  journeyFor,
  lookupRoutes,
  stationBoard,
  trainPositions,
  trainsForTracks,
  type Notice,
  type RouteHit,
  type StationBoard,
} from "./query.js";
import { applyZones, matchStation, type StationMatch } from "./stations.js";

/**
 * A position row.
 */
export interface PositionRow {
  trainNumber: string;
  serviceDate: string;
  route: string;
  state: string;
  latitude: number;
  longitude: number;
  heading: string | null;
  speedMph: number | null;
}

/**
 * Answers train, station, and route questions.
 */
export class AmtrakService {
  /**
   * @param client - Upstream reader.
   * @param now - Clock for "today" and for choosing a service date. Defaults to the real clock.
   */
  constructor(
    private readonly client: AmtrakClient,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * Journey for one train number.
   *
   * @param train - Train number. Padding and a leading `A` are ignored.
   * @param serviceDate - Origin date, or omitted to use the fleet feature closest to now.
   * @returns The journey, or an error sentence.
   */
  async trainStatus(train: string, serviceDate?: string): Promise<TrainJourney | { error: string }> {
    const number = requireTrain(train);
    const [fleet, stations] = await this.context();
    const selected = selectTrain(fleet, number, serviceDate, this.now());
    const date = serviceDate ?? selected.train?.serviceDate;
    if (!date) return { error: `Train ${number} is not in the live fleet. Pass serviceDate to ask Amtrak for a specific day.` };
    const status = await this.client.status(number, date);
    return journeyFor(selected.train, status, stations, selected.otherServiceDates);
  }

  /**
   * Live positions.
   *
   * @param filter - Route text, box, and limit.
   * @returns Trains with a map point.
   */
  async positions(filter: { route?: string; north?: number; south?: number; east?: number; west?: number; limit: number }): Promise<PositionRow[]> {
    const fleet = await this.client.fleet();
    return trainPositions(fleet, filter).map((train) => ({
      trainNumber: train.trainNumber,
      serviceDate: train.serviceDate,
      route: train.route,
      state: train.state,
      latitude: train.latitude as number,
      longitude: train.longitude as number,
      heading: train.heading,
      speedMph: train.speedMph,
    }));
  }

  /**
   * Departures and arrivals at a station.
   *
   * @param station - Code or name.
   * @param serviceDate - Local date at the station. Defaults to today there.
   * @returns The board, including candidates when the name is ambiguous.
   */
  async stationBoard(station: string, serviceDate?: string): Promise<StationBoard> {
    const [fleet, stations] = await this.context();
    const board = stationBoard(fleet, stations, station, serviceDate, this.now());
    if (!board.station) return board;
    const rows = [...board.departures, ...board.arrivals];
    const keys = trainsForTracks(rows, this.now());
    board.tracksPartial = new Set(rows.map((row) => `${row.trainNumber}:${row.serviceDate}`)).size > keys.length;
    const documents = new Map<string, import("./model.js").StatusDocument>();
    let unavailable = false;
    for (const key of keys) {
      const [trainNumber, date] = key.split(":");
      const status = await this.client.status(trainNumber, date);
      if ("stops" in status) documents.set(key, status);
      else unavailable = true;
    }
    applyStatusToBoard(board, documents, unavailable);
    return board;
  }

  /**
   * Operational comments and the public notices page.
   *
   * @param filter - Optional station, route, or train.
   * @returns Notices, or candidates when the station name is ambiguous.
   */
  async alerts(filter: { station?: string; route?: string; train?: string }): Promise<{ notices: Notice[]; station: StationMatch | null }> {
    const train = filter.train ? requireTrain(filter.train) : undefined;
    const [fleet, stations] = await this.context();
    const html = await this.client.noticesHtml();
    return collectNotices(fleet, html, { ...filter, train }, stations);
  }

  /**
   * Station directory search.
   *
   * @param query - Code or name.
   * @returns The match decision.
   */
  async lookupStation(query: string): Promise<StationMatch> {
    const [, stations] = await this.context();
    return matchStation(stations, query);
  }

  /**
   * Route name search.
   *
   * @param query - Name fragment.
   * @returns Matching routes and the trains currently on them.
   */
  async lookupRoute(query: string): Promise<RouteHit[]> {
    const [fleet, routes] = await Promise.all([this.client.fleet(), this.client.routes()]);
    return lookupRoutes(routes, fleet, query);
  }

  private async context(): Promise<[import("./model.js").FleetTrain[], Station[]]> {
    const [fleet, stations] = await Promise.all([this.client.fleet(), this.client.stations()]);
    const zones = new Map<string, string>();
    for (const train of fleet) {
      for (const stop of train.stops) {
        if (!zones.has(stop.code)) zones.set(stop.code, stop.timeZone);
      }
    }
    return [fleet, applyZones(stations, zones)];
  }
}

function requireTrain(train: string): string {
  const number = normalizeTrainNumber(train);
  if (!number || number === "0") throw new AmtrakError(`"${train}" is not an Amtrak train number.`);
  return number;
}
