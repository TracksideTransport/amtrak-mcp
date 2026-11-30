# Tasks

- [ ] Scaffold the TypeScript package `@trackside/amtrak-mcp` (bin `amtrak-mcp`, MIT, repo URLs for TracksideTransport/amtrak-mcp)
- [ ] Client: User-Agent, rate limit, TTL cache, map decrypt, Chrome fallback for `www.amtrak.com`
- [ ] Parse fleet, stations, routes, status documents, and alerts
- [ ] Tools: `get_train_status`, `get_train_positions`, `get_station_board`, `get_alerts`, `lookup_station`, `lookup_route`
- [ ] Fixture tests with no network; opt-in live test
- [ ] README (install, tools, examples, caveats, credits, disclaimer) and `RELEASING.md` plus `release.yml`
- [ ] CI green: lint, typecheck, test, build

Specs, steering, and `ci.yml` land before the implementation.
