# Structure

```
.kiro/steering/          product, tech, structure
.kiro/specs/amtrak-mcp/  requirements, design, tasks
.github/workflows/       ci.yml, and release.yml once the package is implemented
src/version.ts           version and User-Agent
src/cli.ts               stdio by default, --http optional
src/server.ts            MCP server factory (injectable client)
src/http.ts              stateless Streamable HTTP
src/amtrak/              decrypt, fetch, cache, parse, station match
src/mcp/                 tool registration and result formatting
test/                    fixture tests; *.live.test.ts is opt-in
RELEASING.md             npm publish steps (not in the README)
```

Parsing stays in `src/amtrak/`. Tool handlers stay in `src/mcp/` and call the client. Tests pass a fake `fetch` and never open a socket to Amtrak.

License is MIT (`LICENSE`). Amtrak-GTFS-RT stays a credit and a source of endpoint notes, not a dependency.
