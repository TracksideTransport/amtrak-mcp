# Tech

- TypeScript, Node.js 20+, ESM. MCP SDK over stdio, plus an optional localhost Streamable HTTP mode.
- npm package `@trackside/amtrak-mcp`. Repository, homepage, and bugs point at `https://github.com/TracksideTransport/amtrak-mcp`.
- Tests are Vitest fixtures with no network. `npm run test:live` is opt-in and is not part of CI.
- CI (`.github/workflows/ci.yml`) runs lint, typecheck, test, and build on Node 22.
- Releases, when the owner asks, are GitHub OIDC trusted publishing with provenance (`.github/workflows/release.yml`). Steps live only in `RELEASING.md`. Nothing in this repo publishes or tags on its own.

## Upstream

| Data | URL | Access |
| --- | --- | --- |
| Fleet, positions, stop times | `https://maps.amtrak.com/services/MapDataService/trains/getTrainsData` | Plain HTTPS. Body is the map ciphertext. |
| Station directory | `https://maps.amtrak.com/services/MapDataService/stations/trainStations` | Same ciphertext envelope. |
| Route list | `https://maps.amtrak.com/rttl/js/RoutesList.json` | Plain JSON. |
| Train status, tracks | `https://www.amtrak.com/dotcom/travel-service/statuses/{train}?service-date=YYYY-MM-DD` | Plain HTTPS from this environment returns 403. A local Chrome, when present, loads a public Amtrak page and fetches the URL from the page. |
| Notices | `https://www.amtrak.com/alert` | Same 403 split as the status document. |

`AllTTMTrains` is not used. Checks recorded in Amtrak-GTFS-RT found it hours behind the fleet feed.

The map envelope (public `maps.amtrak.com` client): the last 88 characters are a base64 key blob, the rest is the body. Both are AES-128-CBC. The key is PBKDF2-HMAC-SHA1, 1000 iterations, 16 bytes, salt `9a3686ac`, IV `c6eb2f7f5c4740c1a2f708fefd947d39`. The blob decrypts with the public maps key; the text before `|` decrypts the body. Credit piemadd and Amtrak-GTFS-RT for documenting that envelope. The implementation here is independent.

## Politeness

- `User-Agent`: `amtrak-mcp/<version> (+https://github.com/TracksideTransport/amtrak-mcp)`. Do not impersonate a browser.
- One upstream call at a time, at least 500 ms apart (`AMTRAK_MIN_INTERVAL_MS`).
- Memory cache: fleet 45 s, status document 60 s, notices 5 min, routes 6 h, stations 12 h. `AMTRAK_CACHE=0` disables it.
- A station board fetches at most 8 status documents, chosen by closeness to now.
- Do not call `www.amtrak.com` from tests or from CI.

## Quirks the parser must keep

- `TrainNum` may be zero-padded or `A`-prefixed. Compare and display the numeric form (`0167` and `A0066` are `167` and `66`).
- Service date is the origin calendar day in `OrigSchDep` (`MM/DD/YYYY...`), not the day of a later stop.
- Stop times on the fleet feed are wall clocks in `tz`: `E` `America/New_York`, `C` `America/Chicago`, `M` `America/Denver`, `P` `America/Los_Angeles`. `BEN`, `FLG`, `KNG`, `MRC`, `TUS`, `WLO`, `WMJ`, and `YUM` are `America/Phoenix` even when the feed says `M`.
- Position is the GeoJSON point (`coordinates` are longitude, latitude). The `lat` / `lon` properties are often empty. `statusSummary.locationInfo` on the status document stays at the origin after departure, so it is not the moving position.
- `Velocity` is miles per hour (observed range is train speeds, up to about 120). `Heading` is a compass string (`NW`, `E`).
- Tracks are only on the status document. Blank and `TBD` are not tracks. Prefer `departure.track.number`, else `arrival.track.number`.
- `autoarr` / `autodep` mark a calculated estimate. Prefer a posted or actual time over an auto-calculated one.
- A status document for a train that does not run that date is HTTP 200 with `error.code` such as `ODH-30003`, not an empty list.
