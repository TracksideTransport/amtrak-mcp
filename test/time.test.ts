import { describe, expect, it } from "vitest";
import { localDate, parseDelayComment, parseDurationMinutes, parseWallTime, zoneForLetter } from "../src/amtrak/time.js";

describe("station time", () => {
  it("prints Eastern wall clocks with the November offset", () => {
    const time = parseWallTime("11/30/2026 08:05:00", "America/New_York");
    expect(time).toEqual({ local: "2026-11-30T08:05:00-05:00", timeZone: "America/New_York" });
  });

  it("reads a PM origin clock as 24-hour local time", () => {
    const time = parseWallTime("11/30/2026 4:00:00 PM", "America/New_York");
    expect(time?.local).toBe("2026-11-30T16:00:00-05:00");
  });

  it("keeps Arizona on Phoenix time when the feed says M", () => {
    expect(zoneForLetter("M", "YUM")).toBe("America/Phoenix");
    const summer = parseWallTime("07/15/2026 12:00:00", zoneForLetter("M", "YUM"));
    expect(summer?.local).toBe("2026-07-15T12:00:00-07:00");
    const denver = parseWallTime("07/15/2026 12:00:00", zoneForLetter("M", "DEN"));
    expect(denver?.local).toBe("2026-07-15T12:00:00-06:00");
  });

  it("parses status durations and delay phrases", () => {
    expect(parseDurationMinutes("PT8M")).toBe(8);
    expect(parseDurationMinutes("PT-37M")).toBe(-37);
    expect(parseDurationMinutes("PT1H2M")).toBe(62);
    expect(parseDelayComment("5 MI LATE")).toBe(5);
    expect(parseDelayComment("25 MI EARLY")).toBe(-25);
    expect(parseDelayComment("ON TIME")).toBeNull();
  });

  it("uses the station zone for today's date", () => {
    expect(localDate(new Date("2026-11-30T03:30:00Z"), "America/New_York")).toBe("2026-11-29");
  });
});
