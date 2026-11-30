# Requirements

Package `@trackside/amtrak-mcp`, repo [TracksideTransport/amtrak-mcp](https://github.com/TracksideTransport/amtrak-mcp). Read-only public Amtrak data for MCP clients. Spec of record is issue #1, plus the owner's follow-ups: station codes and names, and full journey progress.

## 1. Train status

As a caller I pass a train number and an optional service date (`YYYY-MM-DD`) so I can see the whole trip.

- The numeric train number matches `0167`, `167`, and `A0167`.
- When the date is omitted and more than one service date is in the fleet, use the one with a stop closest to now and list the others.
- Stops are in feed order. Each stop has the station code and name, the station's IANA zone, scheduled and estimated or posted arrival and departure in that zone, delay in minutes (late positive, early negative), track when the status document has one, `completed`, and `canceled`.
- `progress.lastStop` is the last completed stop. `progress.nextStop` is the next stop that is not completed. `progress.position` is latitude, longitude, compass heading, and speed in mph when the fleet feature is active and has a point.
- A train that does not operate on that date returns the upstream message, not an empty success.

## 2. Positions

As a caller I want trains on the map, optionally limited to a route name and a box (`north`, `south`, `east`, `west`).

- Each row has train number, service date, route, state, longitude, latitude, heading, and speed.
- Trains without a geometry point are left out.

## 3. Station board

As a caller I pass a station code or name and want departures and arrivals.

- An exact code returns that station. A single good name match does too. Several close names return `ambiguous: true` and candidates, and do not pick one.
- Rows include train number, route, the other end (destination for a departure, origin for an arrival), scheduled and estimated times in the station zone, delay minutes, and track when a status document was fetched.
- At most 8 status documents are fetched per board, nearest to now first.

## 4. Alerts

As a caller I want operational notices, optionally filtered by station, route, or train.

- Include non-empty fleet comments that are not just "ON TIME" or "N MI LATE/EARLY".
- Include the public notices page when it is readable. A 403 does not fail the tool.

## 5. Lookup

As a caller I look up a station or a route by code or name.

- Station results include code, name, city, state, facility, aliases, coordinates, and time zone when known.
- Route results include the map route name and, when the fleet is loaded, train numbers currently on that route.

## 6. Behavior

- No network in `npm test`. Live checks are opt-in.
- Descriptive User-Agent, serial requests, short TTLs. No browser user-agent spoofing.
- Chrome for `www.amtrak.com` is on unless `AMTRAK_BROWSER` is `0` or `false`. Without it, map-feed times, positions, stations, and routes still return, and tracks come back unavailable.
- README credits piemadd and Amtrak-GTFS-RT and states there is no Amtrak affiliation. Release steps are only in `RELEASING.md`.
