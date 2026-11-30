import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { AmtrakClient } from "../src/amtrak/client.js";
import { AmtrakService } from "../src/amtrak/service.js";
import { createAmtrakServer } from "../src/server.js";
import { fixtureUpstream } from "./helpers.js";

const NOW = new Date("2026-11-30T14:00:00Z");

/**
 * Connects an in-memory MCP client to a server backed by fixtures.
 *
 * @param calls - Recorded upstream calls.
 * @returns The connected client. The caller closes it.
 */
async function connect(calls: { url: string; userAgent: string }[] = []) {
  const client = new AmtrakClient({
    upstream: fixtureUpstream(calls),
    browser: null,
    minIntervalMs: 0,
    cache: true,
    now: () => NOW.getTime(),
  });
  const server = createAmtrakServer({ service: new AmtrakService(client, () => NOW) });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const mcp = new Client({ name: "amtrak-test", version: "0.0.0" });
  await mcp.connect(clientTransport);
  return mcp;
}

async function call(mcp: Client, name: string, args: Record<string, unknown>) {
  const result = (await mcp.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content?: { type: string; text?: string }[];
  };
  const text = result.content?.find((item) => item.type === "text")?.text ?? "";
  const json = text.includes("\n\n") ? (JSON.parse(text.slice(text.indexOf("\n\n") + 2)) as unknown) : null;
  return { isError: result.isError === true, text, json };
}

describe("MCP tools", () => {
  it("returns the journey with tracks and a local-time progress", async () => {
    const calls: { url: string; userAgent: string }[] = [];
    const mcp = await connect(calls);
    try {
      const result = await call(mcp, "get_train_status", { train: "A0067" });
      expect(result.isError).toBe(false);
      const journey = result.json as { progress: { nextStop: { code: string } }; stops: { track: string | null }[] };
      expect(journey.progress.nextStop.code).toBe("PVD");
      expect(journey.stops[1]?.track).toBe("2");
      expect(result.text).toContain("2026-11-30T09:10:00-05:00");
      expect(calls[0]?.userAgent).toContain("amtrak-mcp/");
      expect(calls[0]?.userAgent).toContain("https://github.com/TracksideTransport/amtrak-mcp");
      expect(calls.some((call) => call.url.includes("/statuses/67?service-date=2026-11-30"))).toBe(true);
    } finally {
      await mcp.close();
    }
  });

  it("filters positions and looks up a station without guessing a shared name", async () => {
    const mcp = await connect();
    try {
      const positions = await call(mcp, "get_train_positions", { route: "acela", limit: 10 });
      const rows = (positions.json as { trains: { trainNumber: string }[] }).trains;
      expect(rows.map((row) => row.trainNumber)).toEqual(["2150"]);
      const station = await call(mcp, "lookup_station", { query: "KIN" });
      expect((station.json as { match: { code: string; name: string } }).match.code).toBe("KIN");
      const ambiguous = await call(mcp, "lookup_station", { query: "Springfield" });
      expect((ambiguous.json as { ambiguous: boolean }).ambiguous).toBe(true);
      const route = await call(mcp, "lookup_route", { query: "Northeast" });
      expect(JSON.stringify(route.json)).toContain("67");
    } finally {
      await mcp.close();
    }
  });

  it("builds a station board and keeps fleet comments when notices are blocked", async () => {
    const mcp = await connect();
    try {
      const board = await call(mcp, "get_station_board", { station: "PVD", serviceDate: "2026-11-30" });
      const body = board.json as { arrivals: { track: string | null; delayMinutes: number }[]; departures: { gate: string | null }[] };
      expect(body.arrivals[0]?.delayMinutes).toBe(10);
      expect(body.arrivals[0]?.track).toBe("2");
      expect(body.departures[0]?.gate).toBe("A");
      const alerts = await call(mcp, "get_alerts", { train: "67" });
      expect(alerts.text).toContain("HOLD FOR CONNECTING");
      expect(alerts.text).not.toContain("5 MI LATE");
    } finally {
      await mcp.close();
    }
  });

  it("returns the upstream message when the train does not operate", async () => {
    const mcp = await connect();
    try {
      const result = await call(mcp, "get_train_status", { train: "999", serviceDate: "2026-11-30" });
      expect(result.isError).toBe(true);
      expect(result.text).toContain("does not operate");
    } finally {
      await mcp.close();
    }
  });
});
