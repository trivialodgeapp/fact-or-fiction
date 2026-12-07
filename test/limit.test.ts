import { describe, expect, it } from "vitest";
import { enforceRateLimit } from "../src/limit";

function request() {
  return new Request("http://game.test/api/round", { headers: { "cf-connecting-ip": "203.0.113.8" } });
}

describe("rate limit", () => {
  it("returns 429 when the binding says no", async () => {
    const response = await enforceRateLimit(request(), {
      RATE_LIMITER: { async limit() { return { success: false }; } },
    });
    expect(response?.status).toBe(429);
    const body = (await response?.json()) as { error: string };
    expect(body.error).toMatch(/Too many requests/);
  });

  it("fails open when the binding throws", async () => {
    const response = await enforceRateLimit(request(), {
      RATE_LIMITER: {
        async limit() {
          throw new Error("binding unavailable");
        },
      },
    });
    expect(response).toBeNull();
  });

  it("does nothing when no binding is configured", async () => {
    expect(await enforceRateLimit(request(), {})).toBeNull();
  });
});
