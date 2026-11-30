/**
 * MCP server factory for the Amtrak tools.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AmtrakClient, type AmtrakClientOptions } from "./amtrak/client.js";
import { AmtrakService } from "./amtrak/service.js";
import { registerAmtrakTools } from "./mcp/tools.js";
import { SERVER_NAME, VERSION } from "./version.js";

/**
 * Construction options for {@link createAmtrakServer}.
 */
export interface AmtrakServerOptions {
  /**
   * Service to use for every tool.
   *
   * @remarks
   * Tests pass a service whose client uses fixture payloads. When omitted, a
   * client is built from the environment.
   */
  service?: AmtrakService;

  /**
   * Options for the default {@link AmtrakClient}, used when `service` is omitted.
   */
  clientOptions?: AmtrakClientOptions;

  /**
   * Clock forwarded to the service when `service` is omitted.
   */
  now?: () => Date;
}

/**
 * Creates an MCP server with the Amtrak tools registered.
 *
 * @param options - Optional service override.
 * @returns A server ready for `connect`.
 *
 * @example
 *
 * ```ts
 * const server = createAmtrakServer();
 * await server.connect(transport);
 * ```
 */
export function createAmtrakServer(options: AmtrakServerOptions = {}): McpServer {
  const service = options.service ?? new AmtrakService(new AmtrakClient(options.clientOptions), options.now);
  const server = new McpServer({
    name: SERVER_NAME,
    version: VERSION,
  });
  registerAmtrakTools(server, service);
  return server;
}

export { AmtrakClient, AmtrakService };
