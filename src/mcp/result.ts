/**
 * Turns tool results into MCP text.
 */

import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { AmtrakError } from "../amtrak/errors.js";

/**
 * A successful tool result: one sentence, then JSON.
 *
 * @param summary - First line, above the JSON.
 * @param data - JSON payload.
 * @returns MCP content.
 */
export function toolText(summary: string, data: unknown): CallToolResult {
  return { content: [{ type: "text", text: `${summary}\n\n${JSON.stringify(data, null, 2)}` }] };
}

/**
 * Turns a thrown value into a tool error.
 *
 * @param error - Rejection from a tool handler.
 * @returns A result with `isError` set.
 */
export function asToolError(error: unknown): CallToolResult {
  if (!(error instanceof AmtrakError)) console.error("[amtrak-mcp]", error);
  const message = error instanceof Error ? error.message : "Unexpected error.";
  return { isError: true, content: [{ type: "text", text: message }] };
}
