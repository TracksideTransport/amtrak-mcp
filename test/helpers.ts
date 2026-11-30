import { createCipheriv, pbkdf2Sync } from "node:crypto";

const SALT = Buffer.from("9a3686ac", "hex");
const IV = Buffer.from("c6eb2f7f5c4740c1a2f708fefd947d39", "hex");
const PUBLIC_KEY = Buffer.from("69af143c-e8cf-47f8-bf09-fc1f61e5cc33");

/**
 * Encrypts `plain` the way the map feed encrypts a blob.
 *
 * @param plain - UTF-8 text.
 * @param password - Key password.
 * @returns Ciphertext.
 */
function encrypt(plain: string, password: Buffer): Buffer {
  const key = pbkdf2Sync(password, SALT, 1000, 16, "sha1");
  const cipher = createCipheriv("aes-128-cbc", key, IV);
  return Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
}

/**
 * Wraps JSON in the maps envelope so {@link decryptMapPayload} can open it.
 *
 * @param json - JSON text.
 * @returns Ciphertext body with an 88-character key blob appended.
 */
export function envelope(json: string): string {
  const privateKey = "fixture-private-key-0123456789abcdef";
  const padded = `${privateKey}|meta`.padEnd(63, ".");
  const keyBlob = encrypt(padded, PUBLIC_KEY).toString("base64");
  if (keyBlob.length !== 88) throw new Error(`key blob is ${keyBlob.length} chars, expected 88`);
  return encrypt(json, Buffer.from(privateKey)).toString("base64") + keyBlob;
}

/**
 * A small fleet, station directory, and status document for offline tests.
 */
export const fixture = {
  fleet: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [-71.41, 41.82] },
        properties: {
          TrainNum: "0067",
          RouteName: "Northeast Regional",
          TrainState: "Active",
          OrigCode: "BOS",
          DestCode: "NYP",
          OrigSchDep: "11/30/2026 08:00:00",
          EventCode: "PVD",
          Heading: "SW",
          Velocity: "55.2",
          StatusMsg: " ",
          Station1: {
            code: "BOS",
            tz: "E",
            bus: false,
            schdep: "11/30/2026 08:00:00",
            postdep: "11/30/2026 08:05:00",
            postcmnt: "5 MI LATE",
          },
          Station2: {
            code: "PVD",
            tz: "E",
            bus: false,
            scharr: "11/30/2026 09:00:00",
            schdep: "11/30/2026 09:05:00",
            estarr: "11/30/2026 09:10:00",
            estdep: "11/30/2026 09:15:00",
            estarrcmnt: "10 MI LATE",
            estdepcmnt: "10 MI LATE",
            schcmnt: "HOLD FOR CONNECTING",
          },
          Station3: {
            code: "BUS",
            tz: "E",
            bus: true,
            scharr: "11/30/2026 09:30:00",
          },
          Station4: {
            code: "NYP",
            tz: "E",
            bus: false,
            scharr: "11/30/2026 12:00:00",
            estarr: "11/30/2026 12:20:00",
            estarrcmnt: "20 MI LATE",
          },
        },
      },
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [-73.99, 40.75] },
        properties: {
          TrainNum: "A2150",
          RouteName: "Acela",
          TrainState: "Predeparture",
          OrigCode: "NYP",
          DestCode: "BOS",
          OrigSchDep: "11/30/2026 4:00:00 PM",
          Heading: "NE",
          Velocity: "0",
          Station1: { code: "NYP", tz: "E", bus: false, schdep: "11/30/2026 16:00:00" },
          Station2: { code: "BOS", tz: "E", bus: false, scharr: "11/30/2026 19:30:00" },
        },
      },
    ],
  },
  stations: {
    responseCode: 0,
    StationsDataResponse: {
      features: [
        properties("BOS", "Boston, MA", "Boston", "MA", "South Station", "South Station", 42.35, -71.06),
        properties("PVD", "Providence, RI", "Providence", "RI", "", "", 41.82, -71.41),
        properties("NYP", "New York, NY", "New York", "NY", "Moynihan Train Hall", "Penn Station", 40.75, -73.99),
        properties("KIN", "Kingston, RI", "West Kingston", "RI", "", "", 41.48, -71.56),
        properties("SPG", "Springfield, MA", "Springfield", "MA", "", "", 42.1, -72.59),
        properties("SPI", "Springfield, IL", "Springfield", "IL", "", "", 39.8, -89.65),
        properties("YUM", "Yuma, AZ", "Yuma", "AZ", "", "", 32.72, -114.62),
      ],
    },
  },
  routes: [
    { Name: "Northeast Regional", CMSID: "ner" },
    { Name: "Acela", CMSID: "acela" },
  ],
  status67: {
    data: [
      {
        travelService: {
          number: "0067",
          date: "2026-11-30",
          name: { description: "Northeast Regional" },
        },
        stops: [
          {
            station: { code: "BOS", name: "Boston, MA", timeZone: "America/New_York" },
            departure: {
              schedule: { dateTime: "2026-11-30T08:00:00-05:00" },
              statusInfo: { status: "DEPARTED", dateTimeType: "ACTUAL", dateTime: "2026-11-30T08:05:00-05:00", delay: "PT5M" },
              track: { number: "3" },
            },
          },
          {
            station: { code: "PVD", name: "Providence, RI", timeZone: "America/New_York" },
            arrival: {
              schedule: { dateTime: "2026-11-30T09:00:00-05:00" },
              statusInfo: { status: "DELAYED", dateTimeType: "ESTIMATE", dateTime: "2026-11-30T09:10:00-05:00", delay: "PT10M", autoCalculated: false },
              track: { number: "TBD" },
            },
            departure: {
              schedule: { dateTime: "2026-11-30T09:05:00-05:00" },
              statusInfo: { status: "DELAYED", dateTimeType: "ESTIMATE", dateTime: "2026-11-30T09:15:00-05:00", delay: "PT10M" },
              track: { number: "2" },
              gate: { number: "A" },
            },
          },
          {
            station: { code: "NYP", name: "New York, NY", timeZone: "America/New_York" },
            arrival: {
              schedule: { dateTime: "2026-11-30T12:00:00-05:00" },
              statusInfo: { status: "DELAYED", dateTimeType: "ESTIMATE", dateTime: "2026-11-30T12:20:00-05:00", delay: "PT20M", autoCalculated: true },
              track: { number: "" },
            },
          },
        ],
      },
    ],
  },
  notRunning: {
    error: {
      code: "ODH-30003",
      message: "Service does not operate on requested date.",
      businessMessage: "The train number entered does not operate on the date selected.",
    },
  },
};

function properties(
  code: string,
  name: string,
  city: string,
  state: string,
  facility: string,
  aliases: string,
  lat: number,
  lon: number,
) {
  return {
    properties: {
      Code: code,
      Name: name,
      City: city,
      State: state,
      StationFacilityName: facility,
      StationAliases: aliases,
      lat,
      lon,
    },
  };
}

/**
 * Upstream that serves {@link fixture} and never touches the network.
 *
 * @param calls - Optional array that records URLs.
 * @returns A request function and the headers from the last call.
 */
export function fixtureUpstream(calls: { url: string; userAgent: string }[] = []) {
  return {
    async request(url: string, headers: Record<string, string>) {
      calls.push({ url, userAgent: headers["user-agent"] ?? "" });
      if (url.includes("getTrainsData")) return { status: 200, body: envelope(JSON.stringify(fixture.fleet)) };
      if (url.includes("trainStations")) return { status: 200, body: envelope(JSON.stringify(fixture.stations)) };
      if (url.includes("RoutesList")) return { status: 200, body: JSON.stringify(fixture.routes) };
      if (url.includes("/statuses/67")) return { status: 200, body: JSON.stringify(fixture.status67) };
      if (url.includes("/statuses/999")) return { status: 200, body: JSON.stringify(fixture.notRunning) };
      if (url.includes("/alert")) return { status: 403, body: "<html><title>Amtrak</title>background_header.png" };
      return { status: 404, body: "missing" };
    },
  };
}
