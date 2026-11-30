import { describe, expect, it } from "vitest";
import { SERVER_NAME, USER_AGENT, VERSION } from "../src/version.js";

describe("package identity", () => {
  it("names the trackside package and the TracksideTransport repo", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(SERVER_NAME).toBe("amtrak-mcp");
    expect(USER_AGENT).toContain("amtrak-mcp/");
    expect(USER_AGENT).toContain("https://github.com/TracksideTransport/amtrak-mcp");
    expect(USER_AGENT).not.toContain("tracksidetransport/amtrak-mcp");
  });
});
