# Product

`@trackside/amtrak-mcp` is a read-only MCP server for live Amtrak questions. It is published from [TracksideTransport/amtrak-mcp](https://github.com/TracksideTransport/amtrak-mcp). It is not affiliated with Amtrak.

Callers pass Amtrak station codes (`BOS`, `PVD`, `KIN`, `NYP`) or train numbers. Station names are accepted where a tool asks for a station: an exact code wins, a name resolves when it is unambiguous, and an ambiguous name returns candidates instead of a guess.

The server answers:

- One train's journey: every stop in order, scheduled and actual or estimated times in the station's local zone, delay minutes, track when known, whether the stop is completed, and where the train is now (last stop, next stop, and position when the fleet feed has one).
- Live positions, optionally filtered by route name or bounding box.
- A station's departures and arrivals, with tracks when the status document is reachable.
- Alerts and operational comments.
- Station and route lookup.

It does not book, sign in, or read account data. It does not wrap [gtfs-mcp](https://github.com/sohampatwardhan/gtfs-mcp) and does not put Amtrak logic there.

Endpoint behavior, headers, the map-feed envelope, and the quirks below come from public observations recorded in [TracksideTransport/Amtrak-GTFS-RT](https://github.com/TracksideTransport/Amtrak-GTFS-RT) (Piero Maddaleni / piemadd's map-feed work, and that repo's later research). Amtrak-GTFS-RT is AGPL-3.0. This package is MIT and does not copy that source.
