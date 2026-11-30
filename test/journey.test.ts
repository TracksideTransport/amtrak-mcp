import { describe, expect, it } from "vitest";
import { parseFleet, selectTrain } from "../src/amtrak/fleet.js";
import { buildJourney } from "../src/amtrak/journey.js";
import { applyZones, matchStation, parseStations } from "../src/amtrak/stations.js";
import { parseStatus } from "../src/amtrak/status.js";
import { decryptMapPayload } from "../src/amtrak/decrypt.js";
import { envelope, fixture } from "./helpers.js";

const stations = parseStations(fixture.stations);
const fleet = parseFleet(fixture.fleet);

describe("map envelope", () => {
  it("round-trips a fleet document", () => {
    const text = decryptMapPayload(envelope(JSON.stringify({ ok: true })));
    expect(JSON.parse(text)).toEqual({ ok: true });
  });
});

describe("journey", () => {
  it("normalizes the train number and keeps the origin date", () => {
    const train = fleet.find((item) => item.trainNumber === "67");
    expect(train?.serviceDate).toBe("2026-11-30");
    expect(train?.stops.map((stop) => stop.code)).toEqual(["BOS", "PVD", "NYP"]);
    expect(train?.latitude).toBe(41.82);
    expect(train?.longitude).toBe(-71.41);
    expect(train?.speedMph).toBe(55.2);
    expect(fleet.find((item) => item.trainNumber === "2150")?.serviceDate).toBe("2026-11-30");
  });

  it("lists every stop, the track, and where the train is", () => {
    const train = selectTrain(fleet, "67", undefined, new Date("2026-11-30T14:00:00Z")).train;
    const status = parseStatus(fixture.status67);
    expect("stops" in status).toBe(true);
    const journey = buildJourney(train, "stops" in status ? status : null, stations, [], false);
    expect(journey.stops).toHaveLength(3);
    expect(journey.stops[0]).toMatchObject({
      completed: true,
      track: "3",
      station: { code: "BOS", timeZone: "America/New_York" },
    });
    expect(journey.stops[0]?.departure?.delayMinutes).toBe(5);
    expect(journey.stops[0]?.departure?.actual?.local).toBe("2026-11-30T08:05:00-05:00");
    expect(journey.stops[1]).toMatchObject({
      completed: false,
      track: "2",
      gate: "A",
      comment: "HOLD FOR CONNECTING",
    });
    expect(journey.stops[1]?.arrival?.delayMinutes).toBe(10);
    expect(journey.stops[2]?.track).toBeNull();
    expect(journey.progress.lastStop?.code).toBe("BOS");
    expect(journey.progress.nextStop?.code).toBe("PVD");
    expect(journey.progress.position).toMatchObject({ heading: "SW", speedMph: 55.2, latitude: 41.82 });
  });

  it("returns the business message when the train does not run", () => {
    const status = parseStatus(fixture.notRunning);
    expect(status).toEqual({ error: "The train number entered does not operate on the date selected." });
  });

  it("resolves codes exactly and refuses an ambiguous name", () => {
    expect(matchStation(stations, "bos").match?.code).toBe("BOS");
    expect(matchStation(stations, "South Station").match?.code).toBe("BOS");
    expect(matchStation(stations, "Penn Station").match?.code).toBe("NYP");
    const ambiguous = matchStation(stations, "Springfield");
    expect(ambiguous.ambiguous).toBe(true);
    expect(ambiguous.candidates.map((station) => station.code).sort()).toEqual(["SPG", "SPI"]);
    const zoned = applyZones(stations, new Map([["YUM", "America/Phoenix"]]));
    expect(zoned.find((station) => station.code === "YUM")?.timeZone).toBe("America/Phoenix");
  });
});
