/**
 * Package identity for `@trackside/amtrak-mcp`.
 */

import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

/**
 * Version string from this package's `package.json`.
 */
export const VERSION = (require("../package.json") as { version: string }).version;

/**
 * `User-Agent` sent on Amtrak requests. It names this package and the repo.
 */
export const USER_AGENT = `amtrak-mcp/${VERSION} (+https://github.com/TracksideTransport/amtrak-mcp)`;

/**
 * MCP server name reported during initialization.
 */
export const SERVER_NAME = "amtrak-mcp";
