import { describe, expect, it } from "vitest";
import { startHttpServer } from "../src/http.js";

describe("HTTP mode", () => {
  it("answers /health and 404s anything else", async () => {
    const running = await startHttpServer({ host: "127.0.0.1", port: 0 });
    try {
      const health = await fetch(`http://127.0.0.1:${running.port}/health`);
      expect(await health.text()).toBe("ok");
      const missing = await fetch(`http://127.0.0.1:${running.port}/nope`);
      expect(missing.status).toBe(404);
    } finally {
      await running.close();
    }
  });
});
