import { describe, expect, it } from "vitest";
import { AmtrakClient, browserRequested } from "../src/amtrak/client.js";

const routes = { status: 200, body: JSON.stringify([{ Name: "Acela", CMSID: "1" }]) };

describe("Chrome default", () => {
  it("stays on unless AMTRAK_BROWSER is 0 or false", () => {
    expect(browserRequested({})).toBe(true);
    expect(browserRequested({ AMTRAK_BROWSER: "" })).toBe(true);
    expect(browserRequested({ AMTRAK_BROWSER: "1" })).toBe(true);
    expect(browserRequested({ AMTRAK_BROWSER: "true" })).toBe(true);
    expect(browserRequested({ AMTRAK_BROWSER: "0" })).toBe(false);
    expect(browserRequested({ AMTRAK_BROWSER: " false " })).toBe(false);
    expect(browserRequested({ AMTRAK_BROWSER: "FALSE" })).toBe(false);
  });
});

describe("client pacing", () => {
  it("waits between uncached calls", async () => {
    let clock = 0;
    const sleeps: number[] = [];
    let hits = 0;
    const client = new AmtrakClient({
      browser: null,
      minIntervalMs: 500,
      cache: false,
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      upstream: {
        async request() {
          hits += 1;
          clock += 1;
          return routes;
        },
      },
    });
    await client.routes();
    await client.routes();
    expect(hits).toBe(2);
    expect(sleeps).toEqual([499]);
  });

  it("serves the second call from cache", async () => {
    let hits = 0;
    const client = new AmtrakClient({
      browser: null,
      minIntervalMs: 0,
      cache: true,
      now: () => 0,
      upstream: {
        async request() {
          hits += 1;
          return routes;
        },
      },
    });
    const first = await client.routes();
    const second = await client.routes();
    expect(second).toEqual(first);
    expect(hits).toBe(1);
  });
});
