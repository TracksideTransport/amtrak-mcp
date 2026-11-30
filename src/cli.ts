#!/usr/bin/env node
/**
 * Command-line entry for `amtrak-mcp`.
 *
 * With no flags the process speaks MCP over stdin and stdout. `--http` listens
 * for stateless Streamable HTTP. Logs go to stderr.
 */

import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { startHttpServer } from "./http.js";
import { createAmtrakServer } from "./server.js";
import { VERSION } from "./version.js";

const help = `amtrak-mcp ${VERSION}

Read-only MCP server for live Amtrak trains.
Not affiliated with Amtrak.

Usage:
  amtrak-mcp                 Start the stdio MCP server
  amtrak-mcp --http          Start Streamable HTTP on 127.0.0.1:3333
  amtrak-mcp --http --port 8787 --host 127.0.0.1

Environment:
  AMTRAK_MIN_INTERVAL_MS     Minimum gap between Amtrak requests (default 500)
  AMTRAK_CACHE=0             Disable the in-memory cache
  AMTRAK_BROWSER=0           Turn off local Chrome (default is on) for tracks, actual times, and notices
  AMTRAK_CHROME              Path to Chrome or Chromium, used only when the browser is on

HTTP mode does not authenticate clients. Keep it on localhost.
`;

/**
 * Parses flags and starts stdio or HTTP.
 *
 * @returns A promise that stays pending while stdio is connected.
 */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      http: { type: "boolean", default: false },
      port: { type: "string" },
      host: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
    strict: true,
  });
  if (values.help) {
    process.stdout.write(help);
    return;
  }
  if (values.http || values.port || values.host) {
    const port = values.port ? Number(values.port) : 3333;
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Port "${values.port}" is not valid.`);
    const running = await startHttpServer({ host: values.host ?? "127.0.0.1", port });
    console.error(`amtrak-mcp listening on ${running.url}`);
    return;
  }
  const server = createAmtrakServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("amtrak-mcp running on stdio");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
