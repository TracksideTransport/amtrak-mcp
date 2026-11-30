# Design

One process. Tools call `AmtrakClient`. The client rate-limits, caches, decrypts map payloads, and parses. Handlers return compact JSON text.

## Tools

| Tool | Input | Result |
| --- | --- | --- |
| `get_train_status` | `train`, optional `serviceDate` | Journey in requirement 1 |
| `get_train_positions` | optional `route`, `north`, `south`, `east`, `west`, `limit` (default 50, max 200) | Position rows |
| `get_station_board` | `station`, optional `serviceDate` | `departures`, `arrivals`, or candidates |
| `get_alerts` | optional `station`, `route`, `train` | Notice list |
| `lookup_station` | `query` | One station, or candidates |
| `lookup_route` | `query` | Matching routes |

Times are objects: `{ "local": "<ISO-8601 with offset>", "timeZone": "<IANA>" }`. Missing sides are `null`.

## Where the train is

Completed when any of these hold:

- The status event for the departure (or the arrival, if the stop has no departure) has `dateTimeType: "ACTUAL"`.
- A later stop has an actual.
- Without a status document, `postdep` is present (or `postarr` when there is no departure).
- `TrainState` is `Completed` (every stop), or `Predeparture` (none).
- `EventCode` matches a later stop: earlier stops are completed.

`lastStop` / `nextStop` follow that list. Position comes from the fleet geometry of an `Active` feature. Ignore `locationInfo`.

## Station names

Directory is decrypted `trainStations`: `Code`, `Name`, `City`, `State`, `StationFacilityName`, `StationAliases`, `lat`, `lon`. Time zone is the `tz` letter seen on a fleet stop for that code, with the Arizona exception. Fuzzy match is case-insensitive on code, name, city, facility, and aliases. A 3-letter code that exists is exact.

## Status document

Fetched only for `get_train_status` (one train) and for up to 8 trains on a board. Merge track, gate, actual-versus-estimate, ISO delay (`PT8M`, `PT-37M`), and cancellation onto the fleet stops. Fleet comments still show when the document is missing.

`www.amtrak.com` is fetched with the descriptive User-Agent first. On 403, if `AMTRAK_BROWSER` is not `0` and a local Chrome or Chromium binary exists (`AMTRAK_CHROME` or a usual path), headless Chrome opens a public Amtrak page and runs `fetch` from that page. No extra browser is downloaded. If that also fails, the tool still returns fleet data and `tracksUnavailable: true`.

## Alerts

Fleet `StatusMsg`, `schcmnt`, and estimate or posted comments that are not on-time or "N MI LATE/EARLY". Notices HTML, when the browser path returns it, contributes titles and `/alert/` links. Filters apply after collection.

## Defaults already chosen

- Package name `@trackside/amtrak-mcp`. The `@tracksidetransport` scope question on issue #1 is closed by the owner's `trackside` org.
- No `AllTTMTrains`, no GTFS zip, no dependency on gtfs-mcp.
- No browser UA spoofing. Local Chrome is the fallback for tracks and notices.
- Board track cap is 8. Fleet cache is 45 s.

## Tests

Synthetic fixtures shaped like the fleet feature, the station feature, and the status document. Decrypt is a round trip. Tool tests use an in-memory MCP transport and a fake `fetch`. `test/live.live.test.ts` runs only under `npm run test:live`.
