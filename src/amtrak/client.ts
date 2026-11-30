/**
 * Rate-limited, cached reader for the public Amtrak endpoints.
 */

import { USER_AGENT } from "../version.js";
import { ChromeSession, findChrome, type PageBody } from "./browser.js";
import { decryptMapPayload } from "./decrypt.js";
import { AmtrakError } from "./errors.js";
import { parseFleet } from "./fleet.js";
import type { FleetTrain, MapRoute, StatusDocument } from "./model.js";
import { parseStations } from "./stations.js";
import { parseStatus } from "./status.js";
import type { Station } from "./model.js";

/**
 * One HTTP response body.
 */
interface UpstreamResponse {
  status: number;
  body: string;
}

/**
 * Transport the client uses. Tests supply a fake.
 */
export interface Upstream {
  /**
   * Sends one GET.
   *
   * @param url - Absolute URL.
   * @param headers - Headers, including the descriptive User-Agent.
   * @returns Status and body.
   */
  request(url: string, headers: Record<string, string>): Promise<UpstreamResponse>;
}

/**
 * Optional second path for `www.amtrak.com` after a 403.
 */
export interface PageFetcher {
  /**
   * Fetches a URL from a real browser page.
   *
   * @param url - Absolute URL.
   * @returns Status and body.
   */
  fetch(url: string): Promise<PageBody>;
}

const FLEET_URL = "https://maps.amtrak.com/services/MapDataService/trains/getTrainsData";
const STATIONS_URL = "https://maps.amtrak.com/services/MapDataService/stations/trainStations";
const ROUTES_URL = "https://maps.amtrak.com/rttl/js/RoutesList.json";
const NOTICES_URL = "https://www.amtrak.com/alert";

const TTL = {
  fleet: 45_000,
  status: 60_000,
  notices: 5 * 60_000,
  routes: 6 * 60 * 60_000,
  stations: 12 * 60 * 60_000,
} as const;

/**
 * Options for {@link AmtrakClient}.
 */
export interface AmtrakClientOptions {
  /** HTTP transport. Defaults to `fetch`. */
  upstream?: Upstream;
  /** Browser path for `www.amtrak.com`. `null` disables it. */
  browser?: PageFetcher | null;
  /** Minimum gap between upstream calls. Default 500. */
  minIntervalMs?: number;
  /** When false, nothing is cached. */
  cache?: boolean;
  /** Clock for the rate limiter and the cache. */
  now?: () => number;
  /** Delay used by the rate limiter. */
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Default transport: Node `fetch` with the caller's headers.
 *
 * @returns An {@link Upstream} that uses the global fetch.
 */
export function nodeUpstream(): Upstream {
  return {
    async request(url, headers) {
      const response = await fetch(url, { headers });
      return { status: response.status, body: await response.text() };
    },
  };
}

/**
 * Reads fleet, stations, routes, status documents, and the notices page.
 */
export class AmtrakClient {
  private readonly upstream: Upstream;
  private readonly browser: PageFetcher | null;
  private readonly minIntervalMs: number;
  private readonly cacheEnabled: boolean;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly cache = new Map<string, { expires: number; value: unknown }>();
  private nextAt = 0;
  private chain: Promise<void> = Promise.resolve();

  /**
   * @param options - Transport, browser, spacing, and cache.
   */
  constructor(options: AmtrakClientOptions = {}) {
    this.upstream = options.upstream ?? nodeUpstream();
    this.browser = options.browser === undefined ? defaultBrowser() : options.browser;
    this.minIntervalMs = options.minIntervalMs ?? intervalFromEnv();
    this.cacheEnabled = options.cache ?? process.env.AMTRAK_CACHE !== "0";
    this.now = options.now ?? Date.now;
    this.sleep =
      options.sleep ??
      ((ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        }));
  }

  /**
   * Decrypted fleet features.
   *
   * @returns Rail train-days.
   */
  fleet(): Promise<FleetTrain[]> {
    return this.cached("fleet", TTL.fleet, async () => parseFleet(await this.getJson(FLEET_URL, true)));
  }

  /**
   * Decrypted station directory.
   *
   * @returns Stations in directory order. Time zones are filled later from the fleet.
   */
  stations(): Promise<Station[]> {
    return this.cached("stations", TTL.stations, async () => parseStations(await this.getJson(STATIONS_URL, true)));
  }

  /**
   * Route names from `RoutesList.json`.
   *
   * @returns Map routes.
   */
  routes(): Promise<MapRoute[]> {
    return this.cached("routes", TTL.routes, async () => parseRoutes(await this.getJson(ROUTES_URL, false)));
  }

  /**
   * One train's status document.
   *
   * @param trainNumber - Numeric train number.
   * @param serviceDate - Origin date `YYYY-MM-DD`.
   * @returns The document, a business error, or `unavailable` when the host blocked the read.
   */
  status(
    trainNumber: string,
    serviceDate: string,
  ): Promise<StatusDocument | { error: string } | { unavailable: true; reason: string }> {
    const url = `https://www.amtrak.com/dotcom/travel-service/statuses/${encodeURIComponent(trainNumber)}?service-date=${encodeURIComponent(serviceDate)}`;
    return this.cached(`status:${trainNumber}:${serviceDate}`, TTL.status, async () => {
      const response = await this.getWww(url);
      if (!response) {
        const reason = this.browser
          ? "Amtrak's status host returned 403, and the local Chrome read failed."
          : browserRequested()
            ? "Amtrak's status host returned 403, and no local Chrome binary was found."
            : "Amtrak's status host returned 403. AMTRAK_BROWSER=0 skips the local Chrome read for tracks and actual times.";
        return { unavailable: true as const, reason };
      }
      let payload: unknown;
      try {
        payload = JSON.parse(response) as unknown;
      } catch {
        return { unavailable: true as const, reason: "Amtrak's status host did not return JSON." };
      }
      return parseStatus(payload);
    });
  }

  /**
   * Public notices page, when it is readable.
   *
   * @returns HTML, or `null` when the host is blocked.
   */
  async noticesHtml(): Promise<string | null> {
    return this.cached("notices", TTL.notices, () => this.getWww(NOTICES_URL));
  }

  /**
   * Closes a Chrome session this client started.
   */
  async close(): Promise<void> {
    if (this.browser && "close" in this.browser && typeof this.browser.close === "function") {
      await this.browser.close();
    }
  }

  private async getJson(url: string, encrypted: boolean): Promise<unknown> {
    const body = await this.getText(url);
    const text = encrypted ? decryptMapPayload(body) : body;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new AmtrakError("Amtrak returned a response that was not JSON.");
    }
  }

  /**
   * GET a `www.amtrak.com` URL. Returns `null` when both paths are blocked.
   *
   * @param url - Absolute URL.
   * @returns Body, or `null`.
   */
  private async getWww(url: string): Promise<string | null> {
    const first = await this.request(url);
    if (first.status === 200 && !blocked(first.body)) return first.body;
    if (!this.browser) return null;
    await this.acquire();
    const second = await this.browser.fetch(url);
    if (second.status === 200 && !blocked(second.body)) return second.body;
    return null;
  }

  private async getText(url: string): Promise<string> {
    const response = await this.request(url);
    if (response.status === 200) return response.body;
    throw new AmtrakError(`Amtrak request failed (${response.status}) for ${new URL(url).pathname}.`);
  }

  private async request(url: string): Promise<UpstreamResponse> {
    await this.acquire();
    return this.upstream.request(url, {
      "user-agent": USER_AGENT,
      accept: "application/json, text/plain, text/html;q=0.8",
    });
  }

  private async acquire(): Promise<void> {
    const ticket = this.chain.then(async () => {
      const wait = Math.max(0, this.nextAt - this.now());
      if (wait > 0) await this.sleep(wait);
      this.nextAt = this.now() + this.minIntervalMs;
    });
    this.chain = ticket.then(
      () => undefined,
      () => undefined,
    );
    await ticket;
  }

  private async cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
    if (this.cacheEnabled) {
      const hit = this.cache.get(key);
      if (hit && hit.expires > this.now()) return hit.value as T;
    }
    const value = await load();
    if (this.cacheEnabled) this.cache.set(key, { expires: this.now() + ttl, value });
    return value;
  }
}

/**
 * Whether this process should launch Chrome for `www.amtrak.com`.
 *
 * Chrome is on unless `AMTRAK_BROWSER` is `0` or `false`.
 *
 * @param env - Environment to read. Defaults to `process.env`.
 * @returns `false` only for those two values, ignoring case and surrounding space.
 */
export function browserRequested(env: { AMTRAK_BROWSER?: string } = process.env): boolean {
  const value = env.AMTRAK_BROWSER?.trim().toLowerCase();
  return value !== "0" && value !== "false";
}

function defaultBrowser(): PageFetcher | null {
  if (!browserRequested()) return null;
  const path = findChrome();
  if (!path) return null;
  return new ChromeSession(path);
}

function intervalFromEnv(): number {
  const raw = process.env.AMTRAK_MIN_INTERVAL_MS;
  const parsed = raw ? Number(raw) : 500;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 500;
}

function blocked(body: string): boolean {
  return body.includes("background_header.png");
}

/**
 * Parses `RoutesList.json`.
 *
 * @param payload - A list, or `{ RoutesList: [...] }`.
 * @returns Route names.
 * @throws {@link AmtrakError} when the shape is wrong.
 */
export function parseRoutes(payload: unknown): MapRoute[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { RoutesList?: unknown }).RoutesList)
      ? (payload as { RoutesList: unknown[] }).RoutesList
      : null;
  if (!list) throw new AmtrakError("Amtrak route list was not an array.");
  const routes: MapRoute[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const row = item as { Name?: unknown; CMSID?: unknown };
    const name = typeof row.Name === "string" ? row.Name.trim() : "";
    if (!name) continue;
    routes.push({ name, cmsId: typeof row.CMSID === "string" ? row.CMSID : null });
  }
  return routes;
}
