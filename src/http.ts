/**
 * Stateless Streamable HTTP transport.
 *
 * Each MCP request builds a fresh server. One Amtrak client is shared so the
 * cache, the rate limit, and Chrome stay shared. There is no authentication.
 * Bind it to localhost.
 */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createAmtrakServer, type AmtrakServerOptions } from "./server.js";

/**
 * Bind address and server options for {@link startHttpServer}.
 */
export interface HttpServerOptions extends AmtrakServerOptions {
  /**
   * Interface to bind.
   *
   * @defaultValue `"127.0.0.1"`
   */
  host?: string;

  /**
   * TCP port. `0` asks the operating system for a free port.
   *
   * @defaultValue 3333
   */
  port?: number;
}

/**
 * A listening server and its MCP URL.
 */
export interface RunningHttpServer {
  /** MCP endpoint, for example `http://127.0.0.1:3333/mcp`. */
  url: string;
  /** Port actually bound. */
  port: number;
  /**
   * Stops accepting connections.
   *
   * @returns A promise that resolves when the server has closed.
   */
  close: () => Promise<void>;
}

/**
 * Starts a stateless Streamable HTTP server.
 *
 * `POST /mcp` handles MCP. `GET /health` returns `ok`. Anything else is 404.
 *
 * @param options - Bind address and Amtrak client options.
 * @returns The bound URL and a close function.
 */
export function startHttpServer(options: HttpServerOptions = {}): Promise<RunningHttpServer> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 3333;
  const shared: HttpServerOptions = { ...options };

  const http = createServer(async (req, res) => {
    try {
      await handleHttp(req, res, shared);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Request failed.";
      console.error("[amtrak-mcp]", error);
      if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32603, message }, id: null }));
    }
  });

  return new Promise((resolve, reject) => {
    http.once("error", reject);
    http.listen(port, host, () => {
      const address = http.address();
      const bound = typeof address === "object" && address ? address.port : port;
      resolve({
        url: `http://${host}:${bound}/mcp`,
        port: bound,
        close: () =>
          new Promise((closeResolve, closeReject) => {
            http.close((error) => (error ? closeReject(error) : closeResolve()));
          }),
      });
    });
  });
}

async function handleHttp(req: IncomingMessage, res: ServerResponse, options: HttpServerOptions): Promise<void> {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-headers", "content-type, mcp-session-id, mcp-protocol-version, last-event-id");
  res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (url.pathname === "/health") {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end("ok");
    return;
  }
  if (url.pathname !== "/mcp") {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const server = createAmtrakServer(options);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  const body = req.method === "POST" ? await readJsonBody(req) : undefined;
  await transport.handleRequest(req, res, body);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return undefined;
  return JSON.parse(text) as unknown;
}
