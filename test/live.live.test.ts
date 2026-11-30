import { describe, expect, it } from "vitest";
import { AmtrakClient } from "../src/amtrak/client.js";
import { AmtrakService } from "../src/amtrak/service.js";

const live = process.env.AMTRAK_LIVE === "1";

describe.skipIf(!live)("live Amtrak", () => {
  it("looks up Boston and returns at least one train position", async () => {
    const service = new AmtrakService(new AmtrakClient({ minIntervalMs: 750 }));
    const station = await service.lookupStation("BOS");
    expect(station.match?.code).toBe("BOS");
    expect(station.match?.name.toLowerCase()).toContain("boston");
    const positions = await service.positions({ limit: 5 });
    expect(positions.length).toBeGreaterThan(0);
    expect(positions[0]?.latitude).toBeGreaterThan(15);
    expect(positions[0]?.latitude).toBeLessThan(55);
  }, 60_000);
});
