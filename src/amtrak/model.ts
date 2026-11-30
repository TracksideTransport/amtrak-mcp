/**
 * Parsed Amtrak records shared by the tools.
 */

import type { TimePoint } from "./time.js";

/**
 * One side of a stop: scheduled, estimated, and actual.
 */
export interface TimeSide {
  /**
   * Timetable time.
   */
  scheduled: TimePoint | null;

  /**
   * Live or calculated estimate. Omitted when it only repeats the timetable.
   */
  estimated: TimePoint | null;

  /**
   * Posted or actual time, once Amtrak has one.
   */
  actual: TimePoint | null;

  /**
   * Minutes late. Negative means early.
   */
  delayMinutes: number | null;
}

/**
 * A station the tools return.
 */
export interface Station {
  /** Amtrak code, such as `BOS`. */
  code: string;
  /** Display name, such as `Boston, MA`. */
  name: string;
  /** City. */
  city: string;
  /** State or province abbreviation. */
  state: string;
  /** Facility name, such as `South Station`. Empty when Amtrak has none. */
  facility: string;
  /** Alternate names. */
  aliases: string[];
  /** Latitude in degrees, when the directory has one. */
  latitude: number | null;
  /** Longitude in degrees, when the directory has one. */
  longitude: number | null;
  /** IANA zone once a train stop has named it. */
  timeZone: string | null;
}

/**
 * One stop on a train, in feed order.
 */
export interface JourneyStop {
  /** 1-based order. */
  sequence: number;
  /** Station. */
  station: Pick<Station, "code" | "name" | "timeZone">;
  /** Arrival. `null` at the origin. */
  arrival: TimeSide | null;
  /** Departure. `null` at the destination. */
  departure: TimeSide | null;
  /** Platform track. `null` when Amtrak has not posted one. */
  track: string | null;
  /** Gate, when the status document has one. */
  gate: string | null;
  /** The train has left this stop, or has arrived when this is the last stop. */
  completed: boolean;
  /** Amtrak marked the stop canceled. */
  canceled: boolean;
  /** Operational note that is not just a delay phrase. */
  comment: string | null;
}

/**
 * Where the train is along {@link JourneyStop}.
 */
export interface JourneyProgress {
  /** Last completed stop. */
  lastStop: Pick<Station, "code" | "name" | "timeZone"> | null;
  /** Next stop that is not completed. */
  nextStop: Pick<Station, "code" | "name" | "timeZone"> | null;
  /** Moving position from the fleet geometry. Not the status document's origin pin. */
  position: {
    latitude: number;
    longitude: number;
    /** Compass point from the feed, such as `NW`. */
    heading: string | null;
    /** Miles per hour. The feed's `Velocity` matches train speeds in that unit. */
    speedMph: number | null;
  } | null;
}

/**
 * Full answer for one train-day.
 */
export interface TrainJourney {
  trainNumber: string;
  serviceDate: string;
  name: string | null;
  route: string | null;
  state: string | null;
  origin: Pick<Station, "code" | "name" | "timeZone"> | null;
  destination: Pick<Station, "code" | "name" | "timeZone"> | null;
  progress: JourneyProgress;
  /** Other origin dates in the fleet for this number. */
  otherServiceDates: string[];
  /** Status document could not be read, so tracks may be missing. */
  tracksUnavailable: boolean;
  stops: JourneyStop[];
}

/**
 * One fleet train-day before it is merged with a status document.
 */
export interface FleetTrain {
  trainNumber: string;
  serviceDate: string;
  route: string;
  state: string;
  originCode: string;
  destinationCode: string;
  statusMessage: string;
  eventCode: string | null;
  heading: string | null;
  speedMph: number | null;
  latitude: number | null;
  longitude: number | null;
  updatedAt: string | null;
  stops: FleetStop[];
}

/**
 * One station row on a fleet feature.
 */
export interface FleetStop {
  code: string;
  timeZone: string;
  bus: boolean;
  arrival: TimeSide | null;
  departure: TimeSide | null;
  comments: string[];
}

/**
 * A stop parsed from `statuses/{train}`.
 */
export interface StatusStop {
  code: string;
  name: string;
  timeZone: string | null;
  arrival: TimeSide | null;
  departure: TimeSide | null;
  track: string | null;
  gate: string | null;
  canceled: boolean;
  comment: string | null;
}

/**
 * A usable status document.
 */
export interface StatusDocument {
  trainNumber: string;
  serviceDate: string;
  name: string | null;
  stops: StatusStop[];
}

/**
 * Map route from `RoutesList.json`.
 */
export interface MapRoute {
  name: string;
  cmsId: string | null;
}
