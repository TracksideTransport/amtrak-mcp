/**
 * MCP tools for live Amtrak data.
 *
 * Station arguments accept a code (`BOS`, `PVD`, `KIN`, `NYP`) or a name.
 * An ambiguous name returns candidates instead of a guess. Times are in the
 * station's local zone.
 */

import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { AmtrakError } from "../amtrak/errors.js";
import type { AmtrakService } from "../amtrak/service.js";
import { asToolError, toolText } from "./result.js";

const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;

const station = z.string().min(1).describe("Amtrak station code (BOS, NYP, KIN) or a station name.");
const train = z.string().min(1).describe("Train number, such as 67. Leading zeros and a leading A are ignored.");
const serviceDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .describe("Service date YYYY-MM-DD. For a train this is the day it left its origin. Omit to use the trip closest to now.");

/**
 * Registers the six Amtrak tools.
 *
 * @param server - MCP server that will own the tools.
 * @param service - Amtrak reader. Tests inject one backed by fixtures.
 */
export function registerAmtrakTools(server: McpServer, service: AmtrakService): void {
  server.registerTool(
    "get_train_status",
    {
      title: "Train status",
      description:
        "Journey for one Amtrak train: every stop in order with scheduled, estimated, and actual times in the station's local zone, delay minutes, track when posted, whether the stop is completed, and where the train is now (last stop, next stop, and map position). Pass the train number and an optional origin service date.",
      inputSchema: { train, serviceDate },
      annotations,
    },
    async (args) => {
      try {
        const journey = await service.trainStatus(args.train, args.serviceDate);
        if ("error" in journey) return asToolError(new AmtrakError(journey.error));
        const here = journey.progress.nextStop ? `next ${journey.progress.nextStop.code}` : "no remaining stops";
        return toolText(`Train ${journey.trainNumber} on ${journey.serviceDate}, ${here}.`, journey);
      } catch (error) {
        return asToolError(error);
      }
    },
  );

  server.registerTool(
    "get_train_positions",
    {
      title: "Train positions",
      description:
        "Live Amtrak train positions from the map feed. Filter with a route name (for example Northeast or Acela) and a bounding box (north, south, east, west). Each row includes latitude, longitude, compass heading, and speed in mph.",
      inputSchema: {
        route: z.string().optional().describe("Route name fragment, matched against the fleet route name."),
        north: z.number().optional().describe("Northern latitude of the box."),
        south: z.number().optional().describe("Southern latitude of the box."),
        east: z.number().optional().describe("Eastern longitude of the box."),
        west: z.number().optional().describe("Western longitude of the box."),
        limit: z.number().int().min(1).max(200).optional().describe("Maximum trains. Default 50."),
      },
      annotations,
    },
    async (args) => {
      try {
        const trains = await service.positions({ ...args, limit: args.limit ?? 50 });
        return toolText(`${trains.length} trains with a map position.`, { trains });
      } catch (error) {
        return asToolError(error);
      }
    },
  );

  server.registerTool(
    "get_station_board",
    {
      title: "Station departures and arrivals",
      description:
        "Departures and arrivals at one Amtrak station, with tracks when the status document is readable. Pass a station code or name. An ambiguous name returns candidates and does not pick one. serviceDate is the local calendar date at the station.",
      inputSchema: { station, serviceDate },
      annotations,
    },
    async (args) => {
      try {
        const board = await service.stationBoard(args.station, args.serviceDate);
        if (!board.station) {
          const summary = board.ambiguous ? "That station name matches more than one station." : "No station matched.";
          return toolText(summary, { ambiguous: board.ambiguous, candidates: board.candidates });
        }
        return toolText(
          `${board.station.code} on ${board.serviceDate}: ${board.departures.length} departures, ${board.arrivals.length} arrivals.`,
          board,
        );
      } catch (error) {
        return asToolError(error);
      }
    },
  );

  server.registerTool(
    "get_alerts",
    {
      title: "Alerts",
      description:
        "Operational comments from the live fleet and, when the notices page is readable, titles from Amtrak's public alerts list. Filter by station, route, or train number. A blocked notices page does not fail the tool.",
      inputSchema: {
        station: station.optional().describe("Station code or name. Omit for the whole fleet."),
        route: z.string().optional().describe("Route name fragment."),
        train: train.optional().describe("Train number."),
      },
      annotations,
    },
    async (args) => {
      try {
        const result = await service.alerts(args);
        if (result.station && !result.station.match) {
          const summary = result.station.ambiguous ? "That station name matches more than one station." : "No station matched.";
          return toolText(summary, { ambiguous: result.station.ambiguous, candidates: result.station.candidates });
        }
        return toolText(`${result.notices.length} notices.`, { notices: result.notices });
      } catch (error) {
        return asToolError(error);
      }
    },
  );

  server.registerTool(
    "lookup_station",
    {
      title: "Look up a station",
      description:
        "Look up an Amtrak station by code (BOS, PVD, KIN, NYP) or by name. Returns code, name, city, facility, aliases, coordinates, and time zone when a live train has named the zone. An ambiguous name returns the candidates.",
      inputSchema: { query: z.string().min(1).describe("Station code or name.") },
      annotations,
    },
    async (args) => {
      try {
        const result = await service.lookupStation(args.query);
        if (!result.match) {
          const summary = result.ambiguous ? "That name matches more than one station." : "No station matched.";
          return toolText(summary, result);
        }
        return toolText(`${result.match.code} ${result.match.name}.`, result);
      } catch (error) {
        return asToolError(error);
      }
    },
  );

  server.registerTool(
    "lookup_route",
    {
      title: "Look up a route",
      description:
        "Look up an Amtrak route by name, such as Acela, Northeast Regional, or Lake Shore. Returns the map name and the train numbers currently on that route.",
      inputSchema: { query: z.string().min(1).describe("Route name or fragment.") },
      annotations,
    },
    async (args) => {
      try {
        const routes = await service.lookupRoute(args.query);
        return toolText(`${routes.length} routes.`, { routes });
      } catch (error) {
        return asToolError(error);
      }
    },
  );
}
