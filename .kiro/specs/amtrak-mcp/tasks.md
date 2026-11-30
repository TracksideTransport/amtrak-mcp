# Tasks

- [x] Scaffold the TypeScript package `@trackside/amtrak-mcp` (bin `amtrak-mcp`, MIT, repo URLs for TracksideTransport/amtrak-mcp)
- [x] Client: User-Agent, rate limit, TTL cache, map decrypt, Chrome for `www.amtrak.com` unless `AMTRAK_BROWSER=0`
- [x] Parse fleet, stations, routes, status documents, and alerts
- [x] Tools: `get_train_status`, `get_train_positions`, `get_station_board`, `get_alerts`, `lookup_station`, `lookup_route`
- [x] Fixture tests with no network; opt-in live test
- [x] README (install, tools, examples, caveats, credits, disclaimer) and `RELEASING.md` plus `release.yml`
- [x] CI green: lint, typecheck, test, build

Specs, steering, and `ci.yml` land before the implementation.
