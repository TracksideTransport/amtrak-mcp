/**
 * Station directory from decrypted `trainStations`, plus name matching.
 */

import { AmtrakError } from "./errors.js";
import type { Station } from "./model.js";

/**
 * Result of resolving a code or a name.
 */
export interface StationMatch {
  /** The station to use. `null` when nothing was close, or when several were. */
  match: Station | null;
  /** Close stations. More than one when {@link StationMatch.ambiguous} is set. */
  candidates: Station[];
  /** The name matched several stations. The caller should not guess. */
  ambiguous: boolean;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Parses the decrypted station directory.
 *
 * @param payload - JSON value of `trainStations`.
 * @returns Stations keyed by code, in directory order.
 * @throws {@link AmtrakError} when the document has no feature list.
 */
export function parseStations(payload: unknown): Station[] {
  const features = (payload as { StationsDataResponse?: { features?: unknown } } | null)?.StationsDataResponse?.features;
  if (!Array.isArray(features)) throw new AmtrakError("Amtrak station directory was not a feature collection.");
  const stations: Station[] = [];
  for (const feature of features) {
    if (!feature || typeof feature !== "object") continue;
    const properties = (feature as { properties?: unknown }).properties;
    if (!properties || typeof properties !== "object") continue;
    const row = properties as Record<string, unknown>;
    const code = text(row.Code).toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) continue;
    const aliases = text(row.StationAliases)
      .split(/[|,]/)
      .map((item) => item.trim())
      .filter(Boolean);
    stations.push({
      code,
      name: text(row.Name) || text(row.StationName) || code,
      city: text(row.City),
      state: text(row.State),
      facility: text(row.StationFacilityName),
      aliases,
      latitude: numberOrNull(row.lat),
      longitude: numberOrNull(row.lon),
      timeZone: null,
    });
  }
  return stations;
}

/**
 * Fills `timeZone` from fleet stops. A code keeps the first zone it is seen with.
 *
 * @param stations - Directory rows.
 * @param zones - Code to IANA zone, from the fleet feed.
 * @returns The same stations, with zones copied on.
 */
export function applyZones(stations: Station[], zones: Map<string, string>): Station[] {
  return stations.map((station) => ({ ...station, timeZone: zones.get(station.code) ?? station.timeZone }));
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function score(station: Station, query: string): number {
  const q = normalize(query);
  if (!q) return 0;
  if (q.replace(/ /g, "") === station.code.toLowerCase()) return 100;
  const fields = [station.name, station.city, `${station.city} ${station.state}`, station.facility, ...station.aliases];
  let best = 0;
  for (const field of fields) {
    const name = normalize(field);
    if (!name) continue;
    if (name === q) best = Math.max(best, 96);
    else if (name.startsWith(q)) best = Math.max(best, 86);
    else if (q.split(" ").every((token) => name.includes(token))) best = Math.max(best, 78);
    else if (name.includes(q)) best = Math.max(best, 70);
  }
  return best;
}

/**
 * Resolves a station code or a name.
 *
 * A 3-letter code that exists is exact. Otherwise the best name has to lead
 * the runner-up by a clear gap. Several close names are returned as candidates.
 *
 * @param stations - Directory.
 * @param query - Code or name, such as `BOS` or `South Station`.
 * @returns The match decision.
 */
export function matchStation(stations: Station[], query: string): StationMatch {
  const trimmed = query.trim();
  if (!trimmed) return { match: null, candidates: [], ambiguous: false };
  const code = trimmed.toUpperCase();
  if (/^[A-Z]{3}$/.test(code)) {
    const exact = stations.find((station) => station.code === code);
    if (exact) return { match: exact, candidates: [exact], ambiguous: false };
  }
  const ranked = stations
    .map((station) => ({ station, score: score(station, trimmed) }))
    .filter((item) => item.score >= 70)
    .sort((a, b) => b.score - a.score || a.station.code.localeCompare(b.station.code));
  if (ranked.length === 0) {
    const suggestions = stations
      .map((station) => ({ station, score: score(station, trimmed) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((item) => item.station);
    return { match: null, candidates: suggestions, ambiguous: false };
  }
  const top = ranked[0];
  const close = ranked.filter((item) => top.score - item.score <= 8).map((item) => item.station);
  if (close.length > 1) {
    return { match: null, candidates: close.slice(0, 8), ambiguous: true };
  }
  return { match: top.station, candidates: [top.station], ambiguous: false };
}

/**
 * Looks up one code. Unknown codes keep the code as the name.
 *
 * @param stations - Directory.
 * @param code - Station code.
 * @param timeZone - Zone from the stop, when the directory has none.
 * @returns A station summary.
 */
export function stationByCode(stations: Station[], code: string, timeZone: string | null): Pick<Station, "code" | "name" | "timeZone"> {
  const found = stations.find((station) => station.code === code);
  return {
    code,
    name: found?.name ?? code,
    timeZone: timeZone ?? found?.timeZone ?? null,
  };
}
