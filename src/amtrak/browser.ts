/**
 * Reads `www.amtrak.com` through a local Chrome when plain HTTPS is blocked.
 *
 * Amtrak-GTFS-RT uses a real browser for this host and does not spoof a
 * user agent. This client does the same: headless Chrome opens a public
 * Amtrak page, then `fetch` runs from that page. No browser is downloaded.
 * This path is on unless `AMTRAK_BROWSER` is `0` or `false`.
 */

import { accessSync, constants } from "node:fs";

/**
 * A small page fetch result.
 */
export interface PageBody {
  /** HTTP status from the in-page fetch. */
  status: number;
  /** Response body. */
  body: string;
}

const CANDIDATES = [
  process.env.AMTRAK_CHROME,
  "/usr/bin/google-chrome-stable",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/local/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter((path): path is string => Boolean(path));

/**
 * Finds a Chrome or Chromium binary.
 *
 * @returns An executable path, or `null` when none of the usual paths exist.
 */
export function findChrome(): string | null {
  for (const path of CANDIDATES) {
    try {
      accessSync(path, constants.X_OK);
      return path;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}

/**
 * One headless Chrome shared by status and notice fetches.
 */
export class ChromeSession {
  private opening: Promise<import("puppeteer-core").Browser> | null = null;
  private page: import("puppeteer-core").Page | null = null;

  /**
   * @param executablePath - Chrome binary from {@link findChrome} or `AMTRAK_CHROME`.
   */
  constructor(private readonly executablePath: string) {}

  /**
   * Fetches `url` from a page already on `www.amtrak.com`.
   *
   * @param url - Absolute Amtrak URL.
   * @returns Status and body.
   * @throws Error when Chrome fails to start or the page does not load.
   */
  async fetch(url: string): Promise<PageBody> {
    const page = await this.readyPage();
    return page.evaluate(async (target) => {
      const response = await fetch(target, { headers: { accept: "application/json, text/html;q=0.9" } });
      return { status: response.status, body: await response.text() };
    }, url);
  }

  /**
   * Closes Chrome. Safe to call when it never started.
   */
  async close(): Promise<void> {
    const opening = this.opening;
    this.opening = null;
    this.page = null;
    if (!opening) return;
    const browser = await opening.catch(() => null);
    await browser?.close();
  }

  private async readyPage(): Promise<import("puppeteer-core").Page> {
    if (this.page && !this.page.isClosed()) return this.page;
    const browser = await this.browser();
    const page = await browser.newPage();
    await page.goto("https://www.amtrak.com/track-your-train.html", {
      waitUntil: "domcontentloaded",
      timeout: 30_000,
    });
    this.page = page;
    return page;
  }

  private browser(): Promise<import("puppeteer-core").Browser> {
    this.opening ??= import("puppeteer-core")
      .then((puppeteer) =>
        puppeteer.launch({
          executablePath: this.executablePath,
          headless: true,
          args: ["--disable-dev-shm-usage", "--disable-gpu"],
        }),
      )
      .catch((error: unknown) => {
        this.opening = null;
        throw error;
      });
    return this.opening;
  }
}
